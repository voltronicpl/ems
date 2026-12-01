// v0.6.69: pasek „planowane wyłączenie prądu w okolicy” (karta custom:ems-card + Przegląd).
// Dane: sensor.ems_przerwa_planowana (atrybut `lista` z outages.py – to, co publikuje PGE Dystrybucja).
const ESC = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const HM = d => d.toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" });
const DAY = 86400000;
export const OUT_ID = "sensor.ems_przerwa_planowana";
export const OUT_WINDOW_H = 48;      // pasek pojawia się na 48 h przed przerwą

// „Dziś” / „Jutro” / „Pojutrze” / „w pt. 4.12”
export function whenLabel(od, now = new Date()) {
  const d0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()), d1 = new Date(od.getFullYear(), od.getMonth(), od.getDate());
  const n = Math.round((d1 - d0) / DAY);
  return n === 0 ? "Dziś" : n === 1 ? "Jutro" : n === 2 ? "Pojutrze" : "W " + od.toLocaleDateString("pl-PL", { weekday: "short", day: "numeric", month: "numeric" });
}

// [{kind: "awaria" | "trwa" | "plan", text}] – awarie trwające, planowane trwające i planowane w ciągu 48 h
export function outageMsgs(hass, now = new Date()) {
  const a = hass?.states?.[OUT_ID]?.attributes;
  if (!a || !Array.isArray(a.lista)) return [];
  const hold = a.trzymanie_soc ? ` Magazyn trzymany na ${Math.round(a.trzymanie_soc)} %.` : "";
  const out = [];
  for (const e of a.lista) {
    const od = new Date(e.od), dk = new Date(e.do);
    if (isNaN(od) || isNaN(dk) || dk <= now) continue;
    const gdzie = `${e.wies || ""}${e.ulice && e.ulice.length ? `, ul. ${e.ulice.slice(0, 6).join(", ")}${e.ulice.length > 6 ? ` i ${e.ulice.length - 6} innych` : ""}` : ""}`;
    if (e.typ === "awaria") { if (od <= now) out.push({ kind: "awaria", text: `Awaria prądu w okolicy wg PGE (do ok. ${HM(dk)}): ${gdzie}.` }); continue; }
    if (od <= now) out.push({ kind: "trwa", text: `Trwa planowane wyłączenie prądu w okolicy (do ${HM(dk)}): ${gdzie}.${hold}` });
    else if (od - now <= OUT_WINDOW_H * 3600000) out.push({ kind: "plan", text: `${whenLabel(od, now)} ${HM(od)}–${HM(dk)} planowane wyłączenie prądu w okolicy: ${gdzie}.${hold}` });
  }
  return out;
}

export const OUT_CSS = `.out{display:flex;flex-direction:column;gap:4px;padding:8px 12px;background:#3a2a05;border-bottom:1px solid #8a6412;color:#ffe2a3;font:600 13.5px/1.35 var(--paper-font-body1_-_font-family,Roboto,system-ui,sans-serif)}
.out div{display:flex;gap:8px;align-items:flex-start}.out .i{flex:none}.out .awaria,.out .trwa{color:#ffb3bd}`;

// HTML paska (pusty string, gdy nic nie ma)
export function outageBar(hass, cls = "out") {
  const m = outageMsgs(hass);
  return m.length ? `<div class="${cls}">${m.slice(0, 4).map(x => `<div class="${x.kind}"><span class="i">${x.kind === "awaria" ? "⚡" : "⚠"}</span><span>${ESC(x.text)}</span></div>`).join("")}</div>` : "";
}
