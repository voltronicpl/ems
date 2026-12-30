// v0.6.78: na ile starczy baterii – od SOC teraz do SOC minimalnego, wg prognozy zużycia z nauki i prognozy PV (sloty 15 min z sensor.ems_plan).
// Bez planowanego ładowania z sieci i sprzedaży. Zwraca { min, more }; more = starczy dłużej, niż sięga plan; null = brak danych.
const SLOT = 900000;
export function batTime(slots, { soc, socMin, capKwh, ec = 0.93, ed = 0.93, now = Date.now() }) {
  if (soc == null || !(capKwh > 0)) return null;
  const floor = socMin / 100 * capKwh;
  let e = soc / 100 * capKwh, end = null;
  if (e <= floor) return { min: 0, more: false };
  for (const s of slots || []) {
    const t0 = new Date(s.start).getTime(), t1 = t0 + SLOT;
    if (!(t1 > now)) continue;
    const from = Math.max(t0, now), part = (t1 - from) / SLOT, net = ((s.pv || 0) - (s.load || 0)) * part;
    if (end == null && t0 > now) return null;      // plan nie obejmuje chwili obecnej
    const d = net >= 0 ? net * ec : net / ed;
    if (e + d <= floor) return { min: Math.round((from + (e - floor) / -d * (t1 - from) - now) / 60000), more: false };
    e = Math.min(e + d, capKwh);
    end = t1;
  }
  return end == null ? null : { min: Math.round((end - now) / 60000), more: true };
}
export const batTimeTxt = r => r ? `Pozostało: ${r.more ? "&gt; " : ""}${String(Math.floor(r.min / 60)).padStart(2, "0")}h${String(r.min % 60).padStart(2, "0")}m` : "Pozostało: –";
