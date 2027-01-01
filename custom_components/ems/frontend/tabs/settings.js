import { S, num, fmt, tip, esc } from "../core.js";
import { T } from "../tips.js";
import { GROUPS } from "../inverter_spec.js";
import { INV } from "../inverter_tips.js";
import { tou } from "../tou.js";

// Stare encje z HA do nauki (/api/ems/zrodla)
const SRC = { d: null, busy: false, edit: {}, dev: [], msg: "" };
function srcBox(c) {
  if (!SRC.d && !SRC.busy) { SRC.busy = true; c.hass.callApi("GET", "ems/zrodla").then(r => { SRC.d = r; SRC.edit = { ...r.encje }; SRC.dev = (r.urzadzenia || []).map(x => ({ ...x })); SRC.obec = [...(r.obecnosc || [])]; }).catch(e => { SRC.msg = "Błąd: " + (e.message || e); }).finally(() => { SRC.busy = false; c.render(true); }); }
  const d = SRC.d; if (!d) return `<div class="box" id="s-src"><div class="h"><span>📚 Historia do nauki (stare encje)</span></div><div class="lab">${SRC.msg || "Wczytuję…"}</div></div>`;
  const opts = `<datalist id="src-ents">${d.kandydaci.map(x => `<option value="${esc(x.id)}">${esc(x.nazwa)} [${esc(x.jedn)}]</option>`).join("")}</datalist>`;
  const infoTxt = (ent, inf, saved) => ent ? (inf?.blad ? `<span class="t-r">${esc(inf.blad)}</span>` : inf?.od ? `dane od ${inf.od} (${inf.dni} dni) · ${esc(inf.jednostka || "?")}` : saved ? "brak statystyk w HA" : "zapisz, żeby sprawdzić") : "–";
  const one = (k, lab) => { const v = SRC.edit[k] || "";
    return `<div><label class="f">${esc(lab)}</label><div class="inp"><input type="text" list="src-ents" data-src="${k}" value="${esc(v)}" placeholder="sensor.…" style="width:100%"></div>
      <div class="lab" style="margin-top:3px">${infoTxt(v, d.info[k], d.encje[k] === v)}</div></div>`; };
  const rows = Object.entries(d.klucze).filter(([k]) => k !== "pompa" && k !== "reku").map(([k, lab]) => one(k, lab)).join("");
  const devs = SRC.dev.map((x, i) => { const ent = x.kwh || x.moc, saved = (d.urzadzenia || []).some(y => (y.kwh || y.moc) === ent);
    return `<div class="box" style="margin:0;padding:10px"><div style="display:flex;gap:6px;align-items:center"><input data-dev="${i}" data-k="ikona" value="${esc(x.ikona || "🔌")}" style="width:38px;text-align:center"><input data-dev="${i}" data-k="nazwa" value="${esc(x.nazwa || "")}" placeholder="Nazwa (np. Zmywarka)" style="flex:1"><button class="btn" data-devdel="${i}" title="Usuń">✕</button></div>
      <label class="f" style="margin-top:6px">Moc (W)</label><div class="inp"><input type="text" list="src-ents" data-dev="${i}" data-k="moc" value="${esc(x.moc || "")}" placeholder="sensor.…_moc" style="width:100%"></div>
      <label class="f">Energia (kWh, licznik narastający)</label><div class="inp"><input type="text" list="src-ents" data-dev="${i}" data-k="kwh" value="${esc(x.kwh || "")}" placeholder="sensor.…_energia" style="width:100%"></div>
      <div class="lab" style="margin-top:3px">${infoTxt(ent, d.info["u:" + ent], saved)}</div></div>`; }).join("");
  return `<div class="box" id="s-src"><div class="h"><span>📚 Historia do nauki (stare encje)${tip({ co: "Liczniki narastające kWh (lub moc W) z HA sprzed dataloggera. EMS uczy się z nich: konsumpcja domu → prognoza zużycia (do 365 dni), pompa ciepła → osobny model wg temperatury, produkcja PV → kalibracja prognozy PV. Dane z dataloggera mają pierwszeństwo." })}</span><span class="lab">${esc(SRC.msg)}</span></div>
    ${opts}<div class="lab" style="margin:4px 0 6px;font-weight:600">⚡ Główne</div><div class="g3">${rows}</div>
    <div class="lab" style="margin:14px 0 6px;font-weight:600">🔌 Urządzenia${tip({ co: "Duże odbiorniki liczone osobno. EMS uczy się z nich: ile cykli w tygodniu, co ile dni, w jakie dni i o której, ile kWh na cykl – i dokłada to do prognozy zużycia. Reszta domu (dom − urządzenia) liczona jak dotąd.", jak: "Wystarczy licznik kWh; moc (W) pomaga, gdy licznika brak. Liczone od początku statystyk HA.", czytaj: "Wyniki w zakładce Nauka." })}</div>
    <div class="g3">${one("pompa", "♨ Pompa ciepła (kWh lub W)")}${one("reku", "🌀 Rekuperacja (kWh lub W)")}${devs}<div style="display:flex;align-items:center"><button class="btn" data-devadd>＋ Dodaj urządzenie</button></div></div>
    <div class="lab" style="margin:14px 0 6px;font-weight:600">👪 Obecność${tip({ co: "Telefony / osoby z HA (person.* albo device_tracker.*). Stan „home” = w domu. EMS uczy się zużycia domu (bez pompy ciepła) przy 0 / 1 / 2 osobach i tego, jak często chodzą zmywarka, pralka… gdy ktoś jest w domu.", jak: "Zaznacz po jednej encji na osobę (najlepiej person.*). Model rusza po 7 dniach historii.", czytaj: "Wyniki w zakładce Nauka → Obecność vs zużycie." })}</div>
    <div style="display:flex;flex-wrap:wrap;gap:8px">${(d.kandydaci_obec || []).map(x => `<label class="pill" style="cursor:pointer;display:flex;gap:6px;align-items:center"><input type="checkbox" data-obec="${esc(x.id)}" ${(SRC.obec || []).includes(x.id) ? "checked" : ""}>${esc(x.nazwa)} <span class="lab">${esc(x.id)} · ${x.stan === "home" ? "🏠 w domu" : esc(x.stan)}</span></label>`).join("") || `<span class="lab">Brak encji person.* / device_tracker.* w HA.</span>`}</div>
    <div class="btns"><button class="btn pri" data-srcsave>Zapisz</button></div></div>`;
}

// Rozliczenie PGE (dawna integracja PGE Net-Billing) – /api/ems/pge
const PGE = { d: null, busy: false, edit: {}, msg: "" };
const PGE_LAB = { start_date: ["Początek rozliczenia", "RRRR-MM-DD"], initial_deposit: ["Depozyt startowy", "zł"], buy_s1: ["Energia – strefa dzienna (S1)", "zł/kWh netto"], buy_s2: ["Energia – strefa nocna (S2)", "zł/kWh netto"],
  distribution_s1: ["Dystrybucja zmienna S1", "zł/kWh netto"], distribution_s2: ["Dystrybucja zmienna S2", "zł/kWh netto"], quality: ["Opłata jakościowa", "zł/kWh"], cogen: ["Opłata kogeneracyjna", "zł/kWh"], oze: ["Opłata OZE", "zł/kWh"],
  fixed_trade: ["Opłata handlowa", "zł/mies."], fixed_power: ["Opłata mocowa", "zł/mies."], fixed_network: ["Opłata sieciowa stała", "zł/mies."], fixed_subscription: ["Opłata abonamentowa", "zł/mies."],
  vat: ["VAT", "ułamek"], rce_price: ["Stała cena RCE (0 = z PSE)", "zł/kWh"], rce_multiplier: ["Mnożnik depozytu RCE", "×"] };
const PGE_ENT = { import_entity: "Licznik importu z sieci (kWh)", export_entity: "Licznik eksportu do sieci (kWh)", pv_power_entity: "Moc PV", battery_power_entity: "Moc baterii", battery_soc_entity: "SOC baterii",
  load_power_entity: "Moc domu", grid_power_entity: "Moc sieci", grid_import_total_entity: "Import łącznie (falownik)", grid_export_total_entity: "Eksport łącznie (falownik)", pv_total_entity: "PV łącznie",
  battery_charge_total_entity: "Bateria ładowanie łącznie", battery_discharge_total_entity: "Bateria rozładowanie łącznie", load_total_entity: "Dom łącznie" };
function pgeBox(c) {
  if (!PGE.d && !PGE.busy) { PGE.busy = true; c.hass.callApi("GET", "ems/pge").then(r => { PGE.d = r; PGE.edit = { ...r.ustawienia }; }).catch(e => { PGE.msg = "Błąd: " + (e.message || e); }).finally(() => { PGE.busy = false; c.render(true); }); }
  const d = PGE.d; if (!d) return `<div class="box" id="s-pge"><div class="h"><span>🧾 Rozliczenie PGE</span></div><div class="lab">${PGE.msg || "Wczytuję…"}</div></div>`;
  const val = Object.entries(PGE_LAB).map(([k, [n, u]]) => `<div><label class="f">${esc(n)} <span class="lab">${esc(u)}</span></label><div class="inp"><input type="text" data-pge="${k}" value="${esc(PGE.edit[k] ?? "")}" style="width:100%"></div></div>`).join("");
  const ents = Object.entries(PGE_ENT).map(([k, n]) => `<div><label class="f">${esc(n)}</label><div class="inp"><input type="text" list="src-ents" data-pge="${k}" value="${esc(PGE.edit[k] || "")}" placeholder="${esc(d.auto[k] || "sensor.…")}" style="width:100%"></div></div>`).join("");
  const flags = (d.flagi || []).map(k => `<label class="lab" style="display:flex;gap:6px;align-items:center"><input type="checkbox" data-pgeflag="${k}" ${PGE.edit[k] ? "checked" : ""}>${k === "battery_invert" ? "Odwróć znak mocy baterii" : "Odwróć znak mocy sieci"}</label>`).join("");
  return `<div class="sec" id="s-pge"><div class="ic ic-v">🧾</div>Rozliczenie PGE</div><div class="box"><div class="h"><span>🧾 Stawki i opłaty (zakładka PGE, rachunek w Przeglądzie)${tip({ co: "Ustawienia dawnej integracji PGE Net-Billing – przejęte przy pierwszym starcie. Kwoty z faktury PGE / taryfy. Zapis przelicza rozliczenie." })}</span><span class="lab">${esc(PGE.msg)}</span></div>
    <div class="g3">${val}</div><div class="h" style="margin-top:12px"><span>Liczniki i moce (puste = automatycznie z falownika)</span></div><div class="g3">${ents}</div><div style="display:flex;gap:18px;margin-top:8px">${flags}</div>
    <div class="btns"><button class="btn pri" data-pgesave>Zapisz</button></div></div>`;
}
// v0.6.69: planowane przerwy PGE – /api/ems/przerwy (miejscowości, powiat, usługa powiadomień) + trzymanie magazynu
const OUT = { d: null, busy: false, edit: null, msg: "" };
function outBox(c) {
  if (!OUT.d && !OUT.busy) { OUT.busy = true; c.hass.callApi("GET", "ems/przerwy").then(r => { OUT.d = r; OUT.edit = { wsie: (r.miejscowosci || []).join(", "), powiat: r.powiat || "", notify: r.notify || "" }; }).catch(e => { OUT.msg = "Błąd: " + (e.message || e); }).finally(() => { OUT.busy = false; c.render(true); }); }
  const d = OUT.d, hd = `<div class="sec" id="s-out"><div class="ic ic-v">⚠</div>Planowane przerwy w dostawie prądu (PGE)</div>`;
  const hold = c.group(`🔋 Magazyn przy planowanej przerwie${tip(T.przerwa_box)}`, `<div class="g3"><div><label class="f">Przy planowanej przerwie trzymaj magazyn${tip(T.przerwa_trzymaj)}</label>${ntog(c, "number.ems_przerwa_trzymaj")}</div>
    <div><label class="f">Magazyn trzymany na${tip(T.przerwa_soc)}</label>${c.field("number.ems_przerwa_soc", "%")}</div></div>
    <div class="note">Od końca ostatniej taniej strefy przed przerwą do godziny po jej planowanym końcu magazyn nie schodzi poniżej tej wartości – dom ponad to bierze z sieci (w drogiej strefie po drogiej stawce), sprzedaży poniżej nie ma. Limity twarde (SOC min / max) bez zmian.</div>`, ["number.ems_przerwa_soc"]);
  if (!d) return `${hd}${hold}<div class="box"><div class="lab">${esc(OUT.msg || "Wczytuję…")}</div></div>`;
  const dt = x => new Date(x).toLocaleString("pl-PL", { weekday: "short", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" }), hm = x => new Date(x).toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" });
  const rows = (d.lista || []).map(e => `<tr><td class="hd">${e.typ === "awaria" ? "⚡ awaria" : "⚠ planowane"}</td><td>${dt(e.od)}–${hm(e.do)}</td><td>${esc(e.wies)}</td><td>${esc((e.ulice || []).join(", "))}</td></tr>`).join("");
  return `${hd}${hold}<div class="box"><div class="h"><span>📍 Obserwowane miejscowości${tip(T.przerwa_wsie)}</span><span class="lab">${esc(OUT.msg)}</span></div>
    <datalist id="out-svc">${(d.uslugi || []).map(x => `<option value="${esc(x)}">`).join("")}</datalist>
    <div class="g3"><div style="grid-column:1/-1"><label class="f">Miejscowości (po przecinku; z innego powiatu: „Siestrzeń (grodziski)”)</label><div class="inp"><input type="text" data-out="wsie" value="${esc(OUT.edit.wsie)}" style="width:100%"></div></div>
      <div><label class="f">Powiat (do rozróżnienia miejscowości o tej samej nazwie)</label><div class="inp"><input type="text" data-out="powiat" value="${esc(OUT.edit.powiat)}" style="width:100%"></div></div>
      <div><label class="f">Powiadomienia na telefon (puste = wszystkie telefony z aplikacją HA)</label><div class="inp"><input type="text" list="out-svc" data-out="notify" value="${esc(OUT.edit.notify)}" placeholder="notify.mobile_app_…" style="width:100%"></div></div></div>
    <div class="lab" style="margin-top:8px">Pobrano z PGE: <b>${d.pobrano ? new Date(d.pobrano).toLocaleString("pl-PL") : "jeszcze nie"}</b> · rozpoznane w TERYT: ${Object.keys(d.symbole || {}).length} z ${(d.miejscowosci || []).length}</div>
    ${d.blad ? `<div class="box err" style="margin:8px 0 0">⚠ ${esc(d.blad)}</div>` : ""}
    ${rows ? `<div style="overflow:auto;margin-top:8px"><table class="tbl"><tr><th>Rodzaj</th><th>Kiedy</th><th>Miejscowość</th><th>Ulice</th></tr>${rows}</table></div>` : `<div class="note">PGE nie podaje teraz żadnych wyłączeń dla tych miejscowości.</div>`}
    <div class="btns"><button class="btn" data-outrefresh>Odśwież</button><button class="btn pri" data-outsave>Zapisz</button></div></div>`;
}
export const title = "Ustawienia";
const PAIRS = [["Próg sprzedaży – tania (auto)", "prog_tania", "zł"], ["Próg sprzedaży – droga (auto)", "prog_droga", "zł"], ["Próg „za bezcen”", "prog_bezcen", "zł"],
  ["Mnożnik PV – słonecznie", "mn_slonecznie", "×"], ["Mnożnik PV – pochmurno", "mn_pochmurno", "×"], ["Mnożnik PV – deszcz", "mn_deszcz", "×"], ["Mnożnik PV – śnieg", "mn_snieg", "×"]];
// Rubryka „Planowanie energii – dokupienie pod sprzedaż”: [nazwa, klucz, jednostka, przelacznik?]
const ARB = [["Limit sprzedaży (z PV)", "limit_sprzedazy", "× PV"], ["Dzień bez PV – sprzedaż od", "los_min_wh", "Wh"], ["Dzień bez PV – sprzedaż do", "los_max_wh", "Wh"],
  ["Dokupienie pod sprzedaż", "arbitraz", "", 1], ["Sprzedaż w taniej strefie (noc)", "arbitraz_noc", "", 1], ["Min. zysk z dokupienia", "arbitraz_zysk", "zł/kWh"]];
const ARB1 = [["Sprawność ładowania", "number.ems_sprawnosc_ladowania", "%", "sprawnosc_ladowania"], ["Sprawność rozładowania", "number.ems_sprawnosc_rozladowania", "%", "sprawnosc_rozladowania"], ["Koszt zużycia baterii", "number.ems_koszt_cyklu_zl", "zł/kWh", "koszt_cyklu_zl"], ["Min. zysk ze sprzedaży", "number.ems_min_zysk_sprzedazy", "zł/kWh", "min_zysk_sprzedazy"],
  ["Cena rekordowa (RCE od)", "number.ems_prog_rekord", "zł", "prog_rekord"], ["Sprzedaż przy rekordzie – na drogie okno", "number.ems_rekord_kwh", "kWh", "rekord_kwh"]];
const EMS = [
  ["⏱ Odpytywanie i przeliczanie", [["Odczyt falownika co", "number.ems_interwal", "s", "interwal"], ["Przeliczanie planu co", "number.ems_plan_co_min", "min", "plan_co_min"], ["Zapis do falownika co", "number.ems_zapis_co_s", "s", "zapis_co_s"]]],
  ["🔋 Bateria i burza", [["Pojemność baterii", "number.ems_pojemnosc_wh", "Wh", "pojemnosc_wh"], ["Burza – zapas od (h przed)", "number.ems_burza_wyprzedzenie_h", "h", "burza_wyprzedzenie_h"]]],
  ["☀ Instalacja PV", [["Moc PV", "number.ems_pv_moc_w", "Wp", "pv_moc_w"], ["Sprawność instalacji", "number.ems_pv_sprawnosc", "%", "pv_sprawnosc"], ["Nachylenie paneli", "number.ems_pv_nachylenie", "°", "pv_nachylenie"], ["Azymut (0 = płd.)", "number.ems_pv_azymut", "°", "pv_azymut"]]],
  ["🏠 Prognoza zużycia i bilans", [["Współczynnik temp. (0 = auto)", "number.ems_wsp_temp", "kWh/°C", "wsp_temp"], ["Weekend od (piątek, godz.)", "number.ems_weekend_od_godz", "h", "weekend_od_godz"], ["Mnożnik depozytu", "number.ems_depozyt_mnoznik", "×", "depozyt_mnoznik"]]],
];
const raw = { unlocked: 0, addr: "", val: "" };
const arbMin = (c, z) => 0.61 / (num(c.hass, "number.ems_sprawnosc_ladowania", 93) / 100 * num(c.hass, "number.ems_sprawnosc_rozladowania", 93) / 100) + num(c.hass, "number.ems_koszt_cyklu_zl", 0.15) + num(c.hass, `number.ems_arbitraz_zysk_${z}`, 0.1);
// przelacznik na encji number 0/1 (parametry EMS sa liczbami)
const ntog = (c, id) => { const on = num(c.hass, id, 0) >= 0.5; return `<div class="sw" data-ntog="${id}" title="${esc(id)}"><div class="tg ${on ? "on" : ""}"></div>${on ? "Włączone" : "Wyłączone"}</div>`; };
function pmaxBox(c) {
  const p = S(c.hass, "sensor.ems_plan")?.attributes?.pmax_zakupu, bs = c.rid ? c.rid("binary_sensor.ecobss_pmax_zakupu", "Pmax zakupu") : "binary_sensor.ecobss_pmax_zakupu", nm = c.rid ? c.rid("number.ecobss_moc_szczytowa_sieci", "Moc szczytowa sieci") : "number.ecobss_moc_szczytowa_sieci";
  const swId = c.rid ? c.rid("switch.ecobss_pmax_zakupu", "Pmax zakupu") : "switch.ecobss_pmax_zakupu", hasSw = !!S(c.hass, swId);
  const b = S(c.hass, bs) || S(c.hass, swId), on = b ? b.state === "on" : p?.wlaczony;
  const st = on == null ? "nieodczytany" : on ? `<b>☑ zaznaczony</b>` : `<b>☐ odznaczony</b>`;
  return c.group(`⚡ Pmax zakupu – limit poboru z sieci${tip({ co: "Grid Peak Shaving – rejestr 278 (bit 4) i „Moc szczytowa sieci” (291).", jak: "Od YAML v5.7 (zapis 10H). EMS (algorytm i ręczne): odznaczony TYLKO przy sprzedaży, w każdym innym trybie (kupno, trzymanie, autokonsumpcja – pobór z sieci) zaznaczony. Ręczna zmiana zostanie nadpisana przy następnej zmianie trybu. Limit (291) tutaj." })}`,
    `<div class="g3"><div><label class="f">Pmax zakupu${hasSw ? "" : " (tylko odczyt – YAML v5.7 da przełącznik)"}</label><div style="padding:8px 0">${hasSw ? c.sw(swId, "Zaznaczony") : st}${!b && p?.r278 ? ` <span class="lab">(278 = ${esc(p.r278)})</span>` : ""}</div></div>
      <div><label class="f">Moc szczytowa sieci (limit)</label>${c.field(nm, "W")}</div></div>${p?.ostrzezenie ? `<div class="box err" style="margin:8px 0 0">⚠ ${esc(p.ostrzezenie)}</div>` : ""}`, [nm]);
}
export function render(c) {
  const winter = !c.zone.summer, d = c.dev;
  const f = (id, u, o) => c.field(id, u, o);
  const ems = `<div class="sec" id="s-ems"><div class="ic ic-v">🤖</div>Część EMS</div>
    ${c.group(`🔁 Przeliczniki lato / zima`, `<div style="overflow:auto"><table class="tbl rt"><tr><th>Parametr</th><th>☀ Lato (1.04–30.09)${winter ? "" : ' <span class="pill g">aktywne</span>'}</th><th>❄ Zima (1.10–31.03)${winter ? ' <span class="pill g">aktywne</span>' : ""}</th></tr>
      ${PAIRS.map(([n, k, u]) => `<tr><td class="hd">${n}${tip(T[k])}</td><td data-l="☀ Lato">${f(`number.ems_${k}_lato`, u, { act: !winter })}</td><td data-l="❄ Zima">${f(`number.ems_${k}_zima`, u, { act: winter })}</td></tr>`).join("")}</table></div>`,
      PAIRS.flatMap(([, k]) => [`number.ems_${k}_lato`, `number.ems_${k}_zima`]))}
    ${c.group(`⚡ Planowanie energii – dokupienie pod sprzedaż${tip(T.arbitraz_box)}`, `<div style="overflow:auto"><table class="tbl rt"><tr><th>Parametr</th><th>☀ Lato${winter ? "" : ' <span class="pill g">aktywne</span>'}</th><th>❄ Zima${winter ? ' <span class="pill g">aktywne</span>' : ""}</th></tr>
      ${ARB.map(([n, k, u, sw]) => `<tr><td class="hd">${n}${tip(T[k])}</td>${["lato", "zima"].map(z => `<td data-l="${z === "lato" ? "☀ Lato" : "❄ Zima"}">${sw ? ntog(c, `number.ems_${k}_${z}`) : f(`number.ems_${k}_${z}`, u, { act: (z === "zima") === winter })}</td>`).join("")}</tr>`).join("")}</table></div>
      <div class="g3" style="margin-top:12px">${ARB1.map(([n, id, u, k]) => `<div><label class="f">${n}${tip(T[k])}</label>${f(id, u)}</div>`).join("")}</div>
      <div class="note">Opłaca się, gdy RCE × ${fmt(num(c.hass, "number.ems_depozyt_mnoznik", 1.23), 2)} ≥ ${fmt(arbMin(c, winter ? "zima" : "lato"), 2, "zł")} (tania G12 0,61 / (sprawność ładowania × rozładowania) + zużycie + min. zysk) → próg RCE teraz ≈ <b>${fmt(arbMin(c, winter ? "zima" : "lato") / num(c.hass, "number.ems_depozyt_mnoznik", 1.23), 2, "zł")}</b>.</div>`,
      ARB.filter(x => !x[3]).flatMap(([, k]) => [`number.ems_${k}_lato`, `number.ems_${k}_zima`]).concat(ARB1.map(x => x[1])))}
    <div class="g2">${EMS.map(([t, fs]) => c.group(t, `<div class="g3">${fs.map(([n, id, u, k]) => `<div><label class="f">${n}${tip(T[k])}</label>${f(id, u)}</div>`).join("")}</div>`, fs.map(x => x[1]))).join("")}</div>`;
  const lim = [["Max prąd ładowania baterii", `number.${d}_limit_twardy_max_prad_ladowania_baterii`, "A"], ["Max prąd rozładowania baterii", `number.${d}_limit_twardy_max_prad_rozladowania_baterii`, "A"],
    ["Prąd ładowania z sieci", `number.${d}_limit_twardy_prad_ladowania_z_sieci`, "A"], ["Max moc sprzedaży", `number.${d}_limit_twardy_max_moc_sprzedazy`, "W"],
    ["SOC minimalny", "number.ems_soc_min", "%", "soc_min"], ["SOC przy burzy", "number.ems_soc_burza", "%", "soc_burza"], ["SOC maksymalny", "number.ems_soc_max", "%", "soc_max"], ["Łagodne ładowanie z sieci", "number.ems_ladowanie_lagodne_c", "C", "ladowanie_lagodne_c"], ["Koniec ładowania przed końcem taniej strefy", "number.ems_ladowanie_zapas_min", "min", "ladowanie_zapas_min"], ["Noc: wolne ładowanie", "number.ems_ladowanie_noc_c", "C", "ladowanie_noc_c"], ["Noc: pierwszy próg SOC (od 22:00)", "number.ems_ladowanie_noc_soc_1", "%", "ladowanie_noc_soc_1"], ["Noc: drugi próg SOC", "number.ems_ladowanie_noc_soc_2", "%", "ladowanie_noc_soc_2"], ["Noc: drugi próg na godzinę (HHMM)", "number.ems_ladowanie_noc_soc_2_godz", "", "ladowanie_noc_soc_2_godz"], ["Noc: zapas czasu przy przyspieszaniu", "number.ems_ladowanie_noc_zapas_proc", "%", "ladowanie_noc_zapas_proc"], ["Najkrótszy punkt TOU", "number.ems_tou_min_blok_min", "min", "tou_min_blok_min"], ["Max pobór z sieci (przyłącze)", "number.ems_max_pobor_w", "W", "max_pobor_w"]];
  const limits = `<div class="sec" id="s-lim"><div class="ic ic-r">🔒</div>Limity twarde${tip(T.limity)}</div>
    ${c.group("🔒 Nie do ruszenia przez algorytm", `<div class="g3">${lim.map(([n, id, u, k]) => `<div><label class="f">🔒 ${n}${tip(T[k])}</label>${f(id, u, { lock: 1 })}</div>`).join("")}</div>`, lim.map(x => x[1]), "lock")}`;
  const NM = { ostatni_odczyt_pomiarow: "Ostatni odczyt pomiarow", ostatni_odczyt_ustawien: "Ostatni odczyt ustawien", ostatni_zapis: "Ostatni zapis", licznik_odczytow: "Licznik odczytow" };
  const st = k => S(c.hass, c.rid(`sensor.${d}_${k}`, NM[k]))?.state, ok = v => v && !["unknown", "unavailable"].includes(v);
  const miss = GROUPS.flatMap(g => g.fields).filter(x => x.t !== "b" && !S(c.hass, c.rid(x.id.replace("ecobss", d), x.l))).map(x => x.id.replace("ecobss", d));
  const status = `<div class="box" style="margin:0 0 12px"><div class="ctrl" style="gap:16px;flex-wrap:wrap">
    <span>📥 Pomiary: <b>${ok(st("ostatni_odczyt_pomiarow")) ? st("ostatni_odczyt_pomiarow") : "–"}</b></span>
    <span>📥 Ustawienia: <b>${ok(st("ostatni_odczyt_ustawien")) ? st("ostatni_odczyt_ustawien") : "–"}</b></span>
    <span>📤 Ostatni zapis: <b>${ok(st("ostatni_zapis")) ? esc(st("ostatni_zapis")) : "–"}</b></span>
    <span class="lab">licznik cykli ${ok(st("licznik_odczytow")) ? st("licznik_odczytow") : "–"}</span></div>
    ${ok(st("ostatni_odczyt_ustawien")) ? "" : `<div class="note">Brak potwierdzeń odczytu – wgraj datalogger ecobss.yaml v5.3.</div>`}
    ${miss.length ? `<div class="note">Brak w HA ${miss.length} encji: <code>${miss.slice(0, 8).map(esc).join(", ")}${miss.length > 8 ? ", …" : ""}</code> – sprawdź Ustawienia → Urządzenia → EcoBss (wyłączone?).</div>` : ""}</div>`;
  const inv = `<div class="sec" id="s-inv"><div class="ic ic-b">🔌</div>Część Inwerter</div>${status}
    <div class="g2">${GROUPS.map(g => c.group(g.title.replace("Siec", "Sieć"), `<div class="g3">${g.fields.map(x => {
      const id = c.rid(x.id.replace("ecobss", d), x.l), rr = x.r ? `<span class="lab" style="margin-left:auto">rej. ${x.r}</span>` : "";
      const ti = tip(INV[x.id.split(".")[1].replace(/^ecobss_/, "")]);
      if (x.t === "n") return `<div><label class="f">${x.lock ? "🔒 " : ""}${esc(x.l)}${ti}${rr}</label>${f(id, x.u, { lock: x.lock })}</div>`;
      if (x.t === "s") return `<div><label class="f">${esc(x.l)}${ti}${rr}</label>${c.sw(id, "")}</div>`;
      if (x.t === "o") return `<div><label class="f">${esc(x.l)}${ti}${rr}</label>${c.sel(id)}</div>`;
      if (x.t === "b") return `<div><label class="f">Czas falownika${ti}</label><button class="btn pri" data-svc="button.press" data-ent="${id}">${esc(x.l)}</button></div>`;
      return ""; }).join("")}</div>`, g.fields.filter(x => x.t !== "b").map(x => c.rid(x.id.replace("ecobss", d), x.l)))).join("")}</div>`;
  const on = raw.unlocked > Date.now(), res = S(c.hass, `sensor.${d}_surowy_odczyt`)?.state;
  const rawbox = `<div class="box ${on ? "warn" : ""}"><div class="h"><span>🧪 Surowy rejestr Modbus${tip(T.raw)}</span>
      <button class="btn ${on ? "off" : ""}" data-unlock>${on ? `🔓 Odblokowane (${Math.ceil((raw.unlocked - Date.now()) / 60000)} min) – zablokuj` : "🔒 Odblokuj"}</button></div>
    ${on ? `<div class="ctrl"><div class="raw"><label class="f">Adres (dziesiętnie)</label><div class="inp w140"><input data-raw="addr" value="${esc(raw.addr)}" inputmode="numeric"></div></div>
      <div class="raw"><label class="f">Wartość (0–65535)</label><div class="inp w140"><input data-raw="val" value="${esc(raw.val)}" inputmode="numeric"></div></div>
      <button class="btn" data-rawread style="align-self:flex-end">Odczytaj</button><button class="btn off" data-rawwrite style="align-self:flex-end">Zapisz do falownika</button>
      <span class="pill b" style="align-self:flex-end">Wynik: ${esc(res || "–")}</span></div>
      <p class="note">Każdy surowy zapis jest logowany w ESP i w Diagnostyce. Blokada wraca sama po 5 min.</p>` : `<p class="note">Zablokowane. Wszystkie znane rejestry mają swoje pola wyżej.</p>`}</div>`;
  return `<div class="anchor"><button class="btn" data-go="s-tou">🗓 Harmonogram</button><button class="btn" data-go="s-ems">🤖 EMS</button><button class="btn" data-go="s-out">⚠ Przerwy PGE</button><button class="btn" data-go="s-src">📚 Historia</button><button class="btn" data-go="s-pge">🧾 PGE</button><button class="btn" data-go="s-lim">🔒 Limity</button><button class="btn" data-go="s-inv">🔌 Inwerter</button></div><div id="s-tou">${tou(c)}</div>${ems}${outBox(c)}${srcBox(c)}${pgeBox(c)}${limits}${pmaxBox(c)}${inv}${rawbox}`;
}
export function bind(c, r) {
  r.querySelectorAll("[data-pge]").forEach(el => { el.onfocus = () => { c._hold = true; }; el.onblur = () => { c._hold = false; }; el.onchange = () => { PGE.edit[el.dataset.pge] = el.value.trim(); }; });
  r.querySelectorAll("[data-pgeflag]").forEach(el => { el.onchange = () => { PGE.edit[el.dataset.pgeflag] = el.checked; }; });
  r.querySelector("[data-pgesave]")?.addEventListener("click", async () => {
    r.querySelectorAll("[data-pge]").forEach(el => { PGE.edit[el.dataset.pge] = el.value.trim(); });
    PGE.msg = "Zapisuję…"; c.render(true);
    try { await c.hass.callApi("POST", "ems/pge", { ustawienia: PGE.edit }); PGE.msg = "✔ Zapisano – rozliczenie przeliczone"; PGE.d = null; }
    catch (e) { PGE.msg = "❌ " + (e.body?.message || e.message || e); }
    c.render(true);
  });
  r.querySelectorAll("[data-src]").forEach(el => { el.onfocus = () => { c._hold = true; }; el.onblur = () => { c._hold = false; }; el.onchange = () => { SRC.edit[el.dataset.src] = el.value.trim(); }; });
  r.querySelectorAll("[data-dev]").forEach(el => { el.onfocus = () => { c._hold = true; }; el.onblur = () => { c._hold = false; }; el.oninput = () => { SRC.dev[+el.dataset.dev][el.dataset.k] = el.value.trim(); }; });
  r.querySelectorAll("[data-obec]").forEach(el => el.onchange = () => { SRC.obec = [...r.querySelectorAll("[data-obec]")].filter(x => x.checked).map(x => x.dataset.obec); });
  r.querySelector("[data-devadd]")?.addEventListener("click", () => { SRC.dev.push({ nazwa: "", moc: "", kwh: "", ikona: "🔌" }); c.render(true); });
  r.querySelectorAll("[data-devdel]").forEach(b => b.onclick = () => { SRC.dev.splice(+b.dataset.devdel, 1); c.render(true); });
  r.querySelector("[data-srcsave]")?.addEventListener("click", async () => {
    r.querySelectorAll("[data-src]").forEach(el => { SRC.edit[el.dataset.src] = el.value.trim(); });
    r.querySelectorAll("[data-dev]").forEach(el => { SRC.dev[+el.dataset.dev][el.dataset.k] = el.value.trim(); });
    SRC.obec = [...r.querySelectorAll("[data-obec]")].filter(el => el.checked).map(el => el.dataset.obec);
    SRC.msg = "Zapisuję…"; c.render(true);
    try { await c.hass.callApi("POST", "ems/zrodla", { encje: SRC.edit, urzadzenia: SRC.dev, obecnosc: SRC.obec }); SRC.msg = "✅ Zapisano – EMS przelicza historię"; SRC.d = null; }
    catch (e) { SRC.msg = "❌ " + (e.message || e); }
    c.render(true);
  });
  r.querySelectorAll("[data-out]").forEach(el => { el.onfocus = () => { c._hold = true; }; el.onblur = () => { c._hold = false; }; el.oninput = () => { OUT.edit[el.dataset.out] = el.value; }; });
  const outPost = async body => {
    OUT.msg = "Pobieram z PGE…"; c.render(true);
    try { const d = await c.hass.callApi("POST", "ems/przerwy", body); OUT.d = d; OUT.edit = { wsie: (d.miejscowosci || []).join(", "), powiat: d.powiat || "", notify: d.notify || "" }; OUT.msg = d.blad ? "⚠ zapisano, ale PGE zgłasza błąd" : "✅ Zapisano – lista pobrana z PGE"; }
    catch (e) { OUT.msg = "❌ " + (e.body?.message || e.message || e); }
    c.render(true);
  };
  r.querySelector("[data-outsave]")?.addEventListener("click", () => outPost({ wsie: OUT.edit.wsie.split(",").map(x => x.trim()).filter(Boolean), powiat: OUT.edit.powiat.trim(), notify: OUT.edit.notify.trim() }));
  r.querySelector("[data-outrefresh]")?.addEventListener("click", () => outPost({}));
  r.querySelectorAll("[data-ntog]").forEach(el => el.onclick = () => { const id = el.dataset.ntog; c.zapisz([{ entity_id: id, value: num(c.hass, id, 0) >= 0.5 ? 0 : 1 }]); });
  r.querySelectorAll("[data-go]").forEach(b => b.onclick = () => r.getElementById(b.dataset.go)?.scrollIntoView({ behavior: "smooth" }));
  r.querySelector("[data-unlock]")?.addEventListener("click", () => { raw.unlocked = raw.unlocked > Date.now() ? 0 : Date.now() + 300000; c.log(`Surowy rejestr ${raw.unlocked ? "ODBLOKOWANY" : "zablokowany"}`); c.render(true); });
  r.querySelectorAll("[data-raw]").forEach(i => { i.oninput = () => { raw[i.dataset.raw] = i.value; }; i.onfocus = () => { c._hold = true; }; i.onblur = () => { c._hold = false; }; });
  const svc = n => `${c.dev.replace(/-/g, "_")}_${n}`;
  r.querySelector("[data-rawread]")?.addEventListener("click", () => { const a = parseInt(raw.addr); if (isNaN(a)) return; c.call("esphome", svc("raw_read"), { address: a }); c.log(`Surowy odczyt rejestru ${a}`); });
  r.querySelector("[data-rawwrite]")?.addEventListener("click", () => {
    const a = parseInt(raw.addr), v = parseInt(raw.val);
    if (isNaN(a) || isNaN(v) || v < 0 || v > 65535) return;
    if (!confirm(`Zapisać do falownika rejestr ${a} = ${v} (0x${v.toString(16).toUpperCase().padStart(4, "0")})?\n\nBłędny zapis może zmienić ważne ustawienie falownika.`)) return;
    c.call("esphome", svc("raw_write"), { address: a, value: v }); c.log(`SUROWY ZAPIS rejestr ${a} = ${v}`);
  });
}
