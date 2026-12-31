"""v0.6.80: jednorazowa naprawa rozliczenia po falszywym skoku licznika (caly stan licznika policzony jako pobor / oddanie).

Od poczatku miesiaca ze skokiem do teraz wszystko jest liczone od nowa ze stanow licznika na koniec kazdej godziny:
strefy G12, koszty, eksport (4 kwadranse po 1/4, cena RCE) i depozyt. Wczesniejsze miesiace i baza HA bez zmian.
Kopia danych sprzed naprawy: Store „<klucz>_kopia_v0680”. Wynik godzinowy idzie do panelu (GET /api/ems/pge_naprawa),
bo statystyki sensorow PGE w HA dalej maja skok.
"""
from __future__ import annotations

import asyncio
import copy
from datetime import datetime, timedelta, timezone

from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from ..diag import get_logger
from ..licznik import MAX_KW, TOL_KWH, _plausible, popraw
from .pse import WARSAW, fetch_range
from .settlement import month_key, zone

LOG = get_logger("pge")
OD = datetime(2026, 12, 1, tzinfo=WARSAW)        # starszych miesiecy nie ruszamy
H = timedelta(hours=1)
CO_ILE, PROB = 900, 96


async def petla(hass, led) -> None:
    """Probuje co 15 min (recorder / RCE moga nie byc gotowe zaraz po starcie HA)."""
    await asyncio.sleep(60)
    for i in range(PROB):
        try:
            why = await napraw(hass, led)
            if why is None:
                return
            (LOG.warning if i == 0 else LOG.info)("Naprawa rozliczenia PGE czeka: %s", why)
        except Exception as err:  # noqa: BLE001
            LOG.exception("Naprawa rozliczenia PGE: %s", err)
        await asyncio.sleep(CO_ILE)


async def _godziny(hass, ent: str, a: datetime, b: datetime):
    """({godzina: kWh}, (koniec ostatniej godziny, stan)) licznika ze statystyk HA."""
    from ..backtest import _stats, _ts
    st = hass.states.get(ent)
    f = 0.001 if st and st.attributes.get("unit_of_measurement") == "Wh" else 1.0
    m = lambda v: None if v is None else float(v) * f  # noqa: E731
    rows = [(_ts(r["start"]), m(r.get("change")), m(r.get("state"))) for r in
            (await _stats(hass, {ent}, a - timedelta(hours=48), b, {"change", "state"})).get(ent, [])]
    return {h: v for h, v in popraw(rows).items() if h >= a}, rows


def _solve(e: float, dist: float, s: dict) -> tuple[float, float] | None:
    """(kWh S1, kWh S2) z kosztu energii i dystrybucji miesiaca."""
    var = sum(float(s[k]) for k in ("quality", "cogen", "oze"))
    a, b, c, d = float(s["buy_s1"]), float(s["buy_s2"]), float(s["distribution_s1"]) + var, float(s["distribution_s2"]) + var
    det = a * d - b * c
    if abs(det) < 1e-6:
        return None
    x, y = (e * d - b * dist) / det, (a * dist - c * e) / det
    return (max(x, 0.0), max(y, 0.0)) if x > -1 and y > -1 else None


async def napraw(hass, led) -> str | None:
    """None = zrobione albo nie bylo czego naprawiac; tekst = dlaczego trzeba poczekac."""
    async with led.lock:
        d, s = led.data, led.settings
        if d.get("naprawa_v0680"):
            return None
        now = dt_util.utcnow().replace(microsecond=0)
        start = max(OD, datetime.fromisoformat(s["start_date"]).replace(tzinfo=WARSAW)).astimezone(timezone.utc)
        ents = {k: s.get(f"{k}_entity") for k in ("import", "export")}
        if not all(ents.values()):
            return "brak licznika poboru albo oddania w ustawieniach"
        val = {k: led._reading(k) for k in ents}
        if any(v is None for v in val.values()):
            return "licznik falownika nie odpowiada"
        godz = {}
        for k, ent in ents.items():
            kwh, rows = await _godziny(hass, ent, start, now)
            if not kwh:
                return f"brak statystyk godzinowych {ent}"
            last = next(((t, st) for t, _, st in reversed(rows) if st is not None and _plausible(val[k] - st, (now - t).total_seconds() / 3600)), None)
            if last is None:
                return f"stan licznika {ent} nie pasuje do historii"
            # od ostatniej pelnej godziny do teraz: z biezacego odczytu
            h_now = now.replace(minute=0, second=0)
            tail = val[k] - last[1] - sum(v for h, v in kwh.items() if h > last[0])
            kwh = {h: v for h, v in kwh.items() if h < h_now}
            kwh[h_now] = max(0.0, tail)
            godz[k] = kwh
        # ktory miesiac ma falszywy skok: rozliczenie wieksze niz licznik
        mies = sorted({month_key(h.astimezone(WARSAW)) for g in godz.values() for h in g})
        var = sum(float(s[x]) for x in ("quality", "cogen", "oze"))
        cena = {z: (float(s[f"buy_{z}"]), float(s[f"distribution_{z}"]) + var) for z in ("s1", "s2")}
        zle = []
        for k in mies:
            ih = {h: v for h, v in godz["import"].items() if month_key(h.astimezone(WARSAW)) == k}
            m = d["months"].get(k, {})
            true = sum(v * sum(cena[zone(h.astimezone(WARSAW))]) for h, v in ih.items())
            eks = [x["kwh"] for x in d["intervals"] if month_key(datetime.fromisoformat(x["slot"]).astimezone(WARSAW)) == k]
            if m.get("energy", 0) + m.get("distribution", 0) > true + 100 or any(x > MAX_KW / 4 + TOL_KWH for x in eks):
                zle.append(k)
        if not zle and d.get("unpriced_export_kwh", 0) > 100:       # skok samego eksportu na granicy kwadransa
            zle = mies[:1]
        if not zle:
            LOG.info("Rozliczenie PGE: brak falszywego skoku licznika, nic nie zmieniam")
            d["naprawa_v0680"] = "bez zmian"
            await led.store.async_save(d)
            return None
        m0 = max(start, datetime.strptime(zle[0], "%Y-%m").replace(tzinfo=WARSAW).astimezone(timezone.utc))
        ile = (now - m0).total_seconds() / 3600
        have = sum(1 for h in godz["import"] if h >= m0)
        if have < 0.7 * ile:
            return f"za malo godzin w statystykach licznika ({have} z {ile:.0f})"
        try:
            ceny = await fetch_range(hass, m0.astimezone(WARSAW).date(), now.astimezone(WARSAW).date())
        except Exception as err:  # noqa: BLE001
            return f"brak cen RCE z PSE ({err})"
        ceny = {**d["prices"], **ceny}
        sloty = lambda h: [(h + timedelta(minutes=15 * q)).isoformat() for q in range(4)]  # noqa: E731
        eh = {h: v for h, v in godz["export"].items() if h >= m0 and v > 0}
        if sum(1 for h in eh for x in sloty(h) if x not in ceny) > 8:
            return "niepelne ceny RCE z PSE"

        kopia = Store(hass, 1, f"{led.store.key}_kopia_v0680")
        if not await kopia.async_load():
            await kopia.async_save(copy.deepcopy(d))

        new = copy.deepcopy(d)
        zakres = [k for k in new["months"] if k >= zle[0]]
        stare = [new["months"][k] for k in zakres]
        e_old, d_old = (sum(m.get(f, 0.0) for m in stare) for f in ("energy", "distribution"))
        przed = [m for k, m in new["months"].items() if k < zle[0]]
        kwh_old = _solve(e_old, d_old, s)
        if kwh_old is None or any(new[f"import_{z}"] - v < -1 for z, v in zip(("s1", "s2"), kwh_old)):
            baza = _solve(sum(m.get("energy", 0.0) for m in przed), sum(m.get("distribution", 0.0) for m in przed), s) or (0.0, 0.0)
        else:
            baza = tuple(max(0.0, new[f"import_{z}"] - v) for z, v in zip(("s1", "s2"), kwh_old))
        new["import_s1"], new["import_s2"] = baza
        new["energy_cost"] = max(0.0, new["energy_cost"] - e_old)
        new["distribution_cost"] = max(0.0, new["distribution_cost"] - d_old)
        for m in stare:
            m["energy"] = m["distribution"] = 0.0
        new["intervals"] = [x for x in new["intervals"] if datetime.fromisoformat(x["slot"]) < m0]
        new["export_kwh"] = sum(x["kwh"] for x in new["intervals"])
        if new.get("unpriced_export_kwh", 0) > MAX_KW:           # falszywy skok na granicy kwadransa
            new["unpriced_export_kwh"] = 0.0
        new["prices"] = ceny

        mul = float(s["rce_multiplier"])
        wiersze, dni = {}, {}
        hours = sorted(h for h in set(godz["import"]) | set(godz["export"]) if h >= m0)
        led_old, led.data = led.data, new
        try:
            for i, h in enumerate(hours):
                loc = h.astimezone(WARSAW)
                z, m = zone(loc), led._month(month_key(loc))
                imp, exp = godz["import"].get(h, 0.0), godz["export"].get(h, 0.0)
                ce, cd = cena[z]
                new[f"import_{z}"] += imp
                new["export_kwh"] += exp
                m["energy"] += imp * ce
                m["distribution"] += imp * cd
                new["energy_cost"] += imp * ce
                new["distribution_cost"] += imp * cd
                if exp > 0:
                    q = [x for x in sloty(h) if datetime.fromisoformat(x) <= now]       # trwajaca godzina: tylko minione kwadranse
                    new["intervals"] += [{"slot": x, "kwh": exp / len(q)} for x in q]
                    wart = sum(exp / len(q) * max(0.0, ceny.get(x) or 0.0) * mul for x in q)
                else:
                    wart = 0.0
                wiersze[h.isoformat()] = [round(imp if z == "s1" else 0.0, 4), round(imp if z == "s2" else 0.0, 4), round(exp, 4), round(imp * ce, 5), round(wart, 5)]
                if i + 1 == len(hours) or hours[i + 1].astimezone(WARSAW).date() != loc.date():
                    led._reprice()
                    r = led._settlements().get(month_key(loc), {})
                    dni[loc.date().isoformat()] = [r.get("invoice"), r.get("deposit_available")]
            for k in ents:
                new[f"last_{k}"], new[f"last_{k}_time"] = val[k], now.isoformat()
                for x in ("kand", "dobry"):
                    new.pop(f"{x}_{k}", None)
            led._reprice()
            new["naprawa"] = {"od": m0.isoformat(), "do": now.isoformat(), "godz": wiersze, "dni": dni,
                              "koniec": {k: round(new[k], 4) for k in ("import_s1", "import_s2", "export_kwh", "energy_cost", "export_value")}}
            new["naprawa_v0680"] = now.isoformat()
            await led.store.async_save(new)
        except BaseException:
            led.data = led_old
            raise
        LOG.info("Rozliczenie PGE przeliczone od %s: pobor %.1f kWh, oddanie %.1f kWh (bylo: energia %.2f zl netto, jest %.2f)", m0.date(),
                 sum(v for h, v in godz["import"].items() if h >= m0), sum(v for h, v in godz["export"].items() if h >= m0), e_old, sum(m["energy"] for k, m in new["months"].items() if k >= zle[0]))
        led._notify()
        return None
