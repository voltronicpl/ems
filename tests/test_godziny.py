"""Test bez HA: srednie godzinowe dla starych dni (energy.day_hours) – kolejnosc zrodel, znaki, jednostki."""
import asyncio, sys, types
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / "custom_components" / "ems"
T0 = datetime(2026, 12, 1, tzinfo=timezone.utc)
h = lambda i: T0 + timedelta(hours=i)  # noqa: E731


def mod(name, **kw):
    m = types.ModuleType(name); m.__dict__.update(kw); sys.modules[name] = m; return m


async def _stats(hass, ids, a, b, kinds):
    if "mean" in kinds:      # datalogger: tylko godzina 0, w watach
        return {"sensor.ecobss_obciazenie_moc_suma": [{"start": h(0).timestamp(), "mean": 1500}],
                "sensor.ecobss_siec_moc_suma": [{"start": h(0), "mean": -800}]}
    return {"sensor.ecobss_energia_siec_import_lacznie": [{"start": h(2), "change": 3.0}],
            "sensor.ecobss_energia_siec_export_lacznie": [{"start": h(2), "change": 0.5}],
            "sensor.ecobss_energia_zuzycie_dom_lacznie": [{"start": h(2), "change": 2.0}],
            "sensor.ecobss_energia_bateria_ladowanie_lacznie": [{"start": h(2), "change": 1.0}]}


async def history(hass, dev, a, b):   # sniffer: godzina 1
    o = {k: {} for k in ("load", "pv1", "pv2", "pv3", "pv4", "soc", "imp", "exp")}
    o["load"][h(0)] = 9999; o["load"][h(1)] = 700; o["pv1"][h(1)] = 200; o["pv2"][h(1)] = 100; o["soc"][h(1)] = 55; o["imp"][h(1)] = 0.4
    return o

mod("homeassistant"); mod("homeassistant.components"); mod("homeassistant.components.http", HomeAssistantView=object)
pkg = mod("ems"); pkg.__path__ = [str(ROOT)]
mod("ems.prices"); pkg.prices = sys.modules["ems.prices"]
mod("ems.backtest", _stats=_stats, history=history, _ts=lambda x: datetime.fromtimestamp(x, timezone.utc) if isinstance(x, (int, float)) else x)
mod("ems.const", DOMAIN="ems"); mod("ems.tariff", buy_price=lambda t: 1.0)
import logging
mod("ems.diag", get_logger=logging.getLogger)
from ems import energy  # noqa: E402

r = asyncio.run(energy.day_hours(None, types.SimpleNamespace(dev="ecobss"), T0, h(24)))
ms = lambda i: int(h(i).timestamp() * 1000)  # noqa: E731
assert r[ms(0)]["dom"] == 1.5 and r[ms(0)]["grid"] == -0.8, r
assert r[ms(1)] == {"pv": 0.3, "dom": 0.7, "grid": 0.4, "soc": 55}, r
assert r[ms(2)] == {"dom": 2.0, "grid": 2.5, "bat": -1.0}, r
print("OK godziny: datalogger -> sniffer -> liczniki, znaki i jednostki")
