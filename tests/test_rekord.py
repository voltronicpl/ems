"""Test limitow sprzedazy: doba (v0.6.83) i cena rekordowa (v0.6.82): limit kWh na drogie okno, najdrozsze kwadranse, max moc, zapas SOC, licznik w silniku.
Uruchom: python3 tests/test_rekord.py (bez Home Assistant – moduly HA podstawione)."""
import asyncio
import logging
import os
import sys
import types
from datetime import datetime, timedelta, timezone
from unittest import mock
from zoneinfo import ZoneInfo

ROOT = os.path.join(os.path.dirname(__file__), "..", "custom_components")


class Dummy(types.ModuleType):
    def __getattr__(self, name):
        if name.startswith("__"):
            raise AttributeError(name)
        return lambda *a, **k: (a[0] if a and callable(a[0]) else None)


for m in ["", ".core", ".helpers", ".helpers.storage", ".helpers.dispatcher", ".helpers.event", ".helpers.aiohttp_client", ".components", ".components.http",
          ".components.recorder", ".components.recorder.statistics", ".util", ".util.dt", ".const"]:
    sys.modules["homeassistant" + m] = Dummy("homeassistant" + m)
sys.modules["homeassistant.components.http"].HomeAssistantView = object
sys.modules["homeassistant.core"].HomeAssistant = object
sys.modules.setdefault("aiohttp", Dummy("aiohttp"))


class Store:
    def __init__(self, *a): self.saved = None
    async def async_save(self, d): self.saved = d
    async def async_load(self): return self.saved
    def async_delay_save(self, *a): pass


sys.modules["homeassistant.helpers.storage"].Store = Store
pk = types.ModuleType("ems"); pk.__path__ = [os.path.join(ROOT, "ems")]; sys.modules["ems"] = pk   # noqa: E702
dg = types.ModuleType("ems.diag"); dg.get_logger = logging.getLogger; sys.modules["ems.diag"] = dg   # noqa: E702
from ems import const, engine, executor, planner  # noqa: E402

W = ZoneInfo("Europe/Warsaw")
P = {k: v[5] for k, v in const.PARAMS.items()}
P.update(pojemnosc_wh=30200, soc_min=24)
P.update(planner.auto_thresholds(P))
CAP = 30.2


def day(hours, start=datetime(2027, 1, 12, 0, 0, tzinfo=W), n=96, soc=60, p=P, load=0.25, sell=10000, ch=10000, **kw):
    """hours: {godzina: RCE}; reszta 0,50 zl."""
    sl = [start + timedelta(minutes=15 * i) for i in range(n)]
    out, _ = planner.plan(sl, {s: hours.get(s.hour, 0.5) for s in sl}, {}, {s: load for s in sl}, {}, soc, p, CAP, ch, sell, **kw)
    return out


def sold(out, a=0, b=24, act="sell"):
    return sum(s.grid_kwh for s in out if s.action == act and a <= datetime.fromisoformat(s.start).hour < b)


near = lambda a, b, e=0.03: abs(a - b) < e   # noqa: E731

# dwa rekordy (6–7 i 16–17): 10 kWh rano, doladowanie 13–15, drugi raz po poludniu
o = day({6: 2.5, 16: 4.0})
print("rano %.2f, po poludniu %.2f, min SOC %.1f" % (sold(o, 6, 13), sold(o, 15, 22), min(s.soc for s in o[24:])))
assert near(sold(o, 6, 7), 10) and near(sold(o, 16, 17), 10)
assert min(s.soc for s in o[24:]) >= 23.9

# jedno okno, dwie ceny: najpierw 17 (4 zl), tansza 15 (2,5 zl) dostaje tylko reszte; falownik 6 kW -> 6 + 4 kWh
o = day({15: 2.5, 17: 4.0}, sell=6000)
assert near(sold(o, 17, 18), 6) and near(sold(o, 15, 16), 4), (sold(o, 17, 18), sold(o, 15, 16))

# malo energii: drozsze godziny nie moga stracic na rzecz wczesniejszych tanszych
o = day({15: 2.5, 19: 4.0}, start=datetime(2027, 1, 12, 15, 0, tzinfo=W), n=28, soc=55)
assert sold(o, 19, 20) > 4 and sold(o, 15, 16) < 0.1, (sold(o, 19, 20), sold(o, 15, 16))
assert min(s.soc for s in o) >= 23.9

# nigdy ponad max moc sprzedazy ani prad rozladowania (dom tez z baterii)
for sell, dis, load in ((10000, 12000, 0.25), (5000, 12000, 0.25), (10000, 6000, 0.5), (3000, 2500, 0.2)):
    o = day({h: 3.0 for h in range(15, 22)}, sell=min(sell, dis), load=load, max_dis_w=dis)
    for s in o:
        if s.sell_w:
            assert s.grid_kwh * 4000 <= sell + 1 and (s.grid_kwh + s.load) * 4000 <= dis + 5 and s.sell_w <= min(sell, dis) + 1, s
    assert sold(o, 15, 22) <= 10.02

# ponizej rekordu i przy 0 kWh: plan identyczny jak przed zmiana (limit dobowy, bloki)
a, b = day({17: 1.9}), day({17: 1.9}, p={**P, "rekord_kwh": 0})
assert [(s.action, s.grid_kwh, s.soc) for s in a] == [(s.action, s.grid_kwh, s.soc) for s in b] and sold(a) > 0
assert not any(s.rec for s in day({17: 4.0}, p={**P, "rekord_kwh": 0}))

# w srodku okna: 7 kWh juz poszlo -> zostaje 3; po limicie nic (takze zwykla sprzedaz)
t16 = datetime(2027, 1, 12, 16, 0, tzinfo=W)
assert near(sold(day({16: 4.0}, start=t16, n=24, soc=90, rec_sold=7)), 3)
assert sold(day({16: 4.0, 17: 1.8}, start=t16, n=24, soc=90, rec_sold=10)) == 0
# polowa kwadransa: energia o polowe mniejsza, moc ta sama
o = day({16: 4.0}, start=t16, n=24, soc=90, frac0=0.5)
assert near(o[0].grid_kwh, 1.25) and o[0].sell_w == 10000

# --- silnik + wykonanie: prawdziwa petla co 10 s, moc z falownika ustawiona przez EMS --------------------
ST: dict = {}


class Hass:
    states = types.SimpleNamespace(get=lambda e: types.SimpleNamespace(state=str(ST[e])) if e in ST else None)
    def async_create_task(self, c): return asyncio.new_event_loop().run_until_complete(c) if asyncio.iscoroutine(c) else None


def real(hours, hard, soc, until, replan_min, start=(15, 52), pv=0.0, restart=None):
    clock = [datetime(2027, 1, 12, *start, tzinfo=W).astimezone(timezone.utc)]

    class D(datetime):
        @classmethod
        def now(cls, tz=None): return clock[0].astimezone(tz)
    e = engine.Engine(Hass(), "x", "1")
    e.p.update(P); e.enabled = True   # noqa: E702
    ST.clear()
    ST.update({"number.x_limit_twardy_max_moc_sprzedazy": hard, "number.x_limit_twardy_max_prad_rozladowania_baterii": 250, "sensor.x_bateria_napiecie": 52})
    ST["sensor.x_energia_pv_produkcja_dzisiaj"] = pv
    e_kwh, total, pk, log = soc / 100 * CAP, 0.0, 0.0, []
    with mock.patch.object(engine, "datetime", D):
        i = 0
        while clock[0].astimezone(W).hour < until:
            ST["sensor.x_bateria_soc"] = e_kwh / CAP * 100
            if restart and clock[0].astimezone(W).hour == restart:       # restart HA: nowy silnik, stan z pliku
                restart, store, p0 = None, e._rstore, e.p
                e = engine.Engine(Hass(), "x", "1"); e._rstore, e.p, e.enabled, i = store, p0, True, 0   # noqa: E702
                asyncio.new_event_loop().run_until_complete(e._rec_load())
            e._rec_tick(clock[0])
            if i % (replan_min * 6) == 0:
                st = clock[0].replace(minute=clock[0].minute // 15 * 15, second=0, microsecond=0)
                sl = [st + timedelta(minutes=15 * k) for k in range(48)]
                _, sw = e.limits()
                t = clock[0]
                out, e.summary = planner.plan(sl, {s: hours.get(s.astimezone(W).hour, 0.5) for s in sl}, {}, {s: 0.25 for s in sl}, {}, e_kwh / CAP * 100, e.p, CAP, 10000, sw,
                                      max_dis_w=e.dis_w, rec_sold=e.rec_sold(t), day_sold=e.day_sold(t), pv_done=e.pv_done(t), sell_run=e.sell_run(t), frac0=1 - (clock[0] - st).total_seconds() / 900)
                e.plan = planner.as_dicts(out)
            cur = e.current()
            w = min(hard, cur.get("sell_w") or hard) // 100 * 100 if cur["action"] == "sell" and e_kwh / CAP > 0.25 else 0   # falownik: pelna zadana moc
            pk = max(pk, w)
            if w:
                log.append((clock[0].astimezone(W).strftime("%H:%M"), w))
            ST["sensor.x_siec_moc_suma"], ST["sensor.x_bateria_moc"] = -w, w + 1000
            total += w / 1000 / 360
            if cur["action"] in ("charge", "hold"):                       # tania strefa: dom z sieci, ladowanie moca z planu
                e_kwh += cur["grid_kwh"] * 4 / 360 * 0.93 if cur["action"] == "charge" else 0
            else:
                e_kwh -= (w + 1000) / 1000 / 360 / 0.93
            clock[0] += timedelta(seconds=10); i += 1   # noqa: E702
    e.log = log
    return total, pk, e


t, pk, e = real({16: 4.0, 17: 3.0, 18: 2.5}, 10000, 90, 20, 15)
print("petla 10 kW: %.2f kWh, szczyt %d W" % (t, pk))
assert near(t, 10, 0.12) and pk <= 10000, (t, pk)
t, pk, e = real({16: 4.0, 17: 3.0, 18: 2.5}, 5000, 90, 20, 7)
print("petla 5 kW: %.2f kWh, szczyt %d W" % (t, pk))
assert near(t, 10, 0.12) and pk <= 5000, (t, pk)
assert e._rstore.saved and e._rstore.saved["kwh"] > 9
assert e.rec_sold(datetime(2027, 1, 12, 21, 0, tzinfo=W)) > 9 and e.rec_sold(datetime(2027, 1, 13, 7, 0, tzinfo=W)) == 0 and e.rec_sold(datetime(2027, 1, 12, 23, 0, tzinfo=W)) == 0


# --- limit dobowy: nie odnawia sie przy przeliczeniu planu (v0.6.83) -----------------------------------
LIM = planner.daily_cap(datetime(2027, 1, 12).date(), 0, P)
ALL = {h: 1.8 for h in [*range(6, 13), *range(15, 22)]}
for name, kw, want in (("co 15 min", dict(replan_min=15), LIM), ("co 7 min", dict(replan_min=7), LIM), ("co 1 min", dict(replan_min=1), LIM),
                       ("5 kW", dict(replan_min=15, hard=5000), LIM), ("rano + wieczor", dict(replan_min=15, start=(5, 50)), LIM),
                       ("restart HA 16:00", dict(replan_min=15, restart=16), LIM), ("PV 4 kWh", dict(replan_min=15, pv=4.0), 6.0)):
    t, pk, e = real(ALL, **{"hard": 10000, "soc": 98, "until": 22, **kw})
    print("limit dobowy %s: %.2f z %.2f kWh, %s–%s, szczyt %d W" % (name, t, want, e.log[0][0], e.log[-1][0], pk))
    assert near(t, want, 0.15), (name, t, want)
# zwykla sprzedaz rano nie zabiera limitu rekordowi po poludniu; po rekordzie zwykly limit jest wyczerpany
t, pk, e = real({**{h: 1.8 for h in range(6, 13)}, 16: 4.0, 17: 4.0, 19: 1.8, 20: 1.8}, 10000, 98, 22, 15, start=(5, 50))
print("rano zwykla + rekord: %.2f kWh" % t)
assert near(t, LIM + 10, 0.2), t


# wykonanie: Pmax eksportu z planu, nigdy ponad limit twardy; limitow twardych nie rusza
async def writes(cur, hard):
    ex = executor.Executor.__new__(executor.Executor)
    ex.__dict__.update(sell_block=None, last_points=None, _pmax_saved=None, _exp_rej=0, _exp_set=False, sell_warn=None)
    got = {}
    async def st(ent, v, why=""): got[ent] = v
    async def ens(a): pass
    ex.set, ex.val, ex.eid = st, lambda e: None, lambda d, k: f"{d}.x_{k}"
    ex.export_option, ex._opt, ex.peak = lambda o: None, lambda a, b: None, types.SimpleNamespace(ensure=ens)
    ex.points = lambda *a: [(1, ("sell", True, 25, hard, 24, 25))]
    await ex.apply([], P, 10000, hard, cur)
    return got
for sw, hard, want in ((4000.0, 10000, 4000), (None, 8000, 8000), (9999.0, 5000, 5000)):
    g = asyncio.run(writes({"action": "sell", "sell_w": sw}, hard))
    assert g["number.x_max_moc_sprzedazy_z_pv"] == want and not any("limit_twardy" in k for k in g), g
print("OK rekord: limit na okno, najdrozsze kwadranse, moc i SOC w granicach, stop po limicie")
