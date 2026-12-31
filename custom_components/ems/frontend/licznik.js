// Filtr licznikow energii (v0.6.80): chwilowe zera i skoki ponad to, co da przylacze. Ten sam algorytm co licznik.py.
const MAX_KW = 30, TOL = 1, H = 3600000;
const okD = (d, ms) => d >= 0 && d <= MAX_KW * Math.max(0, ms) / H + TOL;
const nr = v => v === null || v === undefined || v === "" || !isFinite(v) ? null : Number(v);
const LEN = { "5minute": H / 12, hour: H, day: 24 * H, week: 168 * H, month: 744 * H };
export const staly = id => /_lacznie(_\d+)?$/.test(id || "");
// wiersze statystyk HA ({start, change, state} w kWh) -> te same wiersze z poprawionym change
export function popraw(rows, per, st, f = 1) {
  const r = (rows || []).map(x => ({ t: typeof x.start === "number" ? x.start : Date.parse(x.start), c: nr(x.change), s: nr(x.state) }));
  const out = [];
  r.forEach((x, i) => {
    if (x.c === null) { out.push(null); return; }
    const p = i ? r[i - 1] : null, gap = p ? x.t - p.t : LEN[per] || H, c = x.c * f;
    if (st && p && x.s !== null && p.s !== null && okD((x.s - p.s) * f, gap)) { out.push(x.s - p.s); return; }
    if (c <= MAX_KW * gap / H + TOL) { out.push(x.c); return; }
    let v = 0;
    if (x.s !== null) {
      let k = i - 1; const lo = Math.max(0, i - 48);
      for (; k >= lo; k--) if (r[k].s !== null && okD((x.s - r[k].s) * f, x.t - r[k].t)) break;
      if (k >= lo) v = Math.max(0, x.s - r[k].s - out.slice(k + 1).reduce((a, b) => a + Math.max(0, b || 0), 0));
      else if (okD((x.c - x.s) * f, gap)) v = x.c - x.s;
    }
    out.push(v);
  });
  return (rows || []).map((x, i) => out[i] === null ? x : { ...x, change: out[i] });
}
// surowa historia [[t, kWh]] -> licznik narastajacy od pierwszego odczytu, bez chwilowych zer i skokow
// spadek, ktory nie wraca w 30 min = zerowanie (licznik dzienny / wymiana): dalej liczymy od nowego stanu
export function wygladz(s) {
  if (!s?.length) return s;
  const out = [[s[0][0], s[0][1]]];
  let [gt, g] = s[0], acc = g, old = null;
  for (let i = 1; i < s.length; i++) {
    const [t, v] = s[i];
    if (okD(v - g, t - gt)) { acc += v - g; g = v; gt = t; out.push([t, acc]); continue; }
    if (old && t - old[0] < 24 * H && okD(v - old[1], t - old[0])) { acc += Math.max(0, v - old[1] - (acc - old[2])); g = v; gt = t; old = null; out.push([t, acc]); continue; }
    let back = false;
    for (let j = i + 1; j < s.length && s[j][0] - t <= H / 2; j++) if (okD(s[j][1] - g, s[j][0] - gt)) { back = true; break; }
    if (back) continue;
    old = [gt, g, acc];
    if (v < g && okD(v, t - gt)) acc += v;
    g = v; gt = t; out.push([t, acc]);
  }
  return out;
}
