"""Persistent measurement and monthly estimate ledger."""
from __future__ import annotations
import asyncio
import logging
from datetime import date, datetime, timedelta, timezone
from homeassistant.core import callback
from homeassistant.helpers.event import async_track_state_change_event, async_track_time_interval
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util
from .const import DEFAULTS, POWER_ENTITIES, POWER_FLAGS, auto_entity
from .pse import fetch_day, remember, WARSAW
from ..licznik import krok

OLD_SRC = {'grid_import_total': 'imp', 'grid_export_total': 'exp', 'pv_total': 'pv', 'battery_charge_total': 'bat_in',
           'battery_discharge_total': 'bat_out', 'load_total': 'dom'}
from .settlement import zone, month_key, settle_months, money, add_months

_LOGGER = logging.getLogger(__name__)

class PGELedger:
    def __init__(self, hass, settings: dict, store_key: str):
        self.hass = hass
        self.settings = {**DEFAULTS, **(settings or {})}
        self.store = Store(hass, 3, store_key)
        self.data = {'last_import': None, 'last_export': None, 'last_import_time': None,
                     'last_export_time': None, 'import_s1': 0., 'import_s2': 0.,
                     'export_kwh': 0., 'energy_cost': 0., 'distribution_cost': 0.,
                     'export_value': 0., 'unpriced_export_kwh': 0., 'intervals': [],
                     'prices': {}, 'price_last_sync': None, 'data_gaps': 0,
                     'months': {}, 'deposit_adjustment': 0.}
        self.unsubs, self.listeners = [], []
        self.lock = asyncio.Lock()

    async def async_load(self):
        stored = await self.store.async_load()
        if stored:
            self.data.update(stored)
        if not self.data.get('price_slot_start'):
            # v1.5.4: prices were keyed by the END of the 15-min interval (PSE dtime) instead of its start.
            # Shift every stored price back 15 min so it matches the interval it really belongs to.
            shifted = {}
            for k, v in self.data.get('prices', {}).items():
                try:
                    shifted[(datetime.fromisoformat(k) - timedelta(minutes=15)).isoformat()] = v
                except (TypeError, ValueError):
                    continue
            self.data['prices'] = shifted
            self.data['price_slot_start'] = True
        entities = [self.settings.get('import_entity'), self.settings.get('export_entity')]
        entities = [e for e in entities if e]
        if entities:
            self.unsubs.append(async_track_state_change_event(self.hass, entities, self._changed))
        self.unsubs.append(async_track_time_interval(self.hass, self._periodic, timedelta(minutes=5)))
        self.unsubs.append(async_track_time_interval(self.hass, self._sync_tick, timedelta(hours=1)))
        await self._sample()
        self.hass.async_create_task(self.sync_prices())
        if not self.data.get('naprawa_v0680'):
            from .naprawa import petla
            self.unsubs.append(self.hass.async_create_background_task(petla(self.hass, self), 'ems_pge_naprawa').cancel)

    def subscribe(self, fn):
        self.listeners.append(fn)
        return lambda: self.listeners.remove(fn) if fn in self.listeners else None

    def _notify(self):
        for fn in tuple(self.listeners):
            fn()

    @callback
    def _changed(self, event):
        self.hass.async_create_task(self._sample())

    @callback
    def _periodic(self, now):
        self.hass.async_create_task(self._sample())

    @callback
    def _sync_tick(self, now):
        self.hass.async_create_task(self.sync_prices())

    def _reading(self, direction):
        entity = self.settings.get(f'{direction}_entity')
        state = self.hass.states.get(entity) if entity else None
        if state is None or state.state in ('unknown', 'unavailable'):
            return None
        try:
            val = float(state.state)
            unit = state.attributes.get('unit_of_measurement', 'kWh')
            if unit == 'Wh': val /= 1000
            elif unit != 'kWh': return None
            return val if 0 <= val < 1e12 else None
        except (TypeError, ValueError):
            return None

    def _month(self, key):
        return self.data['months'].setdefault(key, {'energy': 0., 'distribution': 0.,
            'export_credit': 0., 'vat': float(self.settings['vat']), 'fixed': 0.})

    def _fixed_month(self, month):
        start = date.fromisoformat(self.settings['start_date'])
        if month < start.strftime('%Y-%m'):
            return 0.
        return sum(float(self.settings[k]) for k in ('fixed_trade', 'fixed_power', 'fixed_network', 'fixed_subscription'))

    async def _sample(self):
        async with self.lock:
            now = dt_util.utcnow().replace(microsecond=0)
            if now.astimezone(WARSAW).date() < date.fromisoformat(self.settings['start_date']):
                return
            changed = False
            for direction in ('import', 'export'):
                val = self._reading(direction)
                if val is None:
                    continue
                changed = True
                # v0.6.80: chwilowe zero / skok licznika nie jest poborem (dawniej wracal caly stan licznika)
                step = krok(self.data, direction, val, now)
                if step is None:
                    continue
                delta, previous = step
                if delta <= 0:
                    continue
                if (now-previous).total_seconds() > 1200 or previous > now:
                    self.data['data_gaps'] += 1
                    if direction == 'export':
                        self.data['unpriced_export_kwh'] += delta
                    continue
                start_slot = previous.replace(minute=previous.minute//15*15, second=0, microsecond=0)
                end_slot = now.replace(minute=now.minute//15*15, second=0, microsecond=0)
                start_local, end_local = previous.astimezone(WARSAW), now.astimezone(WARSAW)
                if direction == 'import':
                    # Never guess the split at a tariff or month boundary.
                    if zone(start_local) != zone(end_local) or month_key(start_local) != month_key(end_local):
                        self.data['data_gaps'] += 1
                        continue
                    z, m = zone(end_local), self._month(month_key(end_local))
                    self.data[f'import_{z}'] += delta
                    cost = delta * float(self.settings[f'buy_{z}'])
                    distribution = delta * (float(self.settings[f'distribution_{z}']) + sum(float(self.settings[k]) for k in ('quality','cogen','oze')))
                    m['energy'] += cost
                    m['distribution'] += distribution
                    self.data['energy_cost'] += cost
                    self.data['distribution_cost'] += distribution
                else:
                    self.data['export_kwh'] += delta
                    if start_slot == end_slot:
                        self.data['intervals'].append({'slot': start_slot.isoformat(), 'kwh': delta})
                    else:
                        self.data['unpriced_export_kwh'] += delta
            if changed:
                self._reprice()
                await self.store.async_save(self.data)
                self._notify()

    def _reprice(self):
        for m in self.data['months'].values():
            m['export_credit'] = 0.
        total, pending = 0., 0.
        for item in self.data['intervals']:
            price = self.data['prices'].get(item['slot'])
            if price is None:
                pending += item['kwh']
                continue
            # Provisional zero floor; supplier's treatment must be reconciled.
            amount = item['kwh'] * max(0., price) * float(self.settings['rce_multiplier'])
            total += amount
            key = month_key(datetime.fromisoformat(item['slot']).astimezone(WARSAW))
            self._month(key)['export_credit'] += amount
        self.data['export_value'] = total
        self.data['pending_export_kwh'] = pending

    async def sync_prices(self):
        async with self.lock:
            local = dt_util.now().astimezone(WARSAW)
            today = local.date()
            # -1 = tomorrow: PSE publishes D+1 around 14:30, the hourly tick retries until it is there
            offsets = (2, 1, 0, -1) if local.hour >= 14 else (2, 1, 0)
            for days_back in offsets:
                try:
                    self.data['prices'].update(await fetch_day(self.hass, today - timedelta(days=days_back)))
                except Exception as exc:
                    if days_back >= 0:
                        _LOGGER.warning('PSE RCE sync failed for %s: %s', today-timedelta(days=days_back), exc)
            remember(self.data['prices'])
            self.data['price_last_sync'] = dt_util.utcnow().isoformat()
            self._reprice()
            used = {x['slot'] for x in self.data['intervals']}
            cutoff = (dt_util.utcnow()-timedelta(days=4)).isoformat()
            self.data['prices'] = {k:v for k,v in self.data['prices'].items() if k >= cutoff or k in used}
            await self.store.async_save(self.data)
            self._notify()

    def _settlements(self, credits_out=None):
        months = {k: dict(v) for k, v in self.data['months'].items()}
        start = date.fromisoformat(self.settings['start_date'])
        today = dt_util.now().astimezone(WARSAW).date()
        cursor = date(start.year, start.month, 1)
        while cursor <= today:
            key = cursor.strftime('%Y-%m')
            m = months.setdefault(key, {'energy': 0., 'distribution': 0., 'export_credit': 0., 'vat': float(self.settings['vat'])})
            m['fixed'] = self._fixed_month(key)
            if cursor.month == 12: cursor = date(cursor.year+1, 1, 1)
            else: cursor = date(cursor.year, cursor.month+1, 1)
        return settle_months(months, max(0., float(self.settings['initial_deposit']) + float(self.data.get('deposit_adjustment', 0))), credits_out=credits_out)

    def _month_forecast(self):
        """EMS v0.6.53: prognoza rachunku na cały bieżący miesiąc.
        Reszta miesiąca = tempo dzienne z bieżącego miesiąca (przy <5 dniach mieszane z poprzednim miesiącem)."""
        import calendar
        now = dt_util.now().astimezone(WARSAW)
        key = now.strftime('%Y-%m')
        dim = calendar.monthrange(now.year, now.month)[1]
        el = max(0.05, now.day - 1 + (now.hour * 60 + now.minute) / 1440)
        rest = max(0., dim - el)
        months = {k: dict(v) for k, v in self.data['months'].items()}
        cur = months.get(key, {'energy': 0., 'distribution': 0., 'export_credit': 0., 'vat': float(self.settings['vat'])})
        prev_key = add_months(date(now.year, now.month, 1), -1).strftime('%Y-%m')
        prev = months.get(prev_key)
        w = min(1., el / 5) if prev else 1.
        pdim = calendar.monthrange(now.year - (now.month == 1), 12 if now.month == 1 else now.month - 1)[1]
        def rate(f):
            r = cur.get(f, 0.) / el
            return w * r + (1 - w) * (prev.get(f, 0.) / pdim if prev else 0.)
        fc = dict(cur)
        for f in ('energy', 'distribution', 'export_credit'):
            fc[f] = cur.get(f, 0.) + rate(f) * rest
        months[key] = fc
        self._settle_fill(months)
        res = settle_months(months, max(0., float(self.settings['initial_deposit']) + float(self.data.get('deposit_adjustment', 0))))
        c = res.get(key, {})
        return {'invoice': c.get('invoice'), 'energy_gross': c.get('energy_gross'), 'deposit_used': c.get('deposit_used'),
                'distribution_gross': c.get('distribution_gross'), 'fixed_gross': c.get('fixed_gross'),
                'deposit_added': c.get('deposit_added'), 'days_done': round(el, 2), 'days_month': dim}

    def _settle_fill(self, months):
        start = date.fromisoformat(self.settings['start_date'])
        today = dt_util.now().astimezone(WARSAW).date()
        cursor = date(start.year, start.month, 1)
        while cursor <= today:
            k = cursor.strftime('%Y-%m')
            m = months.setdefault(k, {'energy': 0., 'distribution': 0., 'export_credit': 0., 'vat': float(self.settings['vat'])})
            m['fixed'] = self._fixed_month(k)
            cursor = add_months(cursor, 1)

    def value(self, kind):
        d, s = self.data, self.settings
        if kind in d and isinstance(d[kind], (float, int)):
            return round(d[kind], 4)
        if kind == 'rce_current':
            now = dt_util.utcnow()
            slot = now.replace(minute=now.minute//15*15, second=0, microsecond=0).isoformat()
            net = d['prices'].get(slot)
            # v1.5.5: gross = PSE net price × prosumer multiplier (what the deposit gets per kWh)
            return None if net is None else round(net * float(s['rce_multiplier']), 5)
        if kind == 'fixed_monthly':
            return money(self._fixed_month(dt_util.now().strftime('%Y-%m')) * (1+float(s['vat'])))
        if kind == 'variable_cost_gross':
            return money((d['energy_cost'] + d['distribution_cost'])*(1+float(s['vat'])))
        settlements = self._settlements()
        if not settlements:
            return 0.
        current = settlements[max(settlements)]
        if kind in ('deposit_estimate', 'deposit_available'): return current['deposit_available']
        if kind == 'deposit_pending': return current['deposit_pending']
        if kind == 'deposit_next_month': return current['deposit_next']
        if kind == 'deposit_previous_month':
            prev = settlements.get(add_months(date.fromisoformat(max(settlements) + '-01'), -1).strftime('%Y-%m'))
            return prev['deposit_available'] if prev else None
        if kind == 'deposit_used': return money(sum(x['deposit_used'] for x in settlements.values()))
        if kind == 'deposit_expired': return money(sum(x['deposit_expired'] for x in settlements.values()))
        if kind == 'invoice_forecast': return current['invoice']
        if kind == 'net_energy_estimate': return money(current['energy_gross'] - current['deposit_used'])
        if kind == 'deposit_added': return money(sum(x['deposit_added'] for x in settlements.values()))
        return None

    def attributes(self, kind):
        """Extra data for the dashboard: per-month settlement, tariff, today's RCE."""
        s = self.settings
        if kind == 'invoice_forecast':
            vat = float(s['vat'])
            local = dt_util.now().astimezone(WARSAW)
            z = zone(local)
            variable = sum(float(s[k]) for k in ('quality', 'cogen', 'oze'))
            price = {k: money((float(s[f'buy_{k}']) + float(s[f'distribution_{k}']) + variable) * (1 + vat)) for k in ('s1', 's2')}
            credits = []
            return {
                'months': self._settlements(credits),
                'forecast_month': self._month_forecast(),
                'deposit_credits': credits,
                # EMS: stare encje (historia sprzed dataloggera) i stare sensory PGE (statystyki sprzed wcielenia do EMS)
                'power_old': {k: src.get(v) for k, v in OLD_SRC.items() if (src := getattr(getattr(getattr(self, 'ems', None), 'src', None), 'cfg', {}) or {}).get(v)},
                'stare_pge': (getattr(self, 'extra', None) or {}).get('stare_pge', {}),
                'power': {**{k.replace('_entity', ''): auto_entity(self.hass, k, s.get(k)) for k in POWER_ENTITIES},
                          **{k: bool(s.get(k, False)) for k in POWER_FLAGS}},
                'tariff': {'name': 'G12', 'zone': z, 'price_gross': price, 'vat': vat,
                           # distribution part (variable) – the deposit does not pay it
                           'dist_gross': {k: money((float(s[f'distribution_{k}']) + variable) * (1 + vat)) for k in ('s1', 's2')},
                           'energy_gross': {k: money(float(s[f'buy_{k}']) * (1 + vat)) for k in ('s1', 's2')}},
            }
        if kind == 'rce_current':
            local = dt_util.now().astimezone(WARSAW)
            start = local.replace(hour=0, minute=0, second=0, microsecond=0)
            mid = start + timedelta(days=1)
            end = start + timedelta(days=2)
            rows, tomorrow, mul = [], [], float(self.settings['rce_multiplier'])
            for slot, price in sorted(self.data['prices'].items()):
                t = datetime.fromisoformat(slot).astimezone(WARSAW)
                g = round(price * mul, 5)  # gross, like the sensor state
                if start <= t < mid:
                    rows.append([slot, g])
                elif mid <= t < end:
                    tomorrow.append([slot, g])
            now = dt_util.utcnow()
            current = now.replace(minute=now.minute//15*15, second=0, microsecond=0).isoformat()
            net = self.data['prices'].get(current)
            return {'slot': current, 'today': rows, 'tomorrow': tomorrow, 'multiplier': mul, 'gross': True,
                    'net': None if net is None else round(net, 5)}
        return {}

    async def async_shutdown(self):
        for fn in self.unsubs: fn()
        await self.store.async_save(self.data)
