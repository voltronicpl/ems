// Zakladka Energia (v0.6.71): prad wg zrodla + koszt G12, urzadzenia, woda, moce na zywo, historia miesieczna.
// Zrodla i lista licznikow: konfiguracja Energii w HA (WS energy/get_prefs). Liczby: statystyki dlugoterminowe HA
// (WS recorder/statistics_during_period). Nic nie zapisuje – tylko odczyt.
import { fmt, esc, num, cheapAt, G12_ZL, ui } from "../core.js";
export const title = "Energia";

const st = { okres: "dzien", ref: null, cmp: true, prefs: null, prefsAt: 0, d: null, key: "", busy: false, at: 0, hist: null, histAt: 0, histBusy: false, sel: {} };
const OKR = { dzien: "Dzień", tydz: "Tydzień", mies: "Miesiąc", rok: "Rok" };
const PREV = { dzien: "poprzednim dniem", tydz: "poprzednim tygodniem", mies: "poprzednim miesiącem", rok: "poprzednim rokiem" };
const MIES = ["sty", "lut", "mar", "kwi", "maj", "cze", "lip", "sie", "wrz", "paź", "lis", "gru"];
const MIESL = ["Styczeń", "Luty", "Marzec", "Kwiecień", "Maj", "Czerwiec", "Lipiec", "Sierpień", "Wrzesień", "Październik", "Listopad", "Grudzień"];
const WD = ["nd", "pn", "wt", "śr", "cz", "pt", "so"];
const C = { tania: "#4f9bff", droga: "#ff7a45", bat: "#3ee07a", pv: "#facc15", exp: "#c4b5fd", dom: "#e8eef5", woda: "#38d6e0", grey: "#8fa6bd" };
const PAL = ["#ff7a45", "#38d6e0", "#facc15", "#4f9bff", "#3ee07a", "#c4b5fd", "#f472b6", "#fb923c", "#a3e635", "#22d3ee", "#e879f9", "#fda4af"];
const H = 3600000;

// ---- okresy ----
const sod = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
function range(okres, ref) {
  const y = ref.getFullYear(), m = ref.getMonth(), d = ref.getDate();
  if (okres === "dzien") return { a: new Date(y, m, d), b: new Date(y, m, d + 1), per: "hour" };
  if (okres === "tydz") { const off = (ref.getDay() + 6) % 7; return { a: new Date(y, m, d - off), b: new Date(y, m, d - off + 7), per: "day" }; }
  if (okres === "mies") return { a: new Date(y, m, 1), b: new Date(y, m + 1, 1), per: "day" };
  return { a: new Date(y, 0, 1), b: new Date(y + 1, 0, 1), per: "month" };
}
function shift(okres, ref, k) {
  const y = ref.getFullYear(), m = ref.getMonth(), d = ref.getDate();
  if (okres === "dzien") return new Date(y, m, d + k);
  if (okres === "tydz") return new Date(y, m, d + 7 * k);
  if (okres === "mies") return new Date(y, m + k, 1);
  return new Date(y + k, 0, 1);
}
function buckets(a, b, per) {
  const out = [];
  if (per === "hour") for (let t = +a; t < +b; t += H) out.push(new Date(t));
  else if (per === "day") for (let i = 0; ; i++) { const x = new Date(a.getFullYear(), a.getMonth(), a.getDate() + i); if (x >= b) break; out.push(x); }
  else for (let i = 0; ; i++) { const x = new Date(a.getFullYear(), a.getMonth() + i, 1); if (x >= b) break; out.push(x); }
  return out;
}
const bidx = (t, a, per) => { const x = new Date(t); return per === "hour" ? Math.floor((x - a) / H) : per === "day" ? Math.round((sod(x) - a) / 86400000) : (x.getFullYear() - a.getFullYear()) * 12 + x.getMonth() - a.getMonth(); };
function label(okres, r) {
  const a = r.a, e = new Date(r.b - 1), dm = x => `${x.getDate()}.${String(x.getMonth() + 1).padStart(2, "0")}`;
  if (okres === "dzien") return a.toLocaleDateString("pl-PL", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  if (okres === "tydz") return `${dm(a)} – ${dm(e)}.${e.getFullYear()}`;
  if (okres === "mies") return `${MIESL[a.getMonth()]} ${a.getFullYear()}`;
  return String(a.getFullYear());
}
const blab = (x, okres) => okres === "dzien" ? String(x.getHours()) : okres === "tydz" ? `${WD[x.getDay()]} ${x.getDate()}` : okres === "mies" ? String(x.getDate()) : MIES[x.getMonth()];
const blong = (x, okres) => okres === "dzien" ? `${x.getHours()}:00–${(x.getHours() + 1) % 24}:00` : okres === "rok" ? `${MIESL[x.getMonth()]} ${x.getFullYear()}` : x.toLocaleDateString("pl-PL", { weekday: "short", day: "numeric", month: "long" });

// ---- dane ----
export function parsePrefs(p) {
  const o = { imp: [], exp: [], pv: [], chg: [], dis: [], water: [], dev: [], wdev: [] }, add = (l, v) => { if (v && !l.includes(v)) l.push(v); };
  for (const s of p?.energy_sources || []) {
    if (s.type === "grid") {
      (s.flow_from || []).forEach(f => add(o.imp, f.stat_energy_from)); (s.flow_to || []).forEach(f => add(o.exp, f.stat_energy_to));
      add(o.imp, s.stat_energy_from); add(o.exp, s.stat_energy_to);                      // nowszy uklad HA: jedno przylacze = jeden wpis
    } else if (s.type === "solar") add(o.pv, s.stat_energy_from);
    else if (s.type === "battery") { add(o.dis, s.stat_energy_from); add(o.chg, s.stat_energy_to); }
    else if (s.type === "water") add(o.water, s.stat_energy_from);
  }
  const dv = l => (l || []).filter(d => d.stat_consumption).map(d => ({ id: d.stat_consumption, name: d.name || "", parent: d.included_in_stat || null, rate: d.stat_rate || null }));
  o.dev = dv(p?.device_consumption); o.wdev = dv(p?.device_consumption_water);
  return o;
}
const hasEl = P => P && (P.imp.length || P.pv.length || P.dis.length);
function stats(hass, ids, a, b, period) {
  const end = new Date(Math.min(+b, Date.now()));
  if (!ids.length || a >= end) return Promise.resolve({});
  return hass.callWS({ type: "recorder/statistics_during_period", start_time: a.toISOString(), end_time: end.toISOString(), statistic_ids: ids, period, types: ["change"], units: { energy: "kWh", volume: "L" } });
}
const rows = (res, id) => (res?.[id] || []).map(x => ({ t: typeof x.start === "number" ? x.start : Date.parse(x.start), v: Math.max(0, Number(x.change) || 0) })).filter(x => !isNaN(x.t));
function into(res, ids, a, per, n) { const out = new Array(n).fill(0); for (const id of ids) for (const x of rows(res, id)) { const i = bidx(x.t, a, per); if (i >= 0 && i < n) out[i] += x.v; } return out; }
const sum = a => a.reduce((p, q) => p + q, 0);
// koszt G12 z godzinowego poboru z sieci: [tania kWh, droga kWh] w kubelkach okresu
function zones(res, ids, a, per, n) { const ch = new Array(n).fill(0), dr = new Array(n).fill(0); for (const id of ids) for (const x of rows(res, id)) { const i = bidx(x.t, a, per); if (i >= 0 && i < n) (cheapAt(new Date(x.t)) ? ch : dr)[i] += x.v; } return [ch, dr]; }
const koszt = (ch, dr) => ch * G12_ZL.cheap + dr * G12_ZL.expensive;

export function compute(P, R, main, hourly, okres) {
  const B = buckets(R.a, R.b, R.per), n = B.length, g = ids => into(main, ids, R.a, R.per, n);
  const imp = g(P.imp), exp = g(P.exp), pv = g(P.pv), chg = g(P.chg), dis = g(P.dis);
  const [zc, zd] = zones(hourly, P.imp, R.a, R.per, n);
  const home = imp.map((v, i) => Math.max(0, v + pv[i] + dis[i] - exp[i] - chg[i]));
  // z czego zyl dom: najpierw PV (bez oddanego do sieci), potem bateria, reszta z sieci (podzial tania/droga jak pobor w tym kubelku)
  const sPv = [], sBat = [], sTa = [], sDr = [];
  home.forEach((h, i) => { let r = h; const a = Math.min(r, Math.max(0, pv[i] - exp[i])); r -= a; const b = Math.min(r, dis[i]); r -= b;
    const z = zc[i] + zd[i], ft = z > 0 ? zc[i] / z : (R.per === "hour" && cheapAt(B[i]) ? 1 : 0); sPv.push(a); sBat.push(b); sTa.push(r * ft); sDr.push(r * (1 - ft)); });
  const dev = P.dev.map((d, k) => { const arr = into(main, [d.id], R.a, R.per, n); return { ...d, arr, tot: sum(arr), c: PAL[k % PAL.length] }; }).sort((x, y) => y.tot - x.tot);
  const T = { imp: sum(imp), exp: sum(exp), pv: sum(pv), chg: sum(chg), dis: sum(dis), home: sum(home), tania: sum(zc), droga: sum(zd), sPv: sum(sPv), sBat: sum(sBat), sTa: sum(sTa), sDr: sum(sDr) };
  T.koszt = koszt(T.tania, T.droga);
  T.rest = Math.max(0, T.home - sum(dev.filter(d => !d.parent).map(d => d.tot)));
  const water = into(main, P.water, R.a, R.per, n), wdev = P.wdev.map(d => ({ ...d, tot: sum(into(main, [d.id], R.a, R.per, n)) })).sort((x, y) => y.tot - x.tot);
  T.water = sum(water); T.wrest = Math.max(0, T.water - sum(wdev.filter(d => !d.parent).map(d => d.tot)));
  return { B, n, okres, per: R.per, imp, exp, pv, chg, dis, home, sPv, sBat, sTa, sDr, dev, water, wdev, T };
}
function totals(P, res, hourly) { const s = ids => sum(ids.flatMap(id => rows(res, id).map(x => x.v))); let ch = 0, dr = 0;
  for (const id of P.imp) for (const x of rows(hourly, id)) cheapAt(new Date(x.t)) ? ch += x.v : dr += x.v;
  const imp = s(P.imp), exp = s(P.exp), pv = s(P.pv), chg = s(P.chg), dis = s(P.dis);
  return { imp, exp, pv, chg, dis, home: Math.max(0, imp + pv + dis - exp - chg), koszt: koszt(ch, dr), water: s(P.water) }; }

async function prefs(c) { if (!st.prefs || Date.now() - st.prefsAt > 600000) { st.prefs = parsePrefs(await c.hass.callWS({ type: "energy/get_prefs" })); st.prefsAt = Date.now(); } return st.prefs; }
function load(c) {
  const ref = st.ref || new Date(), R = range(st.okres, ref), key = st.okres + "|" + +R.a + "|" + (st.cmp ? 1 : 0);
  if (st.busy || (st.key === key && Date.now() - st.at < 300000)) return;
  st.busy = true;
  (async () => {
    const P = await prefs(c), h = c.hass, el = [...P.imp, ...P.exp, ...P.pv, ...P.chg, ...P.dis], all = [...el, ...P.water, ...P.dev.map(d => d.id), ...P.wdev.map(d => d.id)];
    const pr = range(st.okres, shift(st.okres, ref, -1)), coarse = st.okres === "rok" ? "month" : st.okres === "dzien" ? "hour" : "day";
    const [main, hourly, pmain, phour, w7] = await Promise.all([
      stats(h, all, R.a, R.b, R.per),
      R.per === "hour" ? null : stats(h, P.imp, R.a, R.b, "hour"),
      st.cmp ? stats(h, [...el, ...P.water], pr.a, pr.b, coarse) : null,
      st.cmp ? (coarse === "hour" ? null : stats(h, P.imp, pr.a, pr.b, "hour")) : null,
      st.okres === "dzien" && P.water.length ? stats(h, P.water, new Date(R.a.getFullYear(), R.a.getMonth(), R.a.getDate() - 6), R.b, "day") : null,
    ]);
    const d = compute(P, R, main, hourly || main, st.okres);
    d.P = P; d.R = R; d.prev = st.cmp ? totals(P, pmain, phour || pmain) : null;
    if (w7) { const a7 = new Date(R.a.getFullYear(), R.a.getMonth(), R.a.getDate() - 6); d.w7 = { B: buckets(a7, R.b, "day"), v: into(w7, P.water, a7, "day", 7) }; }
    st.d = d;
  })().catch(e => { st.d = { err: e?.message || String(e) }; console.error("[EMS] energia", e); })
    .finally(() => { st.busy = false; st.key = key; st.at = Date.now(); c.render(true); });
}
function loadHist(c) {
  if (st.histBusy || (st.hist && Date.now() - st.histAt < 900000)) return;
  st.histBusy = true;
  (async () => {
    const P = await prefs(c), now = new Date(), a = new Date(now.getFullYear(), now.getMonth() - 11, 1), b = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    const [m, hr] = await Promise.all([stats(c.hass, [...P.imp, ...P.exp, ...P.pv, ...P.chg, ...P.dis, ...P.water], a, b, "month"), stats(c.hass, P.imp, a, b, "hour")]);
    const d = compute({ ...P, dev: [], wdev: [] }, { a, b, per: "month" }, m, hr, "rok"), [zc, zd] = zones(hr, P.imp, a, "month", d.n);
    st.hist = d.B.map((x, i) => ({ m: x, home: d.home[i], imp: d.imp[i], pv: d.pv[i], exp: d.exp[i], water: d.water[i], koszt: koszt(zc[i], zd[i]) })).filter(r => r.imp + r.pv + r.water > 0).reverse();
  })().catch(e => { st.hist = { err: e?.message || String(e) }; }).finally(() => { st.histBusy = false; st.histAt = Date.now(); c.render(true); });
}

// ---- rysowanie ----
const nice = v => { if (!(v > 0)) return 1; const p = Math.pow(10, Math.floor(Math.log10(v))), f = v / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p; };
const dot = c => `<i class="eg-dot" style="background:${c};box-shadow:0 0 8px ${c}"></i>`;
const rgba = (hex, a) => `rgba(${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)},${a.toFixed(2)})`;
// wykres slupkowy skladany: ser = [{ name, c, v: [] }] od dolu; zone = [true tania | false droga] albo null
function stack(id, labs, longs, ser, { h = 150, unit = "kWh", dec = 2, zone = null } = {}) {
  const n = labs.length, tot = labs.map((_, i) => sum(ser.map(s => s.v[i] || 0))), mx = nice(Math.max(...tot, 0)), step = Math.ceil(n / (ui.mob ? 8 : 16)), sel = st.sel[id];
  const cols = labs.map((_, i) => `<button class="eg-col ${sel === i ? "on" : ""}" data-eg-pt="${id}:${i}" title="${esc(longs[i])}: ${fmt(tot[i], dec, unit)}" aria-label="${esc(longs[i])}: ${fmt(tot[i], dec, unit)}">${ser.map(s => s.v[i] > 0 ? `<i style="height:${(s.v[i] / mx * 100).toFixed(2)}%;background:${s.c}"></i>` : "").join("")}</button>`).join("");
  const info = sel != null && sel < n ? `<div class="eg-info"><b>${esc(longs[sel])}</b> · razem ${fmt(tot[sel], dec, unit)}${ser.length > 1 ? ser.filter(s => s.v[sel] > 0).map(s => ` · ${dot(s.c)}${esc(s.name)} ${fmt(s.v[sel], dec)}`).join("") : ""}</div>` : `<div class="eg-info eg-mut">${ui.mob ? "Dotknij słupka" : "Kliknij słupek"}, żeby zobaczyć szczegóły.</div>`;
  return `<div class="eg-plot"><div class="eg-ax" style="height:${h}px"><span>${fmt(mx, mx < 10 ? 1 : 0)}</span><span>${fmt(mx / 2, mx < 10 ? 1 : 0)}</span><span>0</span></div><div class="eg-pl">
    <div class="eg-cols" style="height:${h}px">${cols}</div>
    ${zone ? `<div class="eg-zone">${zone.map(z => `<i style="background:${z ? C.tania : "#3b4b5c"}"></i>`).join("")}</div>` : ""}
    <div class="eg-labs">${labs.map((l, i) => `<span>${i % step === 0 ? esc(l) : ""}</span>`).join("")}</div></div></div>${info}`;
}
const leg = items => `<div class="eg-leg">${items.map(([c, t]) => `<span><i style="background:${c}"></i>${t}</span>`).join("")}</div>`;
const row = (a, b, sub = "") => `<div class="eg-row"><span>${a}</span><span><b>${b}</b>${sub ? ` <span class="eg-mut">${sub}</span>` : ""}</span></div>`;
function delta(cur, prev, dec, unit) { if (!st.cmp || prev == null) return ""; if (!(prev > 0)) return `poprzednio ${fmt(prev, dec, unit)}`; const p = (cur - prev) / prev * 100; return `poprzednio ${fmt(prev, dec, unit)} (${p >= 0 ? "+" : "−"}${fmt(Math.abs(p), 0)}%)`; }
const tile = (c, lab, val, unit, sub) => `<div class="eg-tile"><div class="eg-tl">${dot(c)}${lab}</div><div class="eg-tv">${val} <span>${unit}</span></div><div class="eg-ts">${sub || "&nbsp;"}</div></div>`;

function bar(c) {
  const ref = st.ref || new Date(), R = range(st.okres, ref), next = range(st.okres, shift(st.okres, ref, 1)).a > new Date();
  return `<div class="eg-bar"><div class="eg-seg">${Object.entries(OKR).map(([k, v]) => `<button class="${k === st.okres ? "on" : ""}" data-eg-okr="${k}">${v}</button>`).join("")}</div>
    <div class="eg-nav"><button data-eg-nav="-1" aria-label="Wcześniej">‹</button><b>${esc(label(st.okres, R))}</b><button data-eg-nav="1" aria-label="Później" ${next ? "disabled" : ""}>›</button></div>
    <button class="eg-btn ${st.cmp ? "on" : ""}" data-eg-cmp>${st.cmp ? "✓ " : ""}Porównaj z ${PREV[st.okres]}</button>
    <button class="eg-btn" data-eg-reload>${st.busy ? "Ładuję…" : "↻ Odśwież"}</button>
    <div class="eg-chips">${[["prad", "Prąd"], ["urz", "Urządzenia"], ["woda", "Woda"], ["teraz", "Teraz"], ["hist", "Historia"]].map(([k, v]) => `<button data-eg-go="${k}">${v}</button>`).join("")}</div></div>`;
}
function tiles(d) {
  const T = d.T, p = d.prev || {}, P = d.P;
  return `<div class="eg-tiles">${[
    tile(C.dom, "Zużycie domu", fmt(T.home, 1), "kWh", delta(T.home, p.home, 1, "kWh")),
    tile(C.tania, "Z sieci", fmt(T.imp, 1), "kWh", `tania ${fmt(T.tania, 1)} · droga ${fmt(T.droga, 1)}`),
    P.pv.length ? tile(C.pv, "Z PV", fmt(T.pv, 1), "kWh", delta(T.pv, p.pv, 1, "kWh") || `${fmt(T.sPv, 1)} zużyte w domu`) : "",
    P.exp.length ? tile(C.exp, "Do sieci", fmt(T.exp, 1), "kWh", delta(T.exp, p.exp, 1, "kWh")) : "",
    P.chg.length || P.dis.length ? tile(C.bat, "Bateria", fmt(T.chg, 1), "kWh ład.", `oddała ${fmt(T.dis, 1)} kWh`) : "",
    tile(C.droga, "Koszt prądu", fmt(T.koszt, 2), "zł", delta(T.koszt, p.koszt, 2, "zł") || (T.imp > 0 ? `średnio ${fmt(T.koszt / T.imp, 2)} zł za kWh` : "")),
    P.water.length ? tile(C.woda, "Woda", fmt(T.water, 0), "l", delta(T.water, p.water, 0, "l")) : "",
  ].join("")}</div>`;
}
function prad(d) {
  const T = d.T, labs = d.B.map(x => blab(x, d.okres)), longs = d.B.map(x => blong(x, d.okres)), pc = v => T.home > 0 ? v / T.home * 100 : 0;
  const ser = [{ name: "sieć tania", c: C.tania, v: d.sTa }, { name: "sieć droga", c: C.droga, v: d.sDr }, { name: "bateria", c: C.bat, v: d.sBat }, { name: "PV", c: C.pv, v: d.sPv }];
  const parts = [[C.tania, "Sieć tania", T.sTa], [C.droga, "Sieć droga", T.sDr], [C.bat, "Bateria", T.sBat], [C.pv, "PV", T.sPv]].filter(x => x[2] > 0.005);
  return `<section class="box" id="eg-prad"><h2 class="eg-h">Prąd</h2><p class="eg-p">Skąd dom brał prąd i ile to kosztowało w G12 (${fmt(G12_ZL.cheap, 2)} / ${fmt(G12_ZL.expensive, 2)} zł za kWh).</p>
    <div class="eg-2"><div class="eg-w3"><div class="eg-sh">Zużycie domu wg źródła <span class="eg-mut">kWh na ${d.per === "hour" ? "godzinę" : d.per === "day" ? "dzień" : "miesiąc"}</span></div>
      ${stack("prad", labs, longs, ser, { zone: d.per === "hour" ? d.B.map(x => cheapAt(x)) : null })}
      ${leg([[C.tania, "Sieć, tania strefa"], [C.droga, "Sieć, droga strefa"], [C.bat, "Bateria"], [C.pv, "PV"]])}${d.per === "hour" ? `<div class="eg-mut eg-sm">Pasek pod wykresem: strefa G12 (niebieska tania, szara droga).</div>` : ""}</div>
    <div class="eg-w2"><div class="eg-sh">Z czego żył dom <span class="eg-mut">${fmt(T.home, 1, "kWh")}</span></div>
      <div class="eg-split">${parts.map(x => `<i style="width:${pc(x[2]).toFixed(1)}%;background:${x[0]}" title="${x[1]} ${fmt(x[2], 1, "kWh")}"></i>`).join("")}</div>
      <div class="eg-leg">${parts.map(x => `<span><i style="background:${x[0]}"></i>${x[1]} ${fmt(pc(x[2]), 0)}%</span>`).join("")}</div>
      <div class="eg-sh" style="margin-top:14px">Źródła i koszt</div>
      ${row("Sieć, tania strefa", fmt(T.tania, 1, "kWh"), `× ${fmt(G12_ZL.cheap, 2)} = ${fmt(T.tania * G12_ZL.cheap, 2, "zł")}`)}
      ${row("Sieć, droga strefa", fmt(T.droga, 1, "kWh"), `× ${fmt(G12_ZL.expensive, 2)} = ${fmt(T.droga * G12_ZL.expensive, 2, "zł")}`)}
      ${d.P.pv.length ? row("PV", fmt(T.pv, 1, "kWh")) : ""}${d.P.exp.length ? row("Do sieci", fmt(T.exp, 1, "kWh")) : ""}
      ${d.P.chg.length ? row("Bateria, ładowanie", fmt(T.chg, 1, "kWh")) : ""}${d.P.dis.length ? row("Bateria, oddała", fmt(T.dis, 1, "kWh")) : ""}
      <div class="eg-row eg-sum"><span>Razem za prąd z sieci</span><span>${fmt(T.koszt, 2, "zł")}</span></div></div></div></section>`;
}
function urz(d, c) {
  if (!d.P.dev.length) return `<section class="box" id="eg-urz"><h2 class="eg-h">Urządzenia</h2><p class="eg-p">Brak urządzeń. Dodaj liczniki energii w Home Assistant: Ustawienia → Dashboardy → Energia → Poszczególne urządzenia. Pojawią się tu same.</p></section>`;
  const nm = x => esc(x.name || c.hass.states[x.id]?.attributes?.friendly_name || x.id), list = [...d.dev.map(x => ({ ...x, lab: nm(x) })), { lab: "Reszta niezmierzona", tot: d.T.rest, c: C.grey, arr: null }];
  const mx = Math.max(...list.map(x => x.tot), 0.001), pc = v => d.T.home > 0 ? fmt(v / d.T.home * 100, 0) + "%" : "";
  const rank = list.map(x => `<div><div class="eg-row eg-nb"><span>${x.parent ? "↳ " : ""}${x.lab}</span><span><b>${fmt(x.tot, x.tot < 10 ? 2 : 1, "kWh")}</b> <span class="eg-mut">${pc(x.tot)}</span></span></div><div class="eg-rb"><i style="width:${Math.max(1, x.tot / mx * 100).toFixed(1)}%;background:${x.c}"></i></div></div>`).join("");
  const strips = list.filter(x => x.arr).map(x => { const m = Math.max(...x.arr, 0); return `<div><div class="eg-sm">${x.lab}</div><div class="eg-strip">${x.arr.map((v, i) => `<i style="background:${m > 0 && v > 0 ? rgba(x.c, 0.15 + 0.85 * v / m) : "#12283b"}" title="${esc(blong(d.B[i], d.okres))}: ${fmt(v, 2, "kWh")}"></i>`).join("")}</div></div>`; }).join("");
  const ends = d.n ? [blab(d.B[0], d.okres), blab(d.B[Math.floor(d.n / 2)], d.okres), blab(d.B[d.n - 1], d.okres)] : [];
  return `<section class="box" id="eg-urz"><h2 class="eg-h">Urządzenia</h2><p class="eg-p">Wszystkie liczniki prądu od największego. Reszta niezmierzona = dom minus suma liczników.</p>
    <div class="eg-2"><div class="eg-w1 eg-gap"><div class="eg-sh">Ranking zużycia</div>${rank}</div>
    <div class="eg-w1 eg-gap"><div class="eg-sh">Kiedy pracowały <span class="eg-mut">im jaśniej, tym więcej</span></div>${strips}<div class="eg-ends">${ends.map(e => `<span>${esc(e)}</span>`).join("")}</div></div></div></section>`;
}
function woda(d, c) {
  if (!d.P.water.length) return `<section class="box eg-w1" id="eg-woda"><h2 class="eg-h">Woda</h2><p class="eg-p">Brak licznika wody. Dodaj go w Home Assistant: Ustawienia → Dashboardy → Energia → Woda.</p></section>`;
  const T = d.T, days = Math.max(1, d.per === "hour" ? 1 : d.B.filter(x => x <= new Date()).length), w = d.w7;
  const B = w ? w.B : d.B, v = w ? w.v : d.water, ok = w ? "tydz" : d.okres;
  const nm = x => esc(x.name || c.hass.states[x.id]?.attributes?.friendly_name || x.id);
  return `<section class="box eg-w1" id="eg-woda"><h2 class="eg-h">Woda</h2><p class="eg-p">Licznik główny i urządzenia z własnym pomiarem wody.</p>
    <div class="eg-big"><div><b>${fmt(T.water, 0)}</b> l w tym okresie</div>${w ? `<div><b>${fmt(sum(w.v) / 7, 0)}</b> l średnio z 7 dni</div>` : `<div><b>${fmt(T.water / days, 0)}</b> l średnio na dzień</div>`}${T.water >= 1000 ? `<div><b>${fmt(T.water / 1000, 2)}</b> m³</div>` : ""}</div>
    <div class="eg-sh">${w ? "Ostatnie 7 dni" : "Zużycie w okresie"} <span class="eg-mut">litry</span></div>
    ${stack("woda", B.map(x => blab(x, ok)), B.map(x => blong(x, ok)), [{ name: "woda", c: C.woda, v }], { h: 120, unit: "l", dec: 0 })}
    ${d.wdev.length ? `<div class="eg-sh" style="margin-top:12px">Na co poszła</div>${d.wdev.map(x => row(nm(x), fmt(x.tot, 0, "l"))).join("")}${row("Reszta niezmierzona", fmt(T.wrest, 0, "l"))}` : ""}</section>`;
}
function teraz(c, P) {
  const v = k => num(c.hass, c.e(k), null), kw = w => w == null ? "–" : fmt(Math.abs(w) / 1000, 2, "kW");
  const dom = v("obciazenie_moc_suma"), grid = v("siec_moc_suma"), pv = v("pv_moc_suma"), bp = v("bateria_moc"), soc = v("bateria_soc");
  const t = (col, lab, val, sub) => `<div class="eg-now"><div class="eg-tl">${dot(col)}${lab}</div><div class="eg-nv">${val}</div><div class="eg-ts">${sub}</div></div>`;
  const live = (P?.dev || []).filter(x => x.rate && c.hass.states[x.rate]).map(x => { const s = c.hass.states[x.rate], n = parseFloat(s.state), u = s.attributes?.unit_of_measurement; return { lab: esc(x.name || c.hass.states[x.id]?.attributes?.friendly_name || x.id), w: isNaN(n) ? 0 : u === "kW" ? n * 1000 : n }; }).sort((a, b) => b.w - a.w);
  const known = sum(live.map(x => x.w));
  return `<section class="box eg-w1" id="eg-teraz"><h2 class="eg-h">Teraz</h2><p class="eg-p">Moce na żywo z falownika. Ta część nie zależy od wybranego okresu.</p>
    <div class="eg-nows">${t(C.dom, "Dom", kw(dom), "pobór domu")}${t(C.tania, "Sieć", kw(grid), grid == null ? "" : grid >= 0 ? `pobór, strefa ${cheapAt(new Date()) ? "tania" : "droga"}` : "oddaje do sieci")}${t(C.pv, "PV", kw(pv), "produkcja")}${t(C.bat, "Bateria", kw(bp), bp == null ? "" : `${Math.abs(bp) < 30 ? "stoi" : bp > 0 ? "rozładowuje" : "ładuje"}${soc != null ? `, ${fmt(soc, 0)}%` : ""}`)}</div>
    <div class="eg-sh" style="margin-top:14px">Kto teraz ciągnie najwięcej</div>
    ${live.length ? live.slice(0, 8).map(x => row(x.lab, fmt(x.w, 0, "W"))).join("") + (dom != null ? row("Reszta niezmierzona", fmt(Math.max(0, dom - known), 0, "W")) : "") : `<p class="eg-p">Żadne urządzenie nie ma przypisanego czujnika mocy. Dodaj go przy urządzeniu w konfiguracji Energii w Home Assistant.</p>`}</section>`;
}
function hist(c) {
  loadHist(c);
  const h = st.hist, body = !h ? `<p class="eg-p">Ładuję historię…</p>` : h.err ? `<div class="box err">Błąd historii: ${esc(h.err)}</div>` : !h.length ? `<p class="eg-p">Brak danych w statystykach.</p>` :
    `<div class="eg-scroll"><div class="eg-tbl"><div class="eg-tr eg-th"><span>Miesiąc</span><span>Dom kWh</span><span>Z sieci kWh</span><span>PV kWh</span><span>Do sieci kWh</span><span>Woda m³</span><span>Koszt prądu</span></div>
      ${h.map(r => `<button class="eg-tr" data-eg-mies="${+r.m}"><span>${MIESL[r.m.getMonth()]} ${r.m.getFullYear()}</span><span>${fmt(r.home, 0)}</span><span>${fmt(r.imp, 0)}</span><span>${fmt(r.pv, 0)}</span><span>${fmt(r.exp, 0)}</span><span>${r.water > 0 ? fmt(r.water / 1000, 1) : "–"}</span><span><b>${fmt(r.koszt, 0, "zł")}</b></span></button>`).join("")}</div></div>`;
  return `<section class="box" id="eg-hist"><h2 class="eg-h">Historia</h2><p class="eg-p">Ostatnie 12 miesięcy. Kliknięcie w wiersz przełącza okres u góry na ten miesiąc.</p>${body}</section>`;
}

export function render(c) {
  load(c);
  const d = st.d;
  let body;
  if (!d) body = `<div class="box" style="text-align:center;padding:40px">Ładuję dane energii…</div>`;
  else if (d.err) body = `<div class="box err">Nie udało się pobrać danych energii: ${esc(d.err)}</div>`;
  else if (!hasEl(d.P)) body = `<div class="box"><h2 class="eg-h">Brak źródeł energii</h2><p class="eg-p">Ta zakładka bierze liczniki z konfiguracji Energii w Home Assistant. Wejdź w Ustawienia → Dashboardy → Energia i dodaj: pobór z sieci, oddawanie do sieci, PV, baterię, wodę i poszczególne urządzenia. Po zapisaniu kliknij ↻ Odśwież.</p></div>${teraz(c, d.P)}`;
  else body = `${tiles(d)}${prad(d)}${urz(d, c)}<div class="eg-2">${woda(d, c)}${teraz(c, d.P)}</div>${hist(c)}`;
  return `<style>${CSS}</style>${bar(c)}${body}`;
}
export function bind(c, r) {
  const re = () => { st.at = 0; st.sel = {}; c.render(true); };
  r.querySelectorAll("[data-eg-okr]").forEach(b => b.onclick = () => { st.okres = b.dataset.egOkr; re(); });
  r.querySelectorAll("[data-eg-nav]").forEach(b => b.onclick = () => { st.ref = shift(st.okres, st.ref || new Date(), +b.dataset.egNav); re(); });
  r.querySelector("[data-eg-cmp]")?.addEventListener("click", () => { st.cmp = !st.cmp; re(); });
  r.querySelector("[data-eg-reload]")?.addEventListener("click", () => { st.prefsAt = 0; st.histAt = 0; st.key = ""; re(); });
  r.querySelectorAll("[data-eg-go]").forEach(b => b.onclick = () => r.getElementById("eg-" + b.dataset.egGo)?.scrollIntoView({ behavior: "smooth", block: "start" }));
  r.querySelectorAll("[data-eg-pt]").forEach(b => b.onclick = () => { const [id, i] = b.dataset.egPt.split(":"); st.sel[id] = st.sel[id] === +i ? null : +i; c.render(true); });
  r.querySelectorAll("[data-eg-mies]").forEach(b => b.onclick = () => { st.okres = "mies"; st.ref = new Date(+b.dataset.egMies); re(); r.querySelector(".eg-bar")?.scrollIntoView({ block: "start" }); });
}

const CSS = `
.eg-h{margin:0 0 2px;font-size:18px;color:#f1f5f9}.eg-p{margin:0 0 12px;font-size:13px;color:#8fa6bd}.eg-mut{color:#8fa6bd;font-weight:400;font-size:13px}.eg-sm{font-size:13px;color:#cbd5e1}.eg-sh{font-weight:700;margin-bottom:6px;color:#f1f5f9}
.eg-bar{display:flex;flex-wrap:wrap;align-items:center;gap:10px 14px;background:#0c1f2e;border:1px solid #1f3d5c;border-radius:16px;padding:12px 16px;margin-bottom:14px}
.eg-bar button{all:unset;box-sizing:border-box;cursor:pointer;font-size:14px;color:#e8eef5}.eg-bar button:focus-visible,.eg-col:focus-visible,.eg-tr:focus-visible{outline:2px solid #9fd0ff;outline-offset:1px}.eg-bar button[disabled]{opacity:.35;cursor:default}
.eg-seg{display:flex;gap:4px;background:#081826;border:1px solid #1d3a54;border-radius:11px;padding:3px}.eg-seg button{padding:9px 14px;border-radius:8px;color:#cbd5e1}.eg-seg button.on{background:#1b4b7d;color:#fff;font-weight:700}
.eg-nav{display:flex;align-items:center;gap:6px}.eg-nav b{font-size:16px;padding:0 6px;color:#fff}.eg-nav button{width:44px;height:44px;display:grid;place-items:center;border-radius:10px;border:1px solid #1d3a54;background:#0c1f30;font-size:20px}
.eg-btn{padding:11px 14px;border-radius:10px;border:1px solid #1d3a54;background:#0c1f30}.eg-btn.on{border-color:#3a8dff;background:#13314c}
.eg-chips{display:flex;flex-wrap:wrap;gap:6px;margin-left:auto}.eg-chips button{padding:8px 12px;border-radius:20px;background:#0e2234;color:#9fd0ff;font-size:13px}
.eg-dot{display:inline-block;flex:none;width:10px;height:10px;border-radius:50%;margin-right:7px}
.eg-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(165px,1fr));gap:10px;margin-bottom:14px}
.eg-tile,.eg-now{background:linear-gradient(150deg,#0f2236,#0b1a2b);border:1px solid #1f3d5c;border-radius:14px;padding:12px 14px;min-width:0}
.eg-tl{display:flex;align-items:center;font-size:13px;font-weight:500;color:#cbd5e1}.eg-tv{font-size:26px;font-weight:700;color:#fff;margin-top:2px}.eg-tv span{font-size:14px;font-weight:400;color:#8fa6bd}.eg-ts{font-size:12.5px;color:#8fa6bd}
.eg-nows{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px}.eg-now{border-radius:12px;padding:10px 12px}.eg-nv{font-size:22px;font-weight:700;color:#fff}
.eg-2{display:flex;flex-wrap:wrap;gap:14px 18px}.eg-2>.box{margin-bottom:0}.eg-2+.box,.eg-2+section{margin-top:14px}.eg-w1{flex:1 1 380px;min-width:0;box-sizing:border-box}.eg-w2{flex:2 1 320px;min-width:0}.eg-w3{flex:3 1 520px;min-width:0}.eg-gap{display:flex;flex-direction:column;gap:9px}
.eg-plot{display:flex;gap:6px}.eg-ax{display:flex;flex-direction:column;justify-content:space-between;font-size:11px;color:#8fa6bd;text-align:right;min-width:22px}.eg-pl{flex:1 1 0;min-width:0}
.eg-cols{display:flex;gap:3px;align-items:stretch;border-bottom:1px solid #1f3d5c;background:linear-gradient(#1f3d5c,#1f3d5c) 0 50%/100% 1px no-repeat,linear-gradient(#1f3d5c,#1f3d5c) 0 0/100% 1px no-repeat}
.eg-col{all:unset;box-sizing:border-box;cursor:pointer;flex:1 1 0;min-width:0;display:flex;flex-direction:column-reverse;border-radius:3px 3px 0 0}.eg-col i{display:block;flex:none}.eg-col i:last-child{border-radius:3px 3px 0 0}.eg-col:hover{background:#ffffff0d}.eg-col.on{background:#ffffff1c;box-shadow:0 0 0 1px #9fd0ff}
.eg-zone,.eg-labs,.eg-strip{display:flex;gap:3px}.eg-zone{margin-top:4px}.eg-zone i{flex:1 1 0;height:5px;border-radius:2px}.eg-labs{margin-top:3px;font-size:11px;color:#8fa6bd}.eg-labs span{flex:1 1 0;min-width:0;white-space:nowrap;overflow:visible}
.eg-info{font-size:13px;color:#e2e8f0;margin-top:8px;min-height:18px}.eg-info .eg-dot{margin:0 5px 0 2px;width:8px;height:8px}
.eg-leg{display:flex;flex-wrap:wrap;gap:6px 16px;font-size:13px;color:#e2e8f0;margin-top:8px}.eg-leg i{display:inline-block;width:12px;height:12px;border-radius:3px;margin-right:6px;vertical-align:-1px}
.eg-split{display:flex;height:22px;border-radius:7px;overflow:hidden;gap:2px}.eg-split i{display:block}
.eg-row{display:flex;justify-content:space-between;gap:10px;padding:6px 8px;border-radius:6px;font-size:14px;color:#e2e8f0}.eg-row:nth-of-type(even){background:#ffffff08}.eg-row span:last-child{white-space:nowrap;text-align:right}.eg-row.eg-nb{padding:0;background:none}.eg-sum{border-top:1px solid #1f3d5c;border-radius:0;margin-top:4px;padding-top:8px;font-weight:700;background:none!important}
.eg-rb{height:12px;border-radius:6px;background:#1e3347;margin-top:3px;overflow:hidden}.eg-rb i{display:block;height:100%;border-radius:6px}
.eg-strip{gap:2px;margin-top:3px}.eg-strip i{flex:1 1 0;height:12px;border-radius:2px}.eg-ends{display:flex;justify-content:space-between;font-size:11px;color:#8fa6bd}
.eg-big{display:flex;flex-wrap:wrap;gap:8px 22px;margin-bottom:12px;font-size:14px;color:#8fa6bd}.eg-big b{font-size:24px;color:#fff}
.eg-scroll{overflow-x:auto}.eg-tbl{min-width:620px}.eg-tr{all:unset;box-sizing:border-box;display:grid;grid-template-columns:1.3fr repeat(6,minmax(0,1fr));gap:8px;padding:8px;font-size:14px;border-radius:6px;width:100%;color:#e2e8f0}.eg-tr span{text-align:right}.eg-tr span:first-child{text-align:left;font-weight:500}
button.eg-tr{cursor:pointer}button.eg-tr:nth-of-type(even){background:#ffffff08}button.eg-tr:hover{background:#13314c}.eg-th{font-size:12.5px;color:#8fa6bd;border-bottom:1px solid #17304a;border-radius:0}
@media(max-width:700px){.eg-bar{padding:10px;gap:8px}.eg-seg{width:100%}.eg-seg button{flex:1;text-align:center;padding:11px 4px}.eg-nav{width:100%;justify-content:space-between}.eg-btn{flex:1;text-align:center}.eg-chips{margin-left:0;width:100%}.eg-chips button{flex:1;text-align:center;padding:11px 6px}.eg-cols,.eg-zone,.eg-labs{gap:1px}.eg-tv{font-size:22px}}
`;
