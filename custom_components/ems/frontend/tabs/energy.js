// Zakladka Energia: prad wg zrodla + koszt G12, urzadzenia (karty z wykresikami + podsumowanie roczne), woda, moce na zywo, historia.
// Zrodla i lista licznikow: konfiguracja Energii w HA (WS energy/get_prefs). Liczby: statystyki dlugoterminowe HA
// (WS recorder/statistics_during_period). Stare encje (Ustawienia -> Historia do nauki, GET /api/ems/zrodla) uzupelniaja
// okres sprzed nowego licznika. Nic nie zapisuje – tylko odczyt.
import { fmt, esc, num, cheapAt, G12_ZL, ui } from "../core.js";
import { icR } from "../icons.js";
import { popraw, staly } from "../licznik.js";
export const title = "Energia";

const st = { okres: "dzien", ref: null, cmp: true, prefs: null, prefsAt: 0, d: null, key: "", busy: false, at: 0, hist: null, histAt: 0, histBusy: false, year: null, yearAt: 0, yearBusy: false, sel: {}, off: {} };
const OKR = { dzien: "Dzień", tydz: "Tydzień", mies: "Miesiąc", rok: "Rok" };
const PREV = { dzien: "poprzednim dniem", tydz: "poprzednimi 7 dniami", mies: "poprzednim miesiącem", rok: "poprzednim rokiem" };
const PREVM = "tymi samymi dniami poprzedniego miesiąca";   // v0.6.74: biezacy (niepelny) miesiac
const MIES = ["sty", "lut", "mar", "kwi", "maj", "cze", "lip", "sie", "wrz", "paź", "lis", "gru"];
const MIESL = ["Styczeń", "Luty", "Marzec", "Kwiecień", "Maj", "Czerwiec", "Lipiec", "Sierpień", "Wrzesień", "Październik", "Listopad", "Grudzień"];
const WD = ["nd", "pn", "wt", "śr", "cz", "pt", "so"];
const LC = { grid: "#ff4d5e", dom: "#1e9bff", pv: "#facc15", soc: "#a78bfa" };   // linie jak w Profilu mocy (Przeglad)
const C = { tania: "#4f9bff", droga: "#ff7a45", bat: "#3ee07a", pv: "#facc15", exp: "#c4b5fd", dom: "#e8eef5", woda: "#38d6e0", grey: "#8fa6bd" };
const PAL = ["#ff7a45", "#38d6e0", "#facc15", "#4f9bff", "#3ee07a", "#c4b5fd", "#f472b6", "#fb923c", "#a3e635", "#22d3ee", "#e879f9", "#fda4af"];
const H = 3600000, M5 = 300000, CATS = ["imp", "exp", "pv", "chg", "dis"];

// ---- okresy: Dzien / Tydzien / Rok liczone wstecz od dnia odniesienia (domyslnie dzis), Miesiac = miesiac kalendarzowy (v0.6.74) ----
const sod = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const refDay = () => { const t = sod(new Date()), r = st.ref ? sod(st.ref) : t; return r > t ? t : r; };
export function range(okres, ref) {
  const y = ref.getFullYear(), m = ref.getMonth(), d = ref.getDate();
  if (okres === "dzien") return { a: new Date(y, m, d), b: new Date(y, m, d + 1), per: "hour" };
  if (okres === "tydz") return { a: new Date(y, m, d - 6), b: new Date(y, m, d + 1), per: "day" };
  if (okres === "mies") return { a: new Date(y, m, 1), b: new Date(y, m + 1, 1), per: "day" };
  return { a: new Date(y, m - 11, 1), b: new Date(y, m + 1, 1), per: "month" };
}
const live = R => +R.b > Date.now();          // okres obejmuje dzis (niepelny)
// okres porownania: biezacy miesiac -> te same dni (ten sam czas od 1.) poprzedniego miesiaca; reszta -> caly poprzedni okres
export function prevRange(okres, ref, R, now = Date.now()) {
  if (okres === "mies") {
    const a = new Date(R.a.getFullYear(), R.a.getMonth() - 1, 1), b = new Date(R.a.getFullYear(), R.a.getMonth(), 1);
    return +R.b > now ? { a, b: new Date(Math.min(+b, +a + (now - R.a))), per: "day", part: true } : { a, b, per: "day" };
  }
  return range(okres, shift(okres, ref, -1));
}
function shift(okres, ref, k) {
  const y = ref.getFullYear(), m = ref.getMonth(), d = ref.getDate();
  if (okres === "dzien") return new Date(y, m, d + k);
  if (okres === "tydz") return new Date(y, m, d + 7 * k);
  if (okres === "mies") return new Date(y, m + k, 1);
  return new Date(y + k, m, Math.min(d, 28));
}
function buckets(a, b, per) {
  const out = [];
  if (per === "hour") for (let t = +a; t < +b; t += H) out.push(new Date(t));
  else if (per === "5minute") for (let t = +a; t < +b; t += M5) out.push(new Date(t));
  else if (per === "day") for (let i = 0; ; i++) { const x = new Date(a.getFullYear(), a.getMonth(), a.getDate() + i); if (x >= b) break; out.push(x); }
  else for (let i = 0; ; i++) { const x = new Date(a.getFullYear(), a.getMonth() + i, 1); if (x >= b) break; out.push(x); }
  return out;
}
const bidx = (t, a, per) => { const x = new Date(t); return per === "hour" ? Math.floor((x - a) / H) : per === "5minute" ? Math.floor((x - a) / M5) : per === "day" ? Math.round((sod(x) - a) / 86400000) : (x.getFullYear() - a.getFullYear()) * 12 + x.getMonth() - a.getMonth(); };
const dm = x => `${x.getDate()}.${String(x.getMonth() + 1).padStart(2, "0")}`;
function label(okres, r) {
  const a = r.a, e = new Date(r.b - 1);
  if (okres === "dzien") return a.toLocaleDateString("pl-PL", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  if (okres === "rok") return `${MIES[a.getMonth()]} ${a.getFullYear()} – ${MIES[e.getMonth()]} ${e.getFullYear()}`;
  if (okres === "mies") return `${MIESL[a.getMonth()]} ${a.getFullYear()}${live(r) ? ` (do ${dm(sod(new Date()))})` : ""}`;
  return `${dm(a)} – ${dm(e)}.${e.getFullYear()}`;
}
const hm = x => `${x.getHours()}:${String(x.getMinutes()).padStart(2, "0")}`;
const blab = (x, okres) => okres === "dzien" ? String(x.getHours()) : okres === "tydz" ? `${WD[x.getDay()]} ${x.getDate()}` : okres === "mies" ? dm(x) : MIES[x.getMonth()];
const blong = (x, okres) => okres === "dzien" ? `${x.getHours()}:00–${(x.getHours() + 1) % 24}:00` : okres === "rok" ? `${MIESL[x.getMonth()]} ${x.getFullYear()}` : x.toLocaleDateString("pl-PL", { weekday: "short", day: "numeric", month: "long" });

// ---- dane ----
export function parsePrefs(p, old = {}) {
  const o = { imp: [], exp: [], pv: [], chg: [], dis: [], water: [], dev: [], wdev: [], old: {} }, add = (l, v) => { if (v && !l.includes(v)) l.push(v); };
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
  // stare encje z Ustawien EMS: tylko gdy licznik tej kategorii jest w Energii HA i nie jest to ta sama encja
  const map = { imp: old.imp, exp: old.exp, pv: old.pv, chg: old.bat_in, dis: old.bat_out };
  for (const k of CATS) if (map[k] && o[k].length && !o[k].includes(map[k])) o.old[k] = map[k];
  return o;
}
const hasEl = P => P && (P.imp.length || P.pv.length || P.dis.length);
const elIds = P => [...CATS.flatMap(k => P[k]), ...Object.values(P.old)];
function stats(hass, ids, a, b, period, type = "change") {
  const end = new Date(Math.min(+b, Date.now()));
  if (!ids.length || a >= end) return Promise.resolve({});
  return hass.callWS({ type: "recorder/statistics_during_period", start_time: a.toISOString(), end_time: end.toISOString(), statistic_ids: ids, period, types: type === "change" ? ["change", "state"] : [type], units: { energy: "kWh", volume: "L", power: "kW" } })
    .then(res => { if (type === "change" && res) for (const id of st.prefs ? elIds(st.prefs) : []) if (res[id]) res[id] = popraw(res[id], period, staly(id)); return res; });   // v0.6.80: bez falszywych skokow licznika
}
const rows = (res, id) => (res?.[id] || []).map(x => ({ t: typeof x.start === "number" ? x.start : Date.parse(x.start), v: Math.max(0, Number(x.change) || 0) })).filter(x => !isNaN(x.t));
// wiersze kategorii (imp/exp/pv/chg/dis): nowe liczniki + stary tylko sprzed pierwszego nowego wiersza
function catRows(res, P, k) {
  const nw = P[k].flatMap(id => rows(res, id)), oid = P.old?.[k];
  if (!oid) return nw;
  const first = nw.length ? Math.min(...nw.map(x => x.t)) : Infinity;
  return [...rows(res, oid).filter(x => x.t < first), ...nw];
}
function fill(list, a, per, n) { const out = new Array(n).fill(0); for (const x of list) { const i = bidx(x.t, a, per); if (i >= 0 && i < n) out[i] += x.v; } return out; }
const into = (res, ids, a, per, n) => fill(ids.flatMap(id => rows(res, id)), a, per, n);
const sum = a => a.reduce((p, q) => p + q, 0);
// srednie (moc, SOC): tablica z null tam, gdzie brak odczytu
function means(res, id, a, per, n) { const out = new Array(n).fill(null); for (const x of res?.[id] || []) { const t = typeof x.start === "number" ? x.start : Date.parse(x.start), i = bidx(t, a, per), v = Number(x.mean); if (i >= 0 && i < n && x.mean != null && !isNaN(v)) out[i] = v; } return out; }
const cut = (arr, B) => { const now = Date.now(); return arr.map((v, i) => B[i] > now ? null : v); };
// koszt G12 z godzinowego poboru z sieci: [tania kWh, droga kWh] w kubelkach okresu
function zones(list, a, per, n) { const ch = new Array(n).fill(0), dr = new Array(n).fill(0); for (const x of list) { const i = bidx(x.t, a, per); if (i >= 0 && i < n) (cheapAt(new Date(x.t)) ? ch : dr)[i] += x.v; } return [ch, dr]; }
const koszt = (ch, dr) => ch * G12_ZL.cheap + dr * G12_ZL.expensive;

export function compute(P, R, main, hourly, okres) {
  const B = buckets(R.a, R.b, R.per), n = B.length, g = k => fill(catRows(main, P, k), R.a, R.per, n);
  const imp = g("imp"), exp = g("exp"), pv = g("pv"), chg = g("chg"), dis = g("dis");
  const [zc, zd] = zones(catRows(hourly, P, "imp"), R.a, R.per, n);
  const home = imp.map((v, i) => Math.max(0, v + pv[i] + dis[i] - exp[i] - chg[i]));
  // z czego zyl dom: najpierw PV (bez oddanego do sieci), potem bateria, reszta z sieci (podzial tania/droga jak pobor w tym kubelku)
  const sPv = [], sBat = [], sTa = [], sDr = [];
  home.forEach((h, i) => { let r = h; const a = Math.min(r, Math.max(0, pv[i] - exp[i])); r -= a; const b = Math.min(r, dis[i]); r -= b;
    const z = zc[i] + zd[i], ft = z > 0 ? zc[i] / z : (R.per === "hour" && cheapAt(B[i]) ? 1 : 0); sPv.push(a); sBat.push(b); sTa.push(r * ft); sDr.push(r * (1 - ft)); });
  const dev = P.dev.map((d, k) => { const arr = into(main, [d.id], R.a, R.per, n); return { ...d, arr, tot: sum(arr), c: PAL[k % PAL.length] }; }).sort((x, y) => y.tot - x.tot);
  const T = { imp: sum(imp), exp: sum(exp), pv: sum(pv), chg: sum(chg), dis: sum(dis), home: sum(home), tania: sum(zc), droga: sum(zd), sPv: sum(sPv), sBat: sum(sBat), sTa: sum(sTa), sDr: sum(sDr) };
  T.koszt = koszt(T.tania, T.droga);
  const top = dev.filter(d => !d.parent), restArr = home.map((h, i) => Math.max(0, h - sum(top.map(d => d.arr[i]))));
  T.rest = sum(restArr);                                   // v0.6.73: suma kubelkow (jak wykresik), nie roznica sum z calego okresu
  const water = into(main, P.water, R.a, R.per, n), wdev = P.wdev.map(d => ({ ...d, tot: sum(into(main, [d.id], R.a, R.per, n)) })).sort((x, y) => y.tot - x.tot);
  T.water = sum(water); T.wrest = Math.max(0, T.water - sum(wdev.filter(d => !d.parent).map(d => d.tot)));
  return { B, n, okres, per: R.per, imp, exp, pv, chg, dis, home, sPv, sBat, sTa, sDr, dev, restArr, water, wdev, T };
}
function totals(P, res, hourly) { const s = k => sum(catRows(res, P, k).map(x => x.v)); let ch = 0, dr = 0;
  for (const x of catRows(hourly, P, "imp")) cheapAt(new Date(x.t)) ? ch += x.v : dr += x.v;
  const imp = s("imp"), exp = s("exp"), pv = s("pv"), chg = s("chg"), dis = s("dis");
  return { imp, exp, pv, chg, dis, home: Math.max(0, imp + pv + dis - exp - chg), koszt: koszt(ch, dr), water: sum(P.water.flatMap(id => rows(res, id)).map(x => x.v)) }; }

// podsumowanie roczne urzadzenia z godzinowych kWh: zuzycie, wartosc wg G12, uruchomienia albo godziny pracy
export function yearOf(list, a) {
  const r = [...list].sort((x, y) => x.t - y.t); if (!r.length) return null;
  const nz = r.map(x => x.v).filter(v => v > 0).sort((x, y) => x - y), p95 = nz.length ? nz[Math.floor(0.95 * (nz.length - 1))] : 0, thr = Math.max(0.01, 0.15 * p95);
  let kwh = 0, cost = 0, hours = 0, runs = 0, act = 0, prevT = -Infinity, prevOn = false;
  for (const x of r) { kwh += x.v; cost += x.v * (cheapAt(new Date(x.t)) ? G12_ZL.cheap : G12_ZL.expensive); const on = x.v > thr;
    if (on) { hours++; act += x.v; if (!prevOn || x.t - prevT > H * 1.5) runs++; } prevOn = on; prevT = x.t; }
  return { kwh, cost, hours, runs, perRun: runs ? act / runs : 0, cont: hours / r.length > 0.5, since: r[0].t > +a + 35 * 86400000 ? new Date(r[0].t) : null };
}

async function prefs(c) {
  if (!st.prefs || Date.now() - st.prefsAt > 600000) {
    const [p, z] = await Promise.all([c.hass.callWS({ type: "energy/get_prefs" }), c.hass.callApi("GET", "ems/zrodla").catch(() => null)]);
    st.prefs = parsePrefs(p, z?.encje || {}); st.prefsAt = Date.now();
  }
  return st.prefs;
}
function load(c) {
  const ref = refDay(), R = range(st.okres, ref), key = st.okres + "|" + +R.a + "|" + (st.cmp ? 1 : 0);
  if (st.busy || (st.key === key && Date.now() - st.at < 300000)) return;
  st.busy = true;
  (async () => {
    const P = await prefs(c), h = c.hass, el = elIds(P), devIds = P.dev.map(d => d.id), all = [...el, ...P.water, ...devIds, ...P.wdev.map(d => d.id)];
    const pr = prevRange(st.okres, ref, R), coarse = st.okres === "dzien" || pr.part ? "hour" : "day", q = R.per === "month" ? "day" : R.per;   // rok: pytamy dziennie (sklejanie starego licznika co do dnia), kubelki miesieczne
    const recent = st.okres === "dzien" && Date.now() - R.a < 9 * 86400000, fineOk = recent && devIds.length;       // HA trzyma 5-minutowe ok. 10 dni
    const per2 = st.okres === "dzien" ? (recent ? "5minute" : "hour") : st.okres === "rok" ? "day" : "hour";     // rozdzielczosc wykresu liniowego Prad
    const pid = { grid: c.e("siec_moc_suma"), dom: c.e("obciazenie_moc_suma"), pv: c.e("pv_moc_suma"), soc: c.e("bateria_soc") };
    const [main, hourly, pmain, phour, w7, fine, pw] = await Promise.all([
      stats(h, all, R.a, R.b, q),
      R.per === "hour" ? null : stats(h, [...P.imp, ...(P.old.imp ? [P.old.imp] : [])], R.a, R.b, "hour"),
      st.cmp ? stats(h, [...el, ...P.water], pr.a, pr.b, coarse) : null,
      st.cmp ? (coarse === "hour" ? null : stats(h, [...P.imp, ...(P.old.imp ? [P.old.imp] : [])], pr.a, pr.b, "hour")) : null,
      st.okres === "dzien" && P.water.length ? stats(h, P.water, new Date(R.a.getFullYear(), R.a.getMonth(), R.a.getDate() - 6), R.b, "day") : null,
      fineOk ? stats(h, devIds, R.a, R.b, "5minute").catch(() => null) : null,
      stats(h, Object.values(pid).filter(Boolean), R.a, R.b, per2, "mean").catch(() => null),
    ]);
    const d = compute(P, R, main, hourly || main, st.okres);
    d.P = P; d.R = R; d.prev = st.cmp ? totals(P, pmain, phour || pmain) : null;
    if (w7) { const a7 = new Date(R.a.getFullYear(), R.a.getMonth(), R.a.getDate() - 6); d.w7 = { B: buckets(a7, R.b, "day"), v: into(w7, P.water, a7, "day", 7) }; }
    if (fine) { const FB = buckets(R.a, R.b, "5minute"); d.fine = { B: FB, by: Object.fromEntries(devIds.map(id => [id, into(fine, [id], R.a, "5minute", FB.length)])) }; if (!sum(Object.values(d.fine.by).map(sum))) d.fine = null; }
    // wykres liniowy Prad: moce z czujnikow falownika (srednie), a gdy brak ich statystyk – z licznikow energii
    { const PB = buckets(R.a, R.b, per2), n2 = PB.length, hrs = per2 === "5minute" ? 1 / 12 : per2 === "hour" ? 1 : 24, m = k => pid[k] ? means(pw, pid[k], R.a, per2, n2) : new Array(n2).fill(null);
      const kw = a => { const mx = Math.max(0, ...a.map(v => Math.abs(v || 0))); return mx > 60 ? a.map(v => v == null ? null : v / 1000) : a; };   // czujnik bez klasy "moc" zostaje w W
      const L = { B: PB, per: per2, grid: kw(m("grid")), dom: kw(m("dom")), pv: kw(m("pv")), soc: m("soc"), src: "moc" };
      if (!L.grid.some(v => v != null)) { const e2 = per2 === q ? main : await stats(h, el, R.a, R.b, per2).catch(() => null), g = k => fill(catRows(e2, P, k), R.a, per2, n2);
        const im = g("imp"), ex = g("exp"), pv2 = g("pv"), ch = g("chg"), di = g("dis");
        L.grid = cut(im.map((v, i) => (v - ex[i]) / hrs), PB); L.dom = cut(im.map((v, i) => Math.max(0, v + pv2[i] + di[i] - ex[i] - ch[i]) / hrs), PB); L.pv = cut(pv2.map(v => v / hrs), PB); L.src = "liczniki"; }
      d.pw = L; }
    st.d = d;
  })().catch(e => { st.d = { err: e?.message || String(e) }; console.error("[EMS] energia", e); })
    .finally(() => { st.busy = false; st.key = key; st.at = Date.now(); c.render(true); });
}
function loadHist(c) {
  if (st.histBusy || (st.hist && Date.now() - st.histAt < 900000)) return;
  st.histBusy = true;
  (async () => {
    const P = await prefs(c), now = new Date(), a0 = new Date(2000, 0, 1), b = new Date(now.getFullYear(), now.getMonth() + 1, 1);   // cala dostepna historia
    const m = await stats(c.hass, [...elIds(P), ...P.water], a0, b, "day");   // dziennie -> miesiac przelaczenia licznikow liczony co do dnia
    const ts = [...CATS.flatMap(k => catRows(m, P, k)), ...P.water.flatMap(id => rows(m, id))].filter(x => x.v > 0).map(x => x.t);
    if (!ts.length) { st.hist = []; return; }
    const f = new Date(Math.min(...ts)), a = new Date(f.getFullYear(), f.getMonth(), 1);
    const hr = await stats(c.hass, [...P.imp, ...(P.old.imp ? [P.old.imp] : [])], a, b, "hour");
    const d = compute({ ...P, dev: [], wdev: [] }, { a, b, per: "month" }, m, hr, "rok"), [zc, zd] = zones(catRows(hr, P, "imp"), a, "month", d.n);
    st.hist = d.B.map((x, i) => ({ m: x, home: d.home[i], imp: d.imp[i], pv: d.pv[i], exp: d.exp[i], water: d.water[i], koszt: koszt(zc[i], zd[i]) })).filter(r => r.imp + r.pv + r.water > 0).reverse();
  })().catch(e => { st.hist = { err: e?.message || String(e) }; }).finally(() => { st.histBusy = false; st.histAt = Date.now(); c.render(true); });
}
function loadYear(c) {
  if (st.yearBusy || (st.year && Date.now() - st.yearAt < 3600000)) return;
  st.yearBusy = true;
  (async () => {
    const P = await prefs(c), b = new Date(), a = new Date(b.getFullYear() - 1, b.getMonth(), b.getDate()), ids = P.dev.map(d => d.id), out = {};
    for (let i = 0; i < ids.length; i += 4) { const part = ids.slice(i, i + 4), res = await stats(c.hass, part, a, b, "hour"); for (const id of part) out[id] = yearOf(rows(res, id), a); }   // po 4 liczniki, zeby nie ciagnac wszystkiego naraz
    st.year = out;
  })().catch(e => { st.year = { err: e?.message || String(e) }; }).finally(() => { st.yearBusy = false; st.yearAt = Date.now(); c.render(true); });
}

// ---- rysowanie ----
const nice = v => { if (!(v > 0)) return 1; const p = Math.pow(10, Math.floor(Math.log10(v))), f = v / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p; };
const dot = c => `<i class="eg-dot" style="background:${c};box-shadow:0 0 8px ${c}"></i>`;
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
// duzy wykres liniowy: ser = [{ key, name, c, v: [..null], axis: "soc"?, fill?, w?, sub?, tv: v => tekst, nm?: v => nazwa w dymku }]
// SOC rysowany od linii zera (0 % na zerze, 100 % na gorze). Dymek obsluguje bind() bez przerysowania (dane w CH).
const CH = {};
function lines(id, B, tl, xl, ser, { h = 320, zone = null, sort = false, min = 0, unit = "kW" } = {}) {
  const n = B.length, Wd = Math.max(1, n - 1), vis = ser.filter(s => !st.off[id + ":" + s.key]), pwr = vis.filter(s => s.axis !== "soc");
  let mxp = 0, mxn = 0; for (const s of pwr) for (const v of s.v) if (v != null) { if (v > mxp) mxp = v; if (-v > mxn) mxn = -v; }
  const top = nice(mxp > 0 ? mxp : 1), stp = top / 4, low = mxn > 0.02 * top ? -Math.ceil(mxn / stp) * stp : 0, span = top - low;
  const y = v => (top - v) / span * 100, yf = s => s.axis === "soc" ? (p => y(p / 100 * top)) : y, dec = stp < 1 ? 2 : stp < 2.5 ? 1 : stp % 1 ? 1 : 0;
  const path = s => { let d = "", on = false; const f = yf(s); s.v.forEach((v, i) => { if (v == null) { on = false; return; } d += `${on ? "L" : "M"}${i} ${f(v).toFixed(2)}`; on = true; }); return d; };
  let g = "";
  for (const s of vis) { const d = path(s); if (!d) continue;
    if (s.fill) g += d.split("M").filter(Boolean).map(q => { const pt = q.split("L"), x0 = pt[0].split(" ")[0], x1 = pt[pt.length - 1].split(" ")[0]; return `<path d="M${q}L${x1} ${y(0).toFixed(2)}L${x0} ${y(0).toFixed(2)}Z" fill="${s.c}" fill-opacity=".2" stroke="none"/>`; }).join("");
    g += `<path d="${d}" fill="none" stroke="${s.c}" stroke-width="11" stroke-opacity=".1" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="${s.c}" stroke-width="6" stroke-opacity=".2" stroke-linejoin="round"/>`; }
  for (const s of vis) { const d = path(s); if (d) g += `<path d="${d}" fill="none" stroke="${s.c}" stroke-width="${s.w || 2.2}" stroke-linejoin="round"/>`; }
  let ax = "", gl = ""; for (let v = top; v >= low - 1e-9; v -= stp) { ax += `<span style="top:${y(v).toFixed(2)}%">${fmt(v, dec)}</span>`; gl += `<i class="eg-gl${Math.abs(v) < 1e-9 ? " z" : ""}" style="top:${y(v).toFixed(2)}%"></i>`; }
  const hasSoc = vis.some(s => s.axis === "soc"), m = Math.min(n + 1, ui.mob ? 5 : 9), xs = [], t0 = +B[0], t1 = +B[n - 1] + (n > 1 ? B[1] - B[0] : 0); for (let k = 0; k < m; k++) xs.push(xl(new Date(t0 + k / Math.max(1, m - 1) * (t1 - t0))));   // podpisy rowno co kawalek osi (dzien: co 3 h)
  CH[id] = { n, B, tl, vis, sort, min };
  return `<div class="eg-lcw"><div class="eg-lax" style="height:${h}px">${ax}<em>${unit}</em></div><div class="eg-pl">
    <div class="eg-lc" data-eg-lc="${id}" style="height:${h}px">${gl}${low < 0 ? `<b class="eg-side" style="top:6px">pobór z sieci nad zerem</b><b class="eg-side" style="bottom:6px">oddawanie do sieci pod zerem</b>` : ""}
      <svg viewBox="0 0 ${Wd} 100" preserveAspectRatio="none" aria-hidden="true">${g}</svg><i class="eg-cur"></i><div class="eg-tipb"></div></div>
    ${zone ? `<div class="eg-zone">${zone.map(z => `<i style="background:${z ? C.tania : "#3b4b5c"}"></i>`).join("")}</div>` : ""}
    <div class="eg-xl">${xs.map(t => `<span>${esc(t)}</span>`).join("")}</div></div>
    ${hasSoc ? `<div class="eg-lax r" style="height:${h}px"><span style="top:0%">100%</span><span style="top:${y(top / 2).toFixed(2)}%">50%</span><span style="top:${y(0).toFixed(2)}%">0%</span></div>` : ""}</div>
    <div class="eg-lgs">${ser.map(s => `<button class="eg-lgb ${st.off[id + ":" + s.key] ? "off" : ""}" data-eg-tg="${esc(id + ":" + s.key)}"><i style="background:${s.c}"></i>${s.name}${s.sub ? ` <span class="eg-mut">${s.sub}</span>` : ""}</button>`).join("")}</div>`;
}
const tlOf = (per, okres) => x => per === "day" ? x.toLocaleDateString("pl-PL", { weekday: "short", day: "numeric", month: "long" }) : per === "month" ? `${MIESL[x.getMonth()]} ${x.getFullYear()}` : okres === "dzien" ? hm(x) : `${WD[x.getDay()]} ${dm(x)} ${hm(x)}`;
const xlOf = (per, okres) => x => per === "month" ? MIES[x.getMonth()] : okres === "dzien" ? hm(x) : okres === "tydz" ? `${WD[x.getDay()]} ${x.getDate()}` : dm(x);
const pwTxt = v => Math.abs(v) < 1 ? fmt(Math.abs(v) * 1000, 0, "W") : fmt(Math.abs(v), 2, "kW");
// maly wykres pracy jednego urzadzenia (wlasna skala): pole schodkowe, klik = wartosc z tego miejsca
function spark(key, v, c, tipf) {
  const n = v.length, mx = Math.max(...v, 0), sel = st.sel[key];
  if (!(mx > 0)) return `<div class="eg-sp eg-spz">bez zużycia</div>`;
  let p = "M0,40"; v.forEach((x, i) => { const y = (40 - x / mx * 38).toFixed(1); p += `L${i},${y}L${i + 1},${y}`; }); p += `L${n},40Z`;
  return `<button class="eg-sp" data-eg-sp="${esc(key)}" data-n="${n}" aria-label="Wykres pracy urządzenia"><svg viewBox="0 0 ${n} 40" preserveAspectRatio="none" aria-hidden="true"><path d="${p}" fill="${c}" fill-opacity=".8"/>${sel != null && sel < n ? `<rect x="${sel}" y="0" width="1" height="40" fill="#fff" fill-opacity=".55"/>` : ""}</svg></button>
    <div class="eg-spi">${sel != null && sel < n ? tipf(sel) : `szczyt ${tipf(v.indexOf(mx))}`}</div>`;
}
const leg = items => `<div class="eg-leg">${items.map(([c, t]) => `<span><i style="background:${c}"></i>${t}</span>`).join("")}</div>`;
const row = (a, b, sub = "") => `<div class="eg-row"><span>${a}</span><span><b>${b}</b>${sub ? ` <span class="eg-mut">${sub}</span>` : ""}</span></div>`;
function delta(cur, prev, dec, unit) { if (!st.cmp || prev == null) return ""; if (!(prev > 0)) return `poprzednio ${fmt(prev, dec, unit)}`; const p = (cur - prev) / prev * 100; return `poprzednio ${fmt(prev, dec, unit)} (${p >= 0 ? "+" : "−"}${fmt(Math.abs(p), 0)}%)`; }
const tile = (c, lab, val, unit, sub) => `<div class="eg-tile"><div class="eg-tl">${dot(c)}${lab}</div><div class="eg-tv">${val} <span>${unit}</span></div><div class="eg-ts">${sub || "&nbsp;"}</div></div>`;

function bar(c) {
  const ref = refDay(), R = range(st.okres, ref), next = live(R), t = new Date(), pm = new Date(t.getFullYear(), t.getMonth() - 1, 1);
  const pmOn = st.okres === "mies" && +R.a === +pm;
  return `<div class="eg-bar"><div class="eg-seg">${Object.entries(OKR).map(([k, v]) => `<button class="${k === st.okres && !(k === "mies" && pmOn) ? "on" : ""}" data-eg-okr="${k}">${v}</button>`).join("")}</div>
    <button class="eg-btn ${pmOn ? "on" : ""}" data-eg-pm>${MIESL[pm.getMonth()]} – poprzedni miesiąc</button>
    <div class="eg-nav"><button data-eg-nav="-1" aria-label="Wcześniej">‹</button><label class="eg-cal" title="Wybierz datę">${icR("calendar", 22)}<b>${esc(label(st.okres, R))}</b><input type="date" data-eg-date aria-label="Wybierz datę" max="${t.toLocaleDateString("sv-SE")}" value="${ref.toLocaleDateString("sv-SE")}"></label><button data-eg-nav="1" aria-label="Później" ${next ? "disabled" : ""}>›</button></div>
    <button class="eg-btn ${st.cmp ? "on" : ""}" data-eg-cmp>${st.cmp ? "✓ " : ""}Porównaj z ${st.okres === "mies" && live(R) ? PREVM : PREV[st.okres]}</button>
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
  const T = d.T, pc = v => T.home > 0 ? v / T.home * 100 : 0;
  const L = d.pw, lser = [
    { key: "grid", name: "Sieć", c: LC.grid, v: L.grid, fill: true, tv: pwTxt, nm: v => v < -0.02 ? "Sieć, oddaje" : "Sieć, pobór", sub: `pobór ${fmt(T.imp, 1)} · oddane ${fmt(T.exp, 1)} kWh` },
    { key: "soc", name: "SOC baterii", c: LC.soc, v: L.soc, axis: "soc", w: 2, tv: v => fmt(v, 0) + " %" },
    { key: "dom", name: "Dom", c: LC.dom, v: L.dom, fill: true, w: 1.8, tv: pwTxt, sub: fmt(T.home, 1, "kWh") },
    { key: "pv", name: "PV", c: LC.pv, v: L.pv, w: 1.8, tv: pwTxt, sub: fmt(T.pv, 1, "kWh") },
  ].filter(x => x.v.some(v => v != null));
  const parts = [[C.tania, "Sieć tania", T.sTa], [C.droga, "Sieć droga", T.sDr], [C.bat, "Bateria", T.sBat], [C.pv, "PV", T.sPv]].filter(x => x[2] > 0.005);
  return `<section class="box" id="eg-prad"><h2 class="eg-h">Prąd</h2><p class="eg-p">Co działo się z prądem w czasie, skąd dom go brał i ile to kosztowało w G12 (${fmt(G12_ZL.cheap, 2)} / ${fmt(G12_ZL.expensive, 2)} zł za kWh).</p>
    <div class="eg-2"><div class="eg-w3"><div class="eg-sh">Moc w czasie <span class="eg-mut">${L.per === "5minute" ? "co 5 minut" : L.per === "hour" ? "średnie godzinowe" : "średnie dzienne"}${L.src === "liczniki" ? " (z liczników energii)" : ""}</span></div>
      ${lines("prad", L.B, tlOf(L.per, d.okres), xlOf(L.per, d.okres), lser, { zone: d.okres === "dzien" ? Array.from({ length: 24 }, (_, hh) => cheapAt(new Date(+d.R.a + hh * H))) : null })}
      <div class="eg-mut eg-sm" style="margin-top:8px">Sieć: pobór nad zerem, oddawanie pod zerem. SOC liczony od linii zera (skala po prawej). Najedź albo dotknij wykresu, żeby zobaczyć wartości. Klik w nazwę chowa linię.${d.okres === "dzien" ? " Pasek pod wykresem: strefa G12 (niebieska tania, szara droga)." : ""}</div></div>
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
function yearLine(id) {
  const Y = st.year;
  if (!Y) return `<div class="eg-yr eg-mut">Rok: liczę…</div>`;
  if (Y.err) return `<div class="eg-yr eg-mut">Rok: błąd odczytu</div>`;
  const y = Y[id]; if (!y) return `<div class="eg-yr eg-mut">Rok: brak danych</div>`;
  const od = y.since ? `Od ${MIES[y.since.getMonth()]} ${y.since.getFullYear()}` : "Rok";
  return `<div class="eg-yr"><b>${od}: ${fmt(y.kwh, y.kwh < 100 ? 1 : 0, "kWh")}</b> · ok. ${fmt(y.cost, 0, "zł")} · ${y.cont ? `praca ${fmt(y.hours, 0)} godz.` : `uruchomienia: ${y.runs}${y.runs ? ` (śr. ${fmt(y.perRun, 2, "kWh")})` : ""}`}</div>`;
}
function urz(d, c) {
  if (!d.P.dev.length) return `<section class="box" id="eg-urz"><h2 class="eg-h">Urządzenia</h2><p class="eg-p">Brak urządzeń. Dodaj liczniki energii w Home Assistant: Ustawienia → Dashboardy → Energia → Poszczególne urządzenia. Pojawią się tu same.</p></section>`;
  loadYear(c);
  const nm = x => esc(x.name || c.hass.states[x.id]?.attributes?.friendly_name || x.id), pc = v => d.T.home > 0 ? fmt(v / d.T.home * 100, 0) + "%" : "", F = d.fine;
  const on = d.dev.filter(x => x.tot >= 0.005), off = d.dev.filter(x => x.tot < 0.005);
  const card = (key, lab, tot, col, v, tipf, yr, child) => `<div class="eg-dev"><div class="eg-row eg-nb"><span>${dot(col)}${child ? "↳ " : ""}${lab}</span><span><b>${fmt(tot, tot < 10 ? 2 : 1, "kWh")}</b> <span class="eg-mut">${pc(tot)}</span></span></div>${spark(key, v, col, tipf)}${yr}</div>`;
  const tipB = v => i => `${esc(blong(d.B[i], d.okres))} · ${fmt(v[i], 2, "kWh")}`;
  const tipF = v => i => `${hm(F.B[i])} · ${fmt(v[i] * 12000, 0, "W")}`;
  const cards = on.map(x => { const fv = F?.by[x.id], useF = fv && sum(fv) > 0; return card("d:" + x.id, nm(x), x.tot, x.c, useF ? fv : x.arr, useF ? tipF(fv) : tipB(x.arr), yearLine(x.id), x.parent); }).join("")
    + card("d:__rest", "Reszta niezmierzona", d.T.rest, C.grey, d.restArr, tipB(d.restArr), `<div class="eg-yr eg-mut">dom minus suma liczników</div>`, false);
  const big = { B: F ? F.B : d.B, per: F ? "5minute" : d.per, unit: F || d.per === "hour" ? "kW" : "kWh",
    ser: on.map(x => { const fv = F?.by[x.id], v = cut(F ? (fv || []).map(q => q * 12) : x.arr, F ? F.B : d.B); return { key: x.id, name: nm(x), c: x.c, v, sub: fmt(x.tot, x.tot < 10 ? 2 : 1, "kWh"), tv: F || d.per === "hour" ? pwTxt : (q => fmt(q, 2, "kWh")) }; }) };
  const ends = d.n ? [blab(d.B[0], d.okres), blab(d.B[Math.floor(d.n / 2)], d.okres), blab(d.B[d.n - 1], d.okres)] : [];
  return `<section class="box" id="eg-urz"><h2 class="eg-h">Urządzenia</h2><p class="eg-p">Od największego zużycia. Wykresik: praca w wybranym okresie (${F ? "co 5 minut" : d.per === "hour" ? "co godzinę" : d.per === "day" ? "dzień po dniu" : "miesiąc po miesiącu"}, od ${esc(ends[0] || "")} do ${esc(ends[2] || "")}), każdy we własnej skali. Linijka „Rok”: ostatnie 12 miesięcy, wartość wg stawek G12.</p>
    <div class="eg-sh">Praca urządzeń w czasie <span class="eg-mut">${F ? "moc co 5 minut" : d.per === "hour" ? "średnia moc w godzinie" : d.per === "day" ? "kWh na dzień" : "kWh na miesiąc"}, wspólna skala</span></div>
    ${lines("urz", big.B, tlOf(big.per, d.okres), xlOf(big.per, d.okres), big.ser, { sort: true, min: 0.004, unit: big.unit, zone: d.okres === "dzien" ? Array.from({ length: 24 }, (_, hh) => cheapAt(new Date(+d.R.a + hh * H))) : null })}
    <div class="eg-mut eg-sm" style="margin:8px 0 14px">Jedna linia na urządzenie. Najedź albo dotknij wykresu, żeby zobaczyć, co o tej porze ile ciągnęło. Klik w nazwę chowa linię (np. pompę, żeby było widać resztę).</div>
    <div class="eg-devs">${cards}</div>${off.length ? `<p class="eg-p" style="margin:12px 0 0">Bez zużycia w tym okresie: ${off.map(nm).join(", ")}.</p>` : ""}</section>`;
}
function woda(d, c) {
  if (!d.P.water.length) return `<section class="box eg-w1" id="eg-woda"><h2 class="eg-h">Woda</h2><p class="eg-p">Brak licznika wody. Dodaj go w Home Assistant: Ustawienia → Dashboardy → Energia → Woda.</p></section>`;
  const T = d.T, days = Math.max(1, d.per === "hour" ? 1 : d.per === "day" ? d.B.filter(x => x <= new Date()).length : Math.round((Math.min(+d.R.b, Date.now()) - d.R.a) / 86400000)), w = d.w7;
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
  const h = st.hist, cells = r => `<span>${fmt(r.home, 0)}</span><span>${fmt(r.imp, 0)}</span><span>${fmt(r.pv, 0)}</span><span>${fmt(r.exp, 0)}</span><span>${r.water > 0 ? fmt(r.water / 1000, 1) : "–"}</span><span><b>${fmt(r.koszt, 0, "zł")}</b></span>`;
  let body;
  if (!h) body = `<p class="eg-p">Ładuję historię…</p>`;
  else if (h.err) body = `<div class="box err">Błąd historii: ${esc(h.err)}</div>`;
  else if (!h.length) body = `<p class="eg-p">Brak danych w statystykach.</p>`;
  else {
    const years = [...new Set(h.map(r => r.m.getFullYear()))];
    body = `<div class="eg-scroll"><div class="eg-tbl"><div class="eg-tr eg-th"><span>Miesiąc</span><span>Dom kWh</span><span>Z sieci kWh</span><span>PV kWh</span><span>Do sieci kWh</span><span>Woda m³</span><span>Koszt prądu</span></div>
      ${years.map(y => { const rs = h.filter(r => r.m.getFullYear() === y), s = k => sum(rs.map(r => r[k]));
        return `<div class="eg-tr eg-ys"><span>Razem ${y}</span>${cells({ home: s("home"), imp: s("imp"), pv: s("pv"), exp: s("exp"), water: s("water"), koszt: s("koszt") })}</div>` + rs.map(r => `<button class="eg-tr" data-eg-mies="${+r.m}"><span>${MIESL[r.m.getMonth()]} ${y}</span>${cells(r)}</button>`).join(""); }).join("")}</div></div>`;
  }
  return `<section class="box" id="eg-hist"><h2 class="eg-h">Historia</h2><p class="eg-p">Wszystkie miesiące, jakie Home Assistant ma w statystykach${st.prefs && Object.keys(st.prefs.old).length ? " (starsze z liczników z Ustawienia → Historia do nauki)" : ""}. Kliknięcie w miesiąc pokazuje cały ten miesiąc u góry.</p>${body}</section>`;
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
  r.querySelectorAll("[data-eg-okr]").forEach(b => b.onclick = () => { st.okres = b.dataset.egOkr; st.ref = null; re(); });   // v0.6.74: zawsze od dzis (biezacy miesiac)
  r.querySelector("[data-eg-pm]")?.addEventListener("click", () => { const t = new Date(); st.okres = "mies"; st.ref = new Date(t.getFullYear(), t.getMonth() - 1, 1); re(); });
  r.querySelectorAll("[data-eg-nav]").forEach(b => b.onclick = () => { st.ref = shift(st.okres, refDay(), +b.dataset.egNav); re(); });
  const cal = r.querySelector("[data-eg-date]");   // v0.6.75: kalendarz – wybrany dzien = dzien odniesienia okresu
  if (cal) { cal.onclick = e => { e.stopPropagation(); try { cal.showPicker(); } catch (_) { cal.focus(); } };
    cal.onfocus = () => { c._hold = true; }; cal.onblur = () => { setTimeout(() => { c._hold = false; }, 300); };
    cal.onchange = () => { c._hold = false; if (cal.value) { st.ref = new Date(cal.value + "T00:00"); re(); } }; }
  r.querySelector("[data-eg-cmp]")?.addEventListener("click", () => { st.cmp = !st.cmp; re(); });
  r.querySelector("[data-eg-reload]")?.addEventListener("click", () => { st.prefsAt = 0; st.histAt = 0; st.yearAt = 0; st.key = ""; re(); });
  r.querySelectorAll("[data-eg-go]").forEach(b => b.onclick = () => r.getElementById("eg-" + b.dataset.egGo)?.scrollIntoView({ behavior: "smooth", block: "start" }));
  r.querySelectorAll("[data-eg-pt]").forEach(b => b.onclick = () => { const [id, i] = b.dataset.egPt.split(":"); st.sel[id] = st.sel[id] === +i ? null : +i; c.render(true); });
  r.querySelectorAll("[data-eg-tg]").forEach(b => b.onclick = () => { const k = b.dataset.egTg; st.off[k] = !st.off[k]; c.render(true); });
  r.querySelectorAll("[data-eg-lc]").forEach(el => { const cu = el.querySelector(".eg-cur"), tp = el.querySelector(".eg-tipb");
    const hide = () => { cu.style.display = tp.style.display = "none"; };
    const mv = e => { const D = CH[el.dataset.egLc]; if (!D || D.n < 1) return; const box = el.getBoundingClientRect(), i = Math.max(0, Math.min(D.n - 1, Math.round((e.clientX - box.left) / box.width * (D.n - 1)))), pct = D.n > 1 ? i / (D.n - 1) * 100 : 0;
      let rows = D.vis.map(s => ({ s, v: s.v[i] })).filter(x => x.v != null && Math.abs(x.v) >= D.min); if (D.sort) rows.sort((a, b) => b.v - a.v);
      cu.style.left = pct + "%"; cu.style.display = "block";
      tp.innerHTML = `<b>${esc(D.tl(D.B[i]))}</b>` + (rows.length ? rows.map(x => `<div><span><i class="eg-dot" style="background:${x.s.c}"></i>${x.s.nm ? x.s.nm(x.v) : x.s.name}</span><b>${x.s.tv(x.v)}</b></div>`).join("") : `<div><span class="eg-mut">brak danych</span></div>`);
      tp.style.left = pct > 55 ? "auto" : `calc(${pct}% + 12px)`; tp.style.right = pct > 55 ? `calc(${100 - pct}% + 12px)` : "auto"; tp.style.display = "block"; };
    el.onpointermove = mv; el.onpointerdown = mv; el.onpointerleave = hide; });
  r.querySelectorAll("[data-eg-sp]").forEach(b => b.onclick = e => { const n = +b.dataset.n, box = b.getBoundingClientRect(), i = Math.max(0, Math.min(n - 1, Math.floor((e.clientX - box.left) / box.width * n))), k = b.dataset.egSp; st.sel[k] = st.sel[k] === i ? null : i; c.render(true); });
  r.querySelectorAll("[data-eg-mies]").forEach(b => b.onclick = () => { const m = new Date(+b.dataset.egMies); st.okres = "mies"; st.ref = new Date(m.getFullYear(), m.getMonth(), 1); re(); r.querySelector(".eg-bar")?.scrollIntoView({ block: "start" }); });
}

const CSS = `
.eg-h{margin:0 0 2px;font-size:18px;color:#f1f5f9}.eg-p{margin:0 0 12px;font-size:13px;color:#8fa6bd}.eg-mut{color:#8fa6bd;font-weight:400;font-size:13px}.eg-sm{font-size:13px;color:#cbd5e1}.eg-sh{font-weight:700;margin-bottom:6px;color:#f1f5f9}
.eg-bar{display:flex;flex-wrap:wrap;align-items:center;gap:10px 14px;background:#0c1f2e;border:1px solid #1f3d5c;border-radius:16px;padding:12px 16px;margin-bottom:14px}
.eg-bar button{all:unset;box-sizing:border-box;cursor:pointer;font-size:14px;color:#e8eef5}.eg-bar button:focus-visible,.eg-col:focus-visible,.eg-tr:focus-visible,.eg-sp:focus-visible{outline:2px solid #9fd0ff;outline-offset:1px}.eg-bar button[disabled]{opacity:.35;cursor:default}
.eg-seg{display:flex;gap:4px;background:#081826;border:1px solid #1d3a54;border-radius:11px;padding:3px}.eg-seg button{padding:9px 14px;border-radius:8px;color:#cbd5e1}.eg-seg button.on{background:#1b4b7d;color:#fff;font-weight:700}
.eg-cal{position:relative;display:flex;align-items:center;gap:6px;height:44px;box-sizing:border-box;padding:0 8px;border-radius:10px;border:1px solid #1d3a54;background:#0c1f30;cursor:pointer}.eg-cal:hover,.eg-cal:focus-within{border-color:#3a77b8}.eg-cal input{position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer;color-scheme:dark}
.eg-nav{display:flex;align-items:center;gap:6px}.eg-nav b{font-size:16px;padding:0 6px;color:#fff}.eg-nav button{width:44px;height:44px;display:grid;place-items:center;border-radius:10px;border:1px solid #1d3a54;background:#0c1f30;font-size:20px}
.eg-btn{padding:11px 14px;border-radius:10px;border:1px solid #1d3a54;background:#0c1f30}.eg-btn.on{border-color:#3a8dff;background:#13314c}
.eg-chips{display:flex;flex-wrap:wrap;gap:6px;margin-left:auto}.eg-chips button{padding:8px 12px;border-radius:20px;background:#0e2234;color:#9fd0ff;font-size:13px}
.eg-dot{display:inline-block;flex:none;width:10px;height:10px;border-radius:50%;margin-right:7px}
.eg-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(165px,1fr));gap:10px;margin-bottom:14px}
.eg-tile,.eg-now,.eg-dev{background:linear-gradient(150deg,#0f2236,#0b1a2b);border:1px solid #1f3d5c;border-radius:14px;padding:12px 14px;min-width:0}
.eg-tl{display:flex;align-items:center;font-size:13px;font-weight:500;color:#cbd5e1}.eg-tv{font-size:26px;font-weight:700;color:#fff;margin-top:2px}.eg-tv span{font-size:14px;font-weight:400;color:#8fa6bd}.eg-ts{font-size:12.5px;color:#8fa6bd}
.eg-nows{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px}.eg-now{border-radius:12px;padding:10px 12px}.eg-nv{font-size:22px;font-weight:700;color:#fff}
.eg-devs{display:grid;grid-template-columns:repeat(auto-fill,minmax(290px,1fr));gap:10px}.eg-dev{display:flex;flex-direction:column;gap:6px}.eg-dev .eg-row span:first-child{min-width:0;overflow-wrap:anywhere}
.eg-sp{all:unset;box-sizing:border-box;display:block;width:100%;height:54px;cursor:pointer;border-bottom:1px solid #1f3d5c;border-radius:4px 4px 0 0;background:#ffffff05}.eg-sp svg{display:block;width:100%;height:100%}.eg-spz{cursor:default;display:grid;place-items:center;font-size:12px;color:#8fa6bd}
.eg-spi{font-size:12px;color:#8fa6bd;min-height:15px}.eg-yr{font-size:12.5px;color:#cbd5e1;border-top:1px solid #17304a;padding-top:6px}.eg-yr b{color:#fff}
.eg-2{display:flex;flex-wrap:wrap;gap:14px 18px}.eg-2>.box{margin-bottom:0}.eg-2+.box,.eg-2+section{margin-top:14px}.eg-w1{flex:1 1 380px;min-width:0;box-sizing:border-box}.eg-w2{flex:2 1 320px;min-width:0}.eg-w3{flex:3 1 520px;min-width:0}
.eg-plot{display:flex;gap:6px}.eg-ax{display:flex;flex-direction:column;justify-content:space-between;font-size:11px;color:#8fa6bd;text-align:right;min-width:22px}.eg-pl{flex:1 1 0;min-width:0}
.eg-cols{display:flex;gap:3px;align-items:stretch;border-bottom:1px solid #1f3d5c;background:linear-gradient(#1f3d5c,#1f3d5c) 0 50%/100% 1px no-repeat,linear-gradient(#1f3d5c,#1f3d5c) 0 0/100% 1px no-repeat}
.eg-col{all:unset;box-sizing:border-box;cursor:pointer;flex:1 1 0;min-width:0;display:flex;flex-direction:column-reverse;border-radius:3px 3px 0 0}.eg-col i{display:block;flex:none}.eg-col i:last-child{border-radius:3px 3px 0 0}.eg-col:hover{background:#ffffff0d}.eg-col.on{background:#ffffff1c;box-shadow:0 0 0 1px #9fd0ff}
.eg-zone,.eg-labs{display:flex;gap:3px}.eg-zone{margin-top:4px}.eg-zone i{flex:1 1 0;height:5px;border-radius:2px}.eg-labs{margin-top:3px;font-size:11px;color:#8fa6bd}.eg-labs span{flex:1 1 0;min-width:0;white-space:nowrap;overflow:visible}
.eg-lcw{display:flex;gap:6px;margin-top:20px}.eg-lax{position:relative;flex:none;width:34px;font-size:11px;color:#8fa6bd}.eg-lax span{position:absolute;right:0;transform:translateY(-50%);white-space:nowrap}.eg-lax em{position:absolute;right:0;top:-16px;font-style:normal}.eg-lax.r{color:#a78bfa}.eg-lax.r span{right:auto;left:0}
.eg-lc{position:relative;cursor:crosshair;touch-action:pan-y}.eg-lc svg{position:absolute;inset:0;width:100%;height:100%;display:block;overflow:visible}.eg-lc path{vector-effect:non-scaling-stroke}
.eg-gl{position:absolute;left:0;right:0;height:1px;background:#1f3d5c}.eg-gl.z{height:2px;margin-top:-1px;background:#5b7a99}.eg-side{position:absolute;left:8px;font-size:11.5px;font-weight:400;color:#ffb3ba}
.eg-cur{position:absolute;top:0;bottom:0;width:1px;background:#ffffff8c;pointer-events:none;display:none}
.eg-tipb{position:absolute;top:8px;min-width:190px;background:#0b1a2bf2;border:1px solid #3a8dff;border-radius:10px;padding:9px 11px;font-size:13px;color:#e8eef5;pointer-events:none;display:none;box-shadow:0 6px 20px #0008;z-index:2}.eg-tipb div{display:flex;justify-content:space-between;gap:14px;padding:1px 0}.eg-tipb .eg-dot{width:9px;height:9px;margin-right:6px;box-shadow:none}
.eg-xl{display:flex;justify-content:space-between;margin-top:3px;font-size:11px;color:#8fa6bd}
.eg-lgs{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}.eg-lgb{all:unset;box-sizing:border-box;cursor:pointer;display:inline-flex;align-items:center;gap:7px;min-height:40px;padding:6px 12px;border-radius:20px;border:1px solid #1d3a54;background:#0c1f30;font-size:13px;color:#e8eef5}.eg-lgb.off{opacity:.4}.eg-lgb i{display:inline-block;width:16px;height:4px;border-radius:2px}.eg-lgb:focus-visible{outline:2px solid #9fd0ff}
.eg-info{font-size:13px;color:#e2e8f0;margin-top:8px;min-height:18px}.eg-info .eg-dot{margin:0 5px 0 2px;width:8px;height:8px}
.eg-leg{display:flex;flex-wrap:wrap;gap:6px 16px;font-size:13px;color:#e2e8f0;margin-top:8px}.eg-leg i{display:inline-block;width:12px;height:12px;border-radius:3px;margin-right:6px;vertical-align:-1px}
.eg-split{display:flex;height:22px;border-radius:7px;overflow:hidden;gap:2px}.eg-split i{display:block}
.eg-row{display:flex;justify-content:space-between;gap:10px;padding:6px 8px;border-radius:6px;font-size:14px;color:#e2e8f0}.eg-row:nth-of-type(even){background:#ffffff08}.eg-row span:last-child{white-space:nowrap;text-align:right}.eg-row.eg-nb{padding:0;background:none}.eg-sum{border-top:1px solid #1f3d5c;border-radius:0;margin-top:4px;padding-top:8px;font-weight:700;background:none!important}
.eg-big{display:flex;flex-wrap:wrap;gap:8px 22px;margin-bottom:12px;font-size:14px;color:#8fa6bd}.eg-big b{font-size:24px;color:#fff}
.eg-scroll{overflow-x:auto}.eg-tbl{min-width:620px}.eg-tr{all:unset;box-sizing:border-box;display:grid;grid-template-columns:1.3fr repeat(6,minmax(0,1fr));gap:8px;padding:8px;font-size:14px;border-radius:6px;width:100%;color:#e2e8f0}.eg-tr span{text-align:right}.eg-tr span:first-child{text-align:left;font-weight:500}
button.eg-tr{cursor:pointer}button.eg-tr:nth-of-type(even){background:#ffffff08}button.eg-tr:hover{background:#13314c}.eg-th{font-size:12.5px;color:#8fa6bd;border-bottom:1px solid #17304a;border-radius:0}.eg-ys{font-weight:700;color:#fff;background:#13314c88;margin-top:6px}
@media(max-width:700px){.eg-bar{padding:10px;gap:8px}.eg-seg{width:100%}.eg-seg button{flex:1;text-align:center;padding:11px 4px}.eg-nav{width:100%;justify-content:space-between}.eg-btn{flex:1;text-align:center}.eg-chips{margin-left:0;width:100%}.eg-chips button{flex:1;text-align:center;padding:11px 6px}.eg-cols,.eg-zone,.eg-labs{gap:1px}.eg-tv{font-size:22px}.eg-devs{grid-template-columns:1fr}}
`;
