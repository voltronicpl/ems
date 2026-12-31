"""Liczby EMS: parametry algorytmu (lato/zima), ilosci do kupna/sprzedazy, interwal odczytu dataloggera."""
from __future__ import annotations

from homeassistant.components.number import NumberMode, RestoreNumber
from homeassistant.const import EntityCategory
from homeassistant.helpers.restore_state import RestoredExtraData

from .const import DEFAULT_POLL, DOMAIN, MANUAL, PARAMS, POLL_NUMBER
from .diag import get_logger
from .entity import EmsEntity
from .planner import AUTO_THR

LOG = get_logger("parametry")
# v0.6.81: jednorazowa zmiana starej wartosci domyslnej; znacznik zapisany razem z wartoscia encji, wiec nie powtorzy sie
MIGR = {"min_zysk_sprzedazy": (0.20, 0.10)}
MIGR_FLAG = "ems_v0681"


async def async_setup_entry(hass, entry, async_add_entities) -> None:
    e = hass.data[DOMAIN][entry.entry_id]
    ents = [EmsParam(e, k, v, EntityCategory.CONFIG) for k, v in PARAMS.items()]
    ents += [EmsParam(e, k, v, None) for k, v in MANUAL.items()]
    ents.append(EmsPollInterval(e))
    async_add_entities(ents)


class EmsParam(EmsEntity, RestoreNumber):
    _dom = "number"
    _attr_mode = NumberMode.BOX

    def __init__(self, engine, key, spec, cat) -> None:
        name, mn, mx, step, unit, default = spec
        super().__init__(engine, key, name)
        self.key = key
        self._attr_native_min_value, self._attr_native_max_value, self._attr_native_step = mn, mx, step
        self._attr_native_unit_of_measurement = unit
        self._attr_entity_category = cat

    async def async_added_to_hass(self) -> None:
        await super().async_added_to_hass()
        last = await self.async_get_last_number_data()
        if last and last.native_value is not None and self.key not in AUTO_THR:
            self.engine.p[self.key] = await self._migrate(last.native_value)
        if self.key in AUTO_THR:
            self.engine.auto_thr()

    async def _migrate(self, value: float) -> float:
        """Stara wartosc domyslna -> nowa, tylko raz; wartosc ustawiona przez uzytkownika zostaje."""
        if self.key not in MIGR:
            return value
        extra = await self.async_get_last_extra_data()
        old, new = MIGR[self.key]
        if (extra and extra.as_dict().get(MIGR_FLAG)) or abs(value - old) > 1e-6:
            return value
        LOG.info("Parametr %s: stara wartosc domyslna %.2f -> %.2f (jednorazowo)", self.key, old, new)
        return new

    @property
    def extra_restore_state_data(self):
        data = super().extra_restore_state_data
        return RestoredExtraData({**data.as_dict(), MIGR_FLAG: True}) if self.key in MIGR else data

    @property
    def native_value(self) -> float:
        return self.engine.p[self.key]

    async def async_set_native_value(self, value: float) -> None:
        if self.key in AUTO_THR:
            LOG.warning("Parametr %s liczony automatycznie (%.2f) – zmiana recznie zignorowana", self.key, self.engine.p[self.key])
            self.async_write_ha_state()
            return
        LOG.info("Parametr %s: %s -> %s", self.key, self.engine.p[self.key], value)
        self.engine.p[self.key] = value
        self.engine.auto_thr()
        self.async_write_ha_state()


class EmsPollInterval(EmsEntity, RestoreNumber):
    _dom = "number"
    """Jak czesto datalogger czyta falownik - przekazywane do number.<dev>_interwal_odczytu."""

    _attr_mode = NumberMode.BOX
    _attr_native_min_value, _attr_native_max_value, _attr_native_step = 5, 600, 1
    _attr_native_unit_of_measurement = "s"
    _attr_entity_category = EntityCategory.CONFIG

    def __init__(self, engine) -> None:
        super().__init__(engine, "interwal", "Interwal odczytu")
        self._target = f"number.{engine.dev}_{POLL_NUMBER}"

    @property
    def native_value(self) -> float:
        st = self.hass.states.get(self._target) if self.hass else None
        try:
            return float(st.state)
        except (AttributeError, ValueError, TypeError):
            return DEFAULT_POLL

    async def async_set_native_value(self, value: float) -> None:
        await self.hass.services.async_call("number", "set_value", {"entity_id": self._target, "value": value}, blocking=True)
        self.async_write_ha_state()
