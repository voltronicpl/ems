"""Test skoku licznika (v0.6.80): falszywe zero w grudniu -> filtr na zywo, filtr statystyk, naprawa rozliczenia PGE.
Uruchom: python3 tests/test_licznik.py [plik.json – dane do podgladu panelu] (bez Home Assistant – moduly podstawione)."""
import asyncio
import copy
import json
import logging
import os
import sys
import types
from datetime import datetime, timedelta, timezone

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "custom_components")
SAVED = {}


def mod(n, **k):
    m = types.ModuleType(n)
    m.__dict__.update(k)
    sys.modules[n] = m
    return m


class Store:
    def __init__(self, hass, ver, key):
        self.key = key

    async def async_load(self):
        return copy.deepcopy(SAVED.get(self.key))

    async def async_save(self, d):
        SAVED[self.key] = json.loads(json.dumps(d))


T = [None]
for n in ["homeassistant", "homeassistant.helpers", "homeassistant.components", "homeassistant.components.recorder"]:
    mod(n)
mod("homeassistant.helpers.aiohttp_client", async_get_clientsession=None)
mod("homeassistant.core", callback=lambda f: f)
mod("homeassistant.helpers.event", async_track_state_change_event=None, async_track_time_interval=None)
mod("homeassistant.helpers.storage", Store=Store)
mod("homeassistant.util", dt=types.SimpleNamespace(utcnow=lambda: T[0], now=lambda: T[0]))
mod("ems").__path__ = [os.path.join(ROOT, "ems")]
mod("ems.diag", get_logger=logging.getLogger)
STAT = {}


async def _stats(hass, ids, a, b, kinds):
    return {i: [r for r in STAT.get(i, []) if a <= r["start"] < b] for i in ids}
mod("ems.backtest", _stats=_stats, _ts=lambda x: x)
from ems.licznik import krok, popraw  # noqa: E402
from ems.pge import naprawa  # noqa: E402
from ems.pge.coordinator import PGELedger  # noqa: E402
from ems.pge.settlement import zone  # noqa: E402

U = timezone.utc
WAW = naprawa.WARSAW


def live(seq, step=120):
    d, t, s = {}, datetime(2026, 12, 30, 9, tzinfo=U), 0.0
    for v in seq:
        r = krok(d, "import", v, t)
        s += r[0] if r else 0
        t += timedelta(seconds=step)
    return round(s, 3), d


assert live([9500, 9500.1, 9500.3])[0] == 0.3
assert live([9500, 0, 9500.2])[0] == 0.2, "chwilowe zero"
assert live([9500, 16053.6, 9500.2])[0] == 0.2, "skok w gore"
assert live([9500, 0, 0, 0, 9500.2, 9500.4])[0] == 0.4
s, d = live([9500] + [0.1 * i for i in range(12)])                 # wymiana licznika: liczy dalej od nowego stanu
assert abs(s - 1.1) < 1e-6 and abs(d["last_import"] - 1.1) < 1e-6, s
s, d = live([9500] + [0] * 12 + [9500.5, 9500.7])                   # zero dluzej niz 15 min
assert s == 0.7, s
h0 = datetime(2026, 12, 30, tzinfo=U)
R = [(h0 + timedelta(hours=i), c, st) for i, (c, st) in enumerate([(1, 9501), (1, 9502), (9503.5, 9503), (0.5, 9503.5), (0.2, 0), (9505, 9505), (1, 9506)])]
v = list(popraw(R).values())
assert abs(sum(v) - 6) < 1e-6 and max(v) < 1.6, v
v = popraw([(h0, 3, 20), (h0 + timedelta(hours=1), 0.4, 0.4), (h0 + timedelta(hours=2), 0.6, 1.0)], staly=False, dzien=lambda t: t.hour > 0)
assert list(v.values()) == [3, 0.4, 0.6], v


# --- caly miesiac: ledger v0.6.79 z falszywym skokiem -> naprawa ---
def old_step(d, key, val, now):                                      # stare zachowanie
    o, ot = d.get(f"last_{key}"), d.get(f"last_{key}_time")
    d[f"last_{key}"], d[f"last_{key}_time"] = val, now.isoformat()
    return (val - o, datetime.fromisoformat(ot)) if o is not None and val >= o else None


class St:
    def __init__(self, v):
        self.state, self.attributes = str(v), {"unit_of_measurement": "kWh"}


def scenario(skok, koniec):
    SAVED.clear()
    STAT.clear()
    states = {}
    hass = types.SimpleNamespace(states=types.SimpleNamespace(get=states.get))
    cfg = {"import_entity": "sensor.i_lacznie", "export_entity": "sensor.e_lacznie"}
    bad, wz = PGELedger(hass, cfg, "bad"), {}                          # wz: prawda policzona niezaleznie od ledgera
    import ems.pge.coordinator as co
    new_step = co.krok
    t = datetime(2026, 11, 30, tzinfo=WAW).astimezone(U)
    ceny = {(t + timedelta(minutes=15 * i)).isoformat(): 0.3 + 0.2 * ((i // 4) % 24) / 24 for i in range(4 * 24 * 40)}
    bad.data["prices"] = dict(ceny)

    async def fr(h, a, b):
        return dict(ceny)
    naprawa.fetch_range = fr
    i, e = 9000.0, 1200.0
    pst, t0, s0 = {}, t, bad.settings
    KEYS = ("import_s1", "import_s2", "export_kwh", "energy_cost", "export_value", "invoice_forecast", "deposit_estimate")
    stats_p = {k: [] for k in KEYS}
    acc = {"i": [0.0, None], "e": [0.0, None]}

    async def go():
        nonlocal t, i, e
        while t < koniec:
            T[0] = t
            loc = t.astimezone(WAW)
            di, de = (3.5 if zone(loc) == "s2" else 0.45) / 12, (2.0 if loc.hour in (18, 19) else 0) / 12
            i += di
            e += de
            if t > t0:                                               # przyrost dotyczy 5 min przed odczytem
                lp = (t - timedelta(minutes=5)).astimezone(WAW)
                m = wz.setdefault(lp.strftime("%Y-%m"), {"energy": 0.0, "distribution": 0.0, "export_credit": 0.0, "imp": 0.0, "exp": 0.0, "vat": 0.23})
                z, q = zone(loc), t.replace(minute=t.minute // 15 * 15)
                m["energy"] += di * s0[f"buy_{z}"]
                m["distribution"] += di * (s0[f"distribution_{z}"] + 0.0435)
                m["export_credit"] += de * ceny[q.isoformat()] * 1.23
                m["imp"] += di
                m["exp"] += de
            vi, ve = (0.0, 0.0) if t == skok else (round(i, 2), round(e, 2))
            for k, v in (("i", vi), ("e", ve)):                      # statystyka HA: total_increasing
                a = acc[k]
                a[0] += 0 if a[1] is None else (v if v < 0.9 * a[1] else v - a[1])
                a[1] = v
            states["sensor.i_lacznie"], states["sensor.e_lacznie"] = St(vi), St(ve)
            co.krok = old_step
            await bad._sample()
            t += timedelta(minutes=5)
            if t.minute == 0:
                h = t - timedelta(hours=1)
                for k in "ie":
                    L = STAT.setdefault(f"sensor.{k}_lacznie", [])
                    p = L[-1]["_s"] if L else 0.0
                    L.append({"start": h, "change": acc[k][0] - p, "state": acc[k][1], "_s": acc[k][0]})
                for k in KEYS:
                    v = bad.value(k)
                    stats_p[k].append({"start": h.isoformat(), "change": v - pst.get(k, v), "state": v, "mean": v, "max": v})
                    pst[k] = v
        T[0], co.krok = t, new_step
        states["sensor.i_lacznie"], states["sensor.e_lacznie"] = St(round(i, 2)), St(round(e, 2))
        why = await naprawa.napraw(hass, bad)
        assert why is None, why
    asyncio.run(go())
    return bad, wz, stats_p, hass


JUMP = datetime(2026, 12, 29, 9, 35, tzinfo=U)
for end in (datetime(2026, 12, 31, 1, 25, tzinfo=U), datetime(2027, 1, 1, 9, 40, tzinfo=U)):
    bad, wz, sp, hass = scenario(JUMP, end)
    kop, n = SAVED["bad_kopia_v0680"], bad.data["naprawa"]
    a = bad._settlements()
    g, w = n["godz"].values(), [v for k, v in wz.items() if k >= "2026-12"]
    ki, ke, wi, we = sum(v[0] + v[1] for v in g), sum(v[2] for v in g), sum(x["imp"] for x in w), sum(x["exp"] for x in w)
    print(end, "| pobor", round(ki, 1), "prawda", round(wi, 1), "| oddanie", round(ke, 1), round(we, 1), "| bylo", round(kop["import_s1"] + kop["import_s2"]), "| rachunek 12:", a["2026-12"]["invoice"])
    assert kop["import_s1"] > 9000 and abs(ki - wi) < 1 and abs(ke - we) < 1
    for k in wz:
        if k >= "2026-12":
            for f in ("energy", "distribution", "export_credit"):
                assert abs(bad.data["months"][k][f] - wz[k][f]) < 1, (k, f, bad.data["months"][k][f], wz[k][f])
    for i, k in enumerate(("import_s1", "import_s2", "export_kwh", "energy_cost", "export_value")):
        assert abs(bad.data[k] - n["koniec"][k]) < 0.01
    assert all(abs(kop["months"]["2026-11"][f] - bad.data["months"]["2026-11"][f]) < 1e-9 for f in ("energy", "distribution", "export_credit")), "listopad bez zmian"
    assert bad.value("invoice_forecast") == a[max(a)]["invoice"]
    # druga proba nic nie zmienia
    before = json.dumps(bad.data)
    asyncio.run(naprawa.napraw(hass, bad))
    assert before == json.dumps(bad.data)
    if len(sys.argv) > 1 and end.year == 2026:
        json.dump({"fix": n, "stat": sp, "src": {k: [{**r, "start": r["start"].isoformat()} for r in v] for k, v in STAT.items()}, "teraz": end.isoformat(),
                   "inv": bad.attributes("invoice_forecast") | {"power_old": {}}, "val": {k: bad.value(k) for k in sp},
                   "wzor": {"imp": ki, "exp": ke, "rach": a["2026-12"]["invoice"]}}, open(sys.argv[1], "w"))

# bez skoku: nic do naprawy, dane bez zmian
bad, _, _, _ = scenario(datetime(2020, 1, 1, tzinfo=U), datetime(2026, 12, 4, 9, 40, tzinfo=U))
assert bad.data["naprawa_v0680"] == "bez zmian" and "naprawa" not in bad.data and "bad_kopia_v0680" not in SAVED
print("OK")
