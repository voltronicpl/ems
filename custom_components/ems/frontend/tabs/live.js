// Zakladka Live: schemat falownika (PV, magazyn, porty GRID / LOAD / GEN, siec, dom) + obie baterie (Pace L15, JK BMS) i mostek ESP.
// Instalacja: dom wisi tylko na porcie LOAD, port GRID idzie tylko do sieci PGE.
import { S, fmt, esc, ui } from "../core.js";
import { icR, icRP } from "../icons.js";
export const title = `<span class="lv-tt"><svg class="lv-ic" width="26" height="22" viewBox="0 0 28 24" aria-hidden="true"><path class="a1" d="M8.6 7.2a7 7 0 0 0 0 9.6M19.4 7.2a7 7 0 0 1 0 9.6"/><path class="a2" d="M5 3.8a11.8 11.8 0 0 0 0 16.4M23 3.8a11.8 11.8 0 0 1 0 16.4"/><circle class="b" cx="14" cy="12" r="4.2"/><circle cx="12.7" cy="10.6" r="1.1" fill="#fff" stroke="none" opacity=".8"/></svg>Live</span>`;

const C = { pv: "#facc15", out: "#3ee07a", chg: "#ff9f1a", imp: "#ff5d6c", exp: "#3aa0ff", off: "#3a4a5b", dom: "#8fc0ff", inv: "#2a8cff" };
const I = {
  panel: `<path d="M6 5h20l4 17H2z" fill="#1546a0" stroke="#dbe7f3" stroke-width="1.5"/><path d="M4.7 11h22.6M3.4 16.5h25.2M12.5 5l-2 17M19.5 5l2 17" stroke="#8fc0ff" stroke-width="1"/><path d="M16 22v6M10 28h12" stroke="#cbd5e1" stroke-width="2"/>`,
  plug: `<path d="M11 4v7M21 4v7" stroke="#cbd5e1" stroke-width="2.6" stroke-linecap="round"/><path d="M7 11h18v5a9 9 0 0 1-18 0z" fill="#0d3a22" stroke="#3ee07a" stroke-width="2"/><path d="M16 25v5" stroke="#3ee07a" stroke-width="2.6"/>`,
  port: `<rect x="4" y="5" width="24" height="22" rx="4" fill="#0f2c4d" stroke="#60a5fa" stroke-width="2"/><g fill="#8fc0ff"><circle cx="10" cy="13" r="2"/><circle cx="16" cy="13" r="2"/><circle cx="22" cy="13" r="2"/></g><path d="M10 15v7M16 15v7M22 15v7" stroke="#8fc0ff" stroke-width="1.6"/>`,
  gen: `<rect x="3" y="10" width="26" height="15" rx="3" fill="#22303e" stroke="#94a3b8" stroke-width="2"/><circle cx="12" cy="17.5" r="4.5" fill="none" stroke="#cbd5e1" stroke-width="2"/><path d="M20 15h6M20 20h6M8 10V6h8v4" stroke="#94a3b8" stroke-width="2" fill="none"/>`,
};
const pic = (n, s = 42) => I[n] ? `<svg width="${s}" height="${s}" viewBox="0 0 32 32" fill="none">${I[n]}</svg>` : icR(n, s);

const LV_CSS = `
.lv svg{overflow:visible}.lv-st{position:relative;display:grid;grid-template-columns:1.05fr 1.1fr 1fr 1.08fr;column-gap:clamp(48px,4.6vw,90px);align-items:stretch}
.lv-col{display:flex;flex-direction:column;gap:16px;justify-content:space-between;min-width:0}
.lv-w,.lv-jn svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}.lv-w path,.lv-jn path,.lv-mini path.f{fill:none;stroke-linecap:round}
.lv-run{animation:lvfl linear infinite}.lv-rev{animation-direction:reverse}@keyframes lvfl{to{stroke-dashoffset:-60}}
.lv-c{position:relative;z-index:1;min-width:0;background:linear-gradient(150deg,#0f2236f2,#0b1a2bf2);border:1px solid #1f3d5c;border-top:3px solid var(--k,#2a4560);border-radius:14px;padding:12px 14px;display:flex;flex-direction:column;gap:9px;font-size:14px;line-height:1.4}
.lv-c.off{opacity:.62}.lv-t{display:flex;align-items:center;gap:10px}.lv-t>svg{flex:none;filter:drop-shadow(0 0 5px #ffffff22)}
.lv-n{font-size:15px;font-weight:700;line-height:1.2;min-width:0}.lv-t small{display:block;color:#9bb3c6;font-size:12.5px;font-weight:400}
.lv-big{margin-left:auto;text-align:right;font-size:25px;font-weight:700;line-height:1.05;white-space:nowrap;color:color-mix(in srgb,var(--k,#fff) 78%,#fff)}.lv-t .lv-big small{font-weight:500;color:#cbd5e1;margin-top:3px}
.lv-p .lv-big{font-size:20px}.lv-p .lv-t{gap:8px}.lv-p .lv-t>svg{width:32px;height:32px}
.lv table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums;font-size:14px}.lv th{font-weight:400;color:#8fa6bd;font-size:12.5px;text-align:right;padding:0 0 2px;border:0}
.lv td{padding:4px 0;text-align:right;border:0;border-top:1px solid #ffffff12;white-space:nowrap;font-weight:500}.lv th:first-child,.lv td:first-child{text-align:left;color:#9bb3c6}
.lv dl{margin:0;align-content:start;display:grid;grid-template-columns:auto 1fr;font-variant-numeric:tabular-nums}.lv dt,.lv dd{margin:0;padding:4px 0;border-top:1px solid #ffffff12}.lv dt{color:#9bb3c6;padding-right:8px}.lv dd{text-align:right;font-weight:500;overflow-wrap:anywhere}
.lv-hd{color:#8fa6bd;font-size:12.5px;margin-bottom:-6px}.lv-soc{height:16px;border-radius:6px;background:#0f2a1c;border:1px solid #1d4a31;overflow:hidden}.lv-soc i{display:block;height:100%;background:linear-gradient(90deg,#16c060,#3dff8f)}
.lv-inv{height:100%;justify-content:space-between;border-color:#3a77b8;box-shadow:0 0 26px #2a8cff30}
.lv-dev{border-radius:16px;background:linear-gradient(160deg,#eef3f8,#aebccb);padding:14px 14px 10px;color:#1b2b3a;box-shadow:inset 0 -8px 14px #0003}
.lv-lcd{background:#06182a;border:2px solid #22384d;border-radius:9px;color:#8fe3ff;padding:12px;text-align:center;overflow-wrap:anywhere}.lv-lcd b{display:block;font-size:18px;color:#fff;line-height:1.25}.lv-lcd span{font-size:13px}
.lv-led{display:flex;justify-content:center;gap:16px;margin-top:9px;font-size:12.5px;font-weight:600}.lv-led i{display:inline-block;width:8px;height:8px;border-radius:50%;background:#93a2b1;margin-right:5px}.lv-led .on i{background:#12b85c;box-shadow:0 0 7px #12b85c}
.lv-term{display:flex;justify-content:space-between;font-size:12.5px;font-weight:600;color:#9bb3c6}
.lv-jn{position:relative;height:46px}.lv-bt{display:grid;grid-template-columns:1fr 1fr .56fr;gap:16px;align-items:stretch}.lv-2{display:grid;grid-template-columns:1fr 1.12fr;gap:4px 18px}
.lv-old .lv-cel,.lv-old .lv-2,.lv-old .lv-soc,.lv-old .lv-key{opacity:.45}
.lv-cel{display:grid;grid-template-columns:repeat(8,1fr);gap:5px}.lv-ce{position:relative;height:62px;border:1.5px solid #2f6b49;border-radius:6px;background:#0b2116;overflow:hidden;display:flex;flex-direction:column;align-items:center;justify-content:center;font-variant-numeric:tabular-nums}
.lv-ce i{position:absolute;inset:auto 0 0;background:linear-gradient(0deg,#0f7a40,#17a659);opacity:.75}.lv-ce b,.lv-ce span{position:relative}.lv-ce b{font-size:14px}.lv-ce span{font-size:12px;color:#d3e6db}
.lv-ce.hi{border-color:#ffb547;box-shadow:0 0 8px #ffb54766}.lv-ce.lo{border-color:#5cb0ff;box-shadow:0 0 8px #5cb0ff66}
.lv-key{display:flex;gap:6px 16px;flex-wrap:wrap;font-size:12.5px;color:#cbd5e1}.lv-key i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:6px}
.lv-sw{all:unset;box-sizing:border-box;cursor:pointer;display:flex;align-items:center;gap:10px;font-weight:500;min-height:40px}.lv-sw:focus-visible{outline:2px solid #fff;border-radius:6px}.lv-sw[disabled]{opacity:.45;cursor:default}
.lv-sw u{flex:none;width:40px;height:22px;border-radius:11px;background:#33465a;position:relative}.lv-sw u:after{content:"";position:absolute;left:3px;top:3px;width:16px;height:16px;border-radius:50%;background:#fff}.lv-sw.on u{background:#11a86a}.lv-sw.on u:after{left:21px}
.lv-nt{color:#ffd58a;font-size:12.5px}.lv-ok{color:#3ee07a}.lv-no{color:#9bb3c6}
.lv-mini{margin-bottom:12px;background:#0b1a2bd9;border:1px solid #1f3d5c;border-radius:14px}.lv-mini>svg{display:block;width:100%;max-width:560px;margin:auto}.lv-mini text{text-anchor:middle;fill:#fff;font-weight:700;font-size:19px}.lv-mini text.n{fill:#9bb3c6;font-weight:400;font-size:14px}
.lv-nar .lv-st{grid-template-columns:1fr 1fr;gap:12px}.lv-nar .lv-col{display:contents}.lv-nar .lv-w,.lv-nar .lv-jn{display:none}.lv-nar .lv-inv{height:auto;grid-row:span 2}.lv-nar .lv-bt{grid-template-columns:1fr 1fr;gap:12px;margin-top:12px}.lv-nar #lv-esp,.lv-nar #lv-ho{grid-column:1/-1}
.lv-mob .lv-st,.lv-mob .lv-bt,.lv-mob .lv-2{grid-template-columns:minmax(0,1fr)}.lv-mob .lv-cel{grid-template-columns:repeat(4,1fr)}
.lv-ask{position:fixed;inset:0;z-index:50;background:#000a;display:grid;place-items:center;padding:16px}.lv-ask>div{max-width:440px;background:#0f2236;border:1px solid #6b4f12;border-radius:14px;padding:18px;font-size:15px;line-height:1.5}.lv-ask p{margin:8px 0 14px;color:#cbd5e1}.lv-ask .btn{margin-right:8px}
@media(prefers-reduced-motion:reduce){.lv-run{animation:none}}`;

// ---- encje mostka ESP: prefiks szukany po koncowce (u uzytkownika moze byc inny niz pace_podsluch) ----
const MARK = ["_jk_cela_01", "_l15_soc", "_stan_do_l15"];
const br = { p: null, at: 0 };
function prefix(h) {
  if (br.p && MARK.some(m => h.states[`sensor.${br.p}${m}`])) return br.p;
  if (Date.now() - br.at < 15000 && br.at) return br.p;
  br.at = Date.now(); br.p = null;
  for (const id in h.states) { if (!id.startsWith("sensor.")) continue; const m = MARK.find(x => id.endsWith(x)); if (m) { br.p = id.slice(7, -m.length); break; } }
  return br.p;
}
const BAD = ["unavailable", "unknown", "", "nan", "None"];
const ok = s => s && !BAD.includes(s.state);
let ask = false;

// linia przeplywu: moc |w| < 5 -> szara; faza animacji z zegara, wiec przerysowanie panelu nie robi skoku
function line(d, w, fwd, col, sw = 3) {
  const a = Math.abs(w || 0);
  if (a < 5) return `<path class="f" d="${d}" stroke="${C.off}" stroke-width="${sw * .8}"/>`;
  const t = a < 500 ? 1.6 : a < 1500 ? 1 : .6, del = -((Date.now() / 1000) % t);
  return `<path class="f" d="${d}" stroke="${col}" stroke-width="${sw * 2.6}" opacity=".16"/><path class="f" d="${d}" stroke="${col}" stroke-width="${sw * .7}" opacity=".5"/><path d="${d}" stroke="${col}" stroke-width="${sw * 1.3}" stroke-dasharray="18 42" class="f lv-run ${fwd ? "" : "lv-rev"}" style="animation-duration:${t}s;animation-delay:${del.toFixed(2)}s"/>`;
}
const L = r => `<dl>${r.map(x => `<dt>${x[0]}</dt><dd>${x[1]}</dd>`).join("")}</dl>`;
const T = (i, name, sm, big, st) => `<div class="lv-t">${pic(i)}<div class="lv-n">${name}<small>${sm}</small></div><div class="lv-big">${big}${st ? `<small>${st}</small>` : ""}</div></div>`;
const card = (id, k, html, cls = "") => `<section class="lv-c ${cls}" id="lv-${id}" style="--k:${k}">${html}</section>`;
const kw = w => w == null ? "–" : fmt(Math.abs(w) / 1000, 2, "kW");
const ago = ms => { const m = Math.floor((Date.now() - ms) / 6e4); return m < 1 ? "przed chwilą" : m < 60 ? `${m} min temu` : m < 2880 ? `${Math.floor(m / 60)} h temu` : `${Math.floor(m / 1440)} dni temu`; };

let W = {};   // dane do linii, liczone w render, rysowane w bind (po wstawieniu HTML)

export function render(c) {
  const h = c.hass, v = k => c.v(k), n = (k, u = "", d = 0, abs) => { const x = v(k); return fmt(x != null && abs ? Math.abs(x) : x, d, u); };
  const txt = k => { const s = S(h, c.e(k)); return ok(s) ? esc(s.state) : "–"; };
  const P3 = cols => `<table><tr><th>Faza</th>${cols.map(x => `<th>${x[1]}</th>`).join("")}</tr>${[1, 2, 3].map(l => `<tr><td>L${l}</td>${cols.map(x => `<td>${n(`${x[0]}_l${l}`, x[2], x[3], x[4])}</td>`).join("")}</tr>`).join("")}</table>`;
  const E = r => `<table><tr><th>Energia, kWh</th><th>dziś</th><th>łącznie</th></tr>${r.map(x => `<tr><td>${x[0]}</td><td>${n(x[1] + "_dzisiaj", "", 1)}</td><td>${n(x[1] + "_lacznie", "", 1)}</td></tr>`).join("")}</table>`;
  const pv = v("pv_moc_suma"), bat = v("bateria_moc"), grid = v("siec_moc_suma"), dom = v("obciazenie_moc_suma"), load = v("ups_moc_suma"), inv = v("przetwornica_moc_suma"), gen = v("gen_moc_suma"), soc = v("bateria_soc");
  const on = (x, m = 5) => Math.abs(x || 0) >= m, genOn = on(gen, 20);
  const kp = on(pv) ? C.pv : C.off, kb = !on(bat) ? C.off : bat > 0 ? C.out : C.chg, kg = !on(grid) ? C.off : grid > 0 ? C.imp : C.exp, kd = on(dom) ? C.dom : C.off;
  const tb = !on(bat) ? "postój" : bat > 0 ? "rozładowanie" : "ładowanie", tg = !on(grid) ? "bez przepływu" : grid > 0 ? "pobór" : "oddawanie";

  const inverter = `<div class="lv-st"><svg class="lv-w"></svg><div class="lv-col">${
    card("pv", kp, T("panel", "Panele PV", on(pv) ? "produkują" : "nie produkują", kw(pv)) +
      `<table><tr><th>String</th><th>Napięcie</th><th>Prąd</th><th>Moc</th></tr>${[1, 2, 3, 4].map(i => `<tr><td>PV${i}</td><td>${i < 3 ? n(`pv${i}_napiecie`, "V", 1) : "–"}</td><td>${i < 3 ? n(`pv${i}_prad`, "A", 1) : "–"}</td><td>${n(`pv${i}_moc`, "W")}</td></tr>`).join("")}</table>` + E([["Produkcja", "energia_pv_produkcja"]]))}${
    card("bat", kb, T("battery", "Magazyn", tb, kw(bat), "SOC " + fmt(soc, 0, "%")) + `<div class="lv-soc"><i style="width:${Math.max(0, Math.min(100, soc || 0))}%"></i></div>` +
      L([["Napięcie / prąd", n("bateria_napiecie", "V", 1) + " / " + n("bateria_prad", "A", 1, 1)], ["Temperatura", n("temperatura_baterii", "°C", 1)], ["Pojemność", n("bateria_pojemnosc", "Ah")]]) +
      `<div class="lv-hd">BMS (dane w falowniku)</div>` + L([["SOC / SOH", n("bms_soc", "%") + " / " + n("bms_soh", "%")], ["Napięcie", n("bms_napiecie_baterii", "V", 1)],
        ["Limit ładowania", n("bms_napiecie_ladowania", "V", 1) + " / " + n("bms_prad_ladowania", "A")], ["Limit rozład.", n("bms_napiecie_rozladowania", "V", 1) + " / " + n("bms_prad_rozladowania", "A")]]) +
      E([["Ładowanie", "energia_bateria_ladowanie"], ["Rozładow.", "energia_bateria_rozladowanie"]]))}</div><div class="lv-col">${
    card("inv", C.inv, `<div class="lv-t"><div class="lv-n" style="font-size:18px">Falownik<small>${txt("falownik_typ_urzadzenia")}</small></div></div>
      <div class="lv-dev"><div class="lv-lcd"><span>Stan pracy</span><b>${txt("falownik_stan_pracy")}</b></div><div class="lv-led"><span class="${on(pv) ? "on" : ""}"><i></i>PV</span><span class="${on(bat) ? "on" : ""}"><i></i>BAT</span><span class="${(v("siec_napiecie_l1") || 0) > 100 ? "on" : ""}"><i></i>SIEĆ</span></div></div>
      <div class="lv-term"><span>◀ DC: PV, bateria</span><span>AC: sieć, dom ▶</span></div>
      <div class="lv-t">${pic("bolt", 34)}<div class="lv-n">Przetwornica<small>${!on(inv) ? "postój" : inv > 0 ? "DC na AC" : "AC na DC"}</small></div><div class="lv-big" style="color:#fff;font-size:22px">${kw(inv)}</div></div>` +
      P3([["przetwornica_napiecie", "Napięcie", "V", 1], ["przetwornica_prad", "Prąd", "A", 1, 1], ["przetwornica_moc", "Moc", "W", 0]]) +
      L([["Częstotliwość", n("przetwornica_czestotliwosc", "Hz", 2)], ["Temp. przetwornicy", n("temperatura_przetwornicy", "°C", 1)], ["Temp. radiatora", n("temperatura_radiatora", "°C", 1)], ["Protokół (RAW)", txt("falownik_protokol_raw")]]), "lv-inv")}</div><div class="lv-col">${
    card("pg", kg, T("port", "Port GRID", tg, kw(v("siec_moc_inner_suma"))) + P3([["siec_moc_inner", "Moc na porcie", "W", 0]]), "lv-p")}${
    card("pu", on(load) ? C.out : C.off, T("plug", "Port LOAD", "zasilanie domu", kw(load)) + P3([["ups_moc", "Moc LOAD", "W", 0]]), "lv-p")}${
    card("ge", genOn ? C.pv : C.off, T("gen", "Port GEN", genOn ? "pracuje" : "nieużywany", kw(gen)) + P3([["gen_napiecie", "Napięcie", "V", 1], ["gen_moc", "Moc", "W", 0]]), "lv-p" + (genOn ? "" : " off"))}</div><div class="lv-col">${
    card("gr", kg, T("tower", "Sieć PGE", tg, kw(grid), n("siec_czestotliwosc", "Hz", 2)) + P3([["siec_napiecie", "Napięcie", "V", 1], ["siec_prad", "Prąd", "A", 1, 1], ["siec_moc", "Moc", "W", 0]]) + E([["Pobór", "energia_siec_import"], ["Oddanie", "energia_siec_export"]]))}${
    card("ho", kd, T("home", "Dom", "całe zużycie", kw(dom), n("obciazenie_czestotliwosc", "Hz", 2)) + P3([["obciazenie_napiecie", "Napięcie", "V", 1], ["obciazenie_moc", "Moc", "W", 0]]) + E([["Zużycie", "energia_zuzycie_dom"]]))}</div></div>`;

  const N = (x, y, i, name, val, k) => `<circle cx="${x}" cy="${y}" r="37" fill="#0b1a2b" stroke="${k}" stroke-width="2.5"/><svg x="${x - 21}" y="${y - 21}" width="42" height="42" viewBox="0 0 32 32" fill="none">${I[i] || icRP(i)}</svg><text x="${x}" y="${y + 60}">${val}</text><text class="n" x="${x}" y="${y + 78}">${name}</text>`;
  const nar = ui.w < 1100, mob = ui.w <= 700;
  const mini = nar ? `<div class="lv-mini"><svg viewBox="0 0 440 345">${line("M75 55C170 55 150 160 220 160", pv, true, C.pv)}${line("M75 245C170 245 150 160 220 160", bat, bat > 0, kb)}${line("M220 160C290 160 270 55 365 55", grid, grid < 0, kg)}${line("M220 160C290 160 270 245 365 245", dom, true, C.dom)}
    ${N(75, 55, "panel", "Panele PV", kw(pv), kp)}${N(75, 245, "battery", `Magazyn ${fmt(soc, 0, "%")}`, kw(bat), kb)}${N(365, 55, "tower", `Sieć, ${tg}`, kw(grid), kg)}${N(365, 245, "home", "Dom", kw(dom), kd)}${N(220, 160, "bolt", "Falownik", kw(inv), C.inv)}</svg></div>` : "";

  W = { pv, bat, grid, dom, gen, kb, kg, l15: null, jk: null };
  return `<style>${LV_CSS}</style><div class="lv ${nar ? "lv-nar" : ""} ${mob ? "lv-mob" : ""}">${mini}${inverter}${batteries(c)}</div>`;
}

function batteries(c) {
  const h = c.hass, p = prefix(h);
  if (!p) return `<div class="box" style="margin-top:16px"><b>Baterie L15 i JK</b><p class="note">Nie widzę w Home Assistant encji mostka ESP (np. sensor.pace_podsluch_jk_cela_01). Karty baterii pokażą się same, gdy encje się pojawią.</p></div>`;
  const st = (k, dom = "sensor") => S(h, `${dom}.${p}_${k}`), v = k => { const s = st(k), x = ok(s) ? parseFloat(s.state) : NaN; return isNaN(x) ? null : x; };
  const n = (k, u = "", d = 0, abs) => { const x = v(k); return fmt(x != null && abs ? Math.abs(x) : x, d, u); };
  const t = k => ok(st(k)) ? esc(st(k).state) : "–", b = k => { const s = st(k, "binary_sensor"); return !ok(s) ? "–" : s.state === "on" ? '<span class="lv-ok">wł.</span>' : '<span class="lv-no">wył.</span>'; };
  const sim = st("udawaj_baterie", "switch"), bt = st("bluetooth_do_jk", "switch"), say = t("stan_do_l15");
  // L15 oddaje dane tylko, gdy mostek jej odpowiada; po wylaczeniu encje trzymaja ostatnia wartosc -> wyszarz i nie rysuj przeplywu
  const old = sim?.state === "off" || say.startsWith("CISZA");
  const cells = q => Array.from({ length: 16 }, (_, i) => v(`${q}_cela_${String(i + 1).padStart(2, "0")}`));
  const last = Math.max(0, ...Object.values(["soc", "prad", "napiecie", "ah_zostalo", ...Array.from({ length: 16 }, (_, i) => `cela_${String(i + 1).padStart(2, "0")}`)]).map(k => st("l15_" + k)).filter(ok).map(s => Date.parse(s.last_updated) || 0));
  const tmp = (q, a) => { const x = a.map(i => n(`${q}_temp_${i}`, "", 1)); return x.every(y => y === "–") ? "–" : x.join(" / ") + " °C"; };
  // prad w JK i L15: plus = ladowanie (odwrotnie niz bateria_moc falownika)
  const one = (id, q, name, no, left, right, stale) => {
    const cs = cells(q), has = cs.filter(x => x != null), mx = Math.max(...has), mn = Math.min(...has), a = v(`${q}_prad`), so = v(`${q}_soc`), none = !has.length && a == null && so == null;
    const run = !stale && a != null && Math.abs(a) >= .1, k = !run ? C.off : a > 0 ? C.chg : C.out;
    W[q] = run ? { a, k, w: Math.abs(a) * 52 } : null;
    const sm = none ? "brak odczytu" : stale ? `dane ${last ? ago(last) : "nieaktualne"}` : `${a == null ? "brak prądu" : !run ? "postój" : a > 0 ? "ładowanie" : "rozładowanie"}, bateria ${no}`;
    return card(id, k, T("battery", name, sm, fmt(so, 0, "%"), n(`${q}_moc`, "W", 0, 1)) + `<div class="lv-soc"><i style="width:${Math.max(0, Math.min(100, so || 0))}%"></i></div>` +
      (stale ? `<span class="lv-nt">${none ? "" : "Stare dane. "}L15 odpowiada tylko, gdy „Udawaj baterię” jest włączone, a dane z JK są dobre.</span>` : "") +
      `<div class="lv-cel">${cs.map((x, i) => `<div class="lv-ce ${x != null && mx > mn ? (x === mx ? "hi" : x === mn ? "lo" : "") : ""}"><i style="height:${x == null ? 0 : Math.max(0, Math.min(100, (x - 2.8) / .85 * 100))}%"></i><span>${i + 1}</span><b>${fmt(x, 3)}</b></div>`).join("")}</div>
      <div class="lv-key"><span>16 cel, V</span><span><i style="background:#ffb547"></i>najwyższa</span><span><i style="background:#5cb0ff"></i>najniższa</span><span>Różnica: <b>${n(`${q}_roznica_cel`, "V", 3)}</b></span></div><div class="lv-2">` +
      L([["Napięcie", n(`${q}_napiecie`, "V", 2)], ["Prąd", n(`${q}_prad`, "A", 1, 1)], ["Zostało", n(`${q}_ah_zostalo`, "Ah", 1)], ["Pełna", n(`${q}_ah_pelna`, "Ah", 1)], ["Cykle", n(`${q}_cykle`)], ...left]) + L(right) + `</div>`, stale ? "lv-old" : "");
  };
  const kon = (i, j) => `${n("l15_koncowka_" + i)} / ${n("l15_koncowka_" + j)}`;
  const l15 = one("l15", "l15", "Pace L15", 1, [["Końcówka 1 / 2", kon(1, 2)]], [["Temp. 1 / 2", tmp("l15", [1, 2])], ["Temp. 3 / 4", tmp("l15", [3, 4])], ["Temp. PCB", n("l15_temp_pcb", "°C", 1)], ["Temp. otoczenia", n("l15_temp_otoczenia", "°C", 1)], ["Końcówka 3 / 4", kon(3, 4)]], old);
  const jk = one("jk", "jk", "Bateria JK", 2, [["SOH", n("jk_soh", "%")], ["MOSFET ład.", b("jk_mosfet_ladowania")], ["MOSFET rozł.", b("jk_mosfet_rozladowania")], ["Balansowanie", b("jk_balansuje")]],
    [["Temp. 1 / 2", tmp("jk", [1, 2])], ["Temp. 3 / 4", tmp("jk", [3, 4])], ["Temp. 5", tmp("jk", [5])], ["Temp. MOSFET", n("jk_temp_mosfet", "°C", 1)], ["Alarmy", st("jk_alarmy")?.state === "" ? "brak" : t("jk_alarmy")], ["Kod alarmów", t("jk_alarmy_kod")], ["Model", `<span style="white-space:nowrap;font-size:13px">${t("jk_model")}</span>`], ["Sprzęt", t("jk_wersja_sprzetu")], ["Soft", t("jk_wersja_softu")]], false);
  const sw = (key, s, name, sub) => `<button class="lv-sw ${s?.state === "on" ? "on" : ""}" data-lv="${key}" role="switch" aria-checked="${s?.state === "on"}" ${ok(s) ? "" : "disabled"}><u></u><span>${name}<small class="lv-nt" style="display:block">${ok(s) ? sub : "niedostępny"}</small></span></button>`;
  const esp = card("esp", "#60a5fa", T("port", "Mostek ESP", "JK ↔ L15", "") + `<div class="lv-lcd"><span>Stan do L15</span><b style="font-size:15px">${say}</b></div>` +
    sw("udawaj_baterie", sim, "Udawaj baterię", "włączenie pyta o potwierdzenie") + sw("bluetooth_do_jk", bt, "Bluetooth do JK", "wyłącz, żeby wejść apką JK") +
    L([["Ramki", n("licznik_ramek")], ["Odpowiedzi", n("licznik_odpowiedzi")], ["Wzór z L15", n("wzor_z_l15")]]));
  const dlg = ask ? `<div class="lv-ask" role="dialog" aria-modal="true"><div><b>Włączyć „Udawaj baterię”?</b><p>ESP zacznie zgłaszać się do L15 jako bateria nr 2. Włączaj tylko wtedy, gdy bateria JK jest spięta grubymi kablami z L15.</p><button class="btn pri" data-lvok>Tak, są spięte – włącz</button><button class="btn" data-lvno>Anuluj</button></div></div>` : "";
  return `<div class="lv-jn"><svg></svg></div><div class="lv-bt">${l15}${jk}${esp}</div>${dlg}`;
}

export function bind(c, r) {
  const root = r.querySelector(".lv"); if (!root) return;
  const set = (k, on) => c.call("switch", on ? "turn_on" : "turn_off", { entity_id: `switch.${br.p}_${k}` }).then(() => c.log(`Live: ${k} -> ${on ? "wl." : "wyl."}`));
  root.querySelectorAll("[data-lv]").forEach(el => el.onclick = () => { const k = el.dataset.lv, on = S(c.hass, `switch.${br.p}_${k}`)?.state === "on";
    if (k === "udawaj_baterie" && !on) { ask = true; c.render(true); return; } set(k, !on); });
  root.querySelector("[data-lvok]")?.addEventListener("click", () => { ask = false; set("udawaj_baterie", true); c.render(true); });
  root.querySelector("[data-lvno]")?.addEventListener("click", () => { ask = false; c.render(true); });
  if (!root.classList.contains("lv-nar")) wires(root);
}

function wires(root) {
  const st = root.querySelector(".lv-st"), svg = root.querySelector(".lv-w"), R = st.getBoundingClientRect(); if (!R.width) return;
  const q = (id, o = R) => { const e = root.querySelector("#lv-" + id); if (!e) return null; const b = e.getBoundingClientRect(); return { l: b.left - o.left, r: b.right - o.left, y: b.top - o.top + b.height / 2, x: b.left - o.left + b.width / 2 }; };
  const j = (a, ya, b, yb, cnt, w, fwd, col) => { const x1 = q(a).r, x2 = q(b).l, m = (x1 + x2) / 2; let o = "";
    for (let i = 0; i < cnt; i++) { const e = (i - (cnt - 1) / 2) * 9; o += line(`M${x1} ${ya + e}C${m} ${ya + e} ${m} ${yb + e} ${x2} ${yb + e}`, w, fwd, col); } return o; };
  const y = id => q(id).y;
  svg.innerHTML = j("pv", y("pv"), "inv", y("pv"), 2, W.pv, true, C.pv) + j("bat", y("bat"), "inv", y("bat"), 2, W.bat, W.bat > 0, W.kb) +
    j("inv", y("pg"), "pg", y("pg"), 3, W.grid, W.grid < 0, W.kg) + j("pg", y("pg"), "gr", y("pg"), 3, W.grid, W.grid < 0, W.kg) +
    j("inv", y("pu"), "pu", y("pu"), 3, W.dom, true, C.out) + j("pu", y("pu"), "ho", y("ho"), 3, W.dom, true, C.out) + j("inv", y("ge"), "ge", y("ge"), 3, Math.abs(W.gen || 0) >= 20 ? W.gen : 0, false, C.pv);
  const jn = root.querySelector(".lv-jn"); if (!jn) return;
  const J = jn.getBoundingClientRect(), bx = q("bat", J).x;
  jn.querySelector("svg").innerHTML = ["l15", "jk"].map(k => { const x = q(k, J).x, d = W[k]; return [-4.5, 4.5].map(e => line(`M${bx + e} 0C${bx + e} 30 ${x + e} 14 ${x + e} 46`, d ? d.w : 0, !!d && d.a > 0, d ? d.k : C.off)).join(""); }).join("");
}
