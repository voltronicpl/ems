"""Test planowanej przerwy PGE (v0.6.69): podloga SOC w planie + parsowanie odpowiedzi API PGE.
Uruchom: python3 tests/test_przerwa.py (bez Home Assistant – moduly HA podstawione)."""
import logging
import os
import sys
import types
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

ROOT = os.path.join(os.path.dirname(__file__), "..", "custom_components")
for m in ["homeassistant", "homeassistant.core", "homeassistant.helpers", "homeassistant.helpers.storage"]:
    sys.modules[m] = types.ModuleType(m)
sys.modules["homeassistant.core"].HomeAssistant = object
sys.modules["homeassistant.helpers.storage"].Store = object
pk = types.ModuleType("ems"); pk.__path__ = [os.path.join(ROOT, "ems")]; sys.modules["ems"] = pk   # noqa: E702
dg = types.ModuleType("ems.diag"); dg.get_logger = logging.getLogger; sys.modules["ems.diag"] = dg   # noqa: E702
from ems import const, outages, planner  # noqa: E402

W = ZoneInfo("Europe/Warsaw")
p = {k: v[5] for k, v in const.PARAMS.items()}
p.update(planner.auto_thresholds(p))
assert p["przerwa_trzymaj"] == 1 and p["przerwa_soc"] == 80

# --- plan: przerwa jutro 11:00–15:00, start planu 22:00 --------------------------------------------
t0 = datetime(2026, 12, 1, 22, 0, tzinfo=W)
slots = [t0 + timedelta(minutes=15 * i) for i in range(96)]
o = (datetime(2026, 12, 2, 11, 0, tzinfo=W), datetime(2026, 12, 2, 15, 0, tzinfo=W))
assert planner.hold_from(o[0]) == datetime(2026, 12, 2, 6, 0, tzinfo=W), planner.hold_from(o[0])
assert planner.hold_from(datetime(2026, 12, 2, 14, 0, tzinfo=W)) == datetime(2026, 12, 2, 14, 0, tzinfo=W)
args = (slots, {s: 0.5 for s in slots}, {}, {s: 0.4 for s in slots}, {}, 30, p, 15, 6000, 6000)


def soc_of(out):
    return {datetime.fromisoformat(s.start).astimezone(W).strftime("%d %H:%M"): s for s in out}


base, _ = planner.plan(*args)
held, summ = planner.plan(*args, outages=[o])
b, h = soc_of(base), soc_of(held)
assert b["02 12:45"].soc < 75, b["02 12:45"].soc                      # bez przerwy dom zjada magazyn
for k, s in h.items():
    if "02 06:00" <= k < "02 16:00":
        assert s.soc >= 79.9 and s.outage and s.reserve == 80, (k, s.soc, s.reserve)
    else:
        assert not s.outage, k
assert h["02 12:45"].action == "self" and "przerwa PGE" in h["02 12:45"].why and h["02 12:45"].imp > 0
assert h["02 16:00"].reserve == p["soc_min"] and summ["przerwa_pge"] is True
assert not any(s.action == "sell" and s.soc < 80 for s in held if s.outage)
off, _ = planner.plan(*args[:6], {**p, "przerwa_trzymaj": 0}, *args[7:], outages=[o])
assert [s.soc for s in off] == [s.soc for s in base]                  # odznaczone = plan bez zmian

# przerwa w srodku dziennej taniej strefy (14:00), magazyn nisko -> doladowanie do 80 % pelna moca przed 14:00
t1 = datetime(2026, 12, 2, 12, 0, tzinfo=W)
sl2 = [t1 + timedelta(minutes=15 * i) for i in range(24)]
o2 = (datetime(2026, 12, 2, 14, 0, tzinfo=W), datetime(2026, 12, 2, 16, 0, tzinfo=W))
h2 = soc_of(planner.plan(sl2, {s: 0.5 for s in sl2}, {}, {s: 0.4 for s in sl2}, {}, 30, p, 15, 12000, 6000, outages=[o2])[0])
assert h2["02 14:45"].soc >= 79.9, h2["02 14:45"].soc
assert h2["02 14:00"].action == "charge", h2["02 14:00"]

# --- API PGE: parsowanie, sklejanie ulic, wybor miejscowosci ---------------------------------------
raw = {"items": [
    {"id": 1, "type": 2, "cityName": "Rozalin", "streetName": "Jagodowa", "startAt": "2026-12-02T11:00:00", "stopAt": "2026-12-02T15:00:00"},
    {"id": 2, "type": 2, "cityName": "Rozalin", "streetName": "Pawia", "startAt": "2026-12-02T11:00:00", "stopAt": "2026-12-02T15:00:00"},
    {"id": 3, "type": 1, "cityName": "Rozalin", "streetName": "Urocza", "startAt": "2026-12-01 09:10", "stopAt": "2026-12-01 13:00"},
    {"id": 4, "type": 2, "cityName": "Rozalin", "streetName": "X", "startAt": "2026-12-03T09:00:00", "stopAt": "2026-12-03T13:00:00", "revoked": True},
]}
it = outages.merge(outages.parse(raw, "Rozalin"))
assert len(it) == 2 and it[0]["typ"] == "awaria" and it[1]["ulice"] == ["Jagodowa", "Pawia"], it
assert it[1]["od"] == o[0] and it[1]["do"] == o[1]
now = datetime(2026, 12, 1, 10, 0, tzinfo=W)
assert outages.windows(it, now) == [o]
assert outages.windows(it, datetime(2026, 12, 2, 15, 30, tzinfo=W)) == [o]          # jeszcze godzina po koncu
assert outages.windows(it, datetime(2026, 12, 2, 16, 1, tzinfo=W)) == []
assert outages.parse([{"type": 2, "startAt": "2026-12-02T11:00:00+01:00", "stopAt": None}], "Parole")[0]["wies"] == "Parole"
cands = [{"cityName": "Rusiec", "countyName": "bełchatowski", "citySym": "0540000"}, {"cityName": "Rusiec", "countyName": "pruszkowski", "citySym": "0005900"},
         {"cityName": "Rusiec Kolonia", "countyName": "pruszkowski", "citySym": "1"}]
assert outages.pick_city(cands, "rusiec", "pruszkowski") == "0005900"
assert outages.pick_city(cands, "Rusiec", "warszawski") is None
assert outages.split_w("Siestrzeń (grodziski)", "pruszkowski") == ("Siestrzeń", "grodziski") and outages.split_w("Urzut", "pruszkowski") == ("Urzut", "pruszkowski")
assert outages.DEFAULT_WSIE == ["Rozalin", "Młochów", "Kostowiec", "Urzut", "Siestrzeń (grodziski)"]
print("OK przerwa PGE: magazyn >= 80 % od 06:00 do 16:00, parsowanie API")
