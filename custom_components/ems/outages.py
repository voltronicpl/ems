"""v0.6.69: planowane wylaczenia i awarie PGE Dystrybucja dla wybranych miejscowosci (domyslnie Rozalin + wsie graniczace).

Zrodlo: publiczne API, z ktorego czyta strona pgedystrybucja.pl/wylaczenia:
  - falcon.gkpge.pl/public/teryt-city?cityName=...   -> symbol TERYT miejscowosci (citySym), raz, potem z pamieci,
  - power-outage.gkpge.pl/api/power-outage?type=teryt&citySym=...  -> wylaczenia (type 2 = planowane, 1 = awaria).
EMS pokazuje tylko to, co PGE opublikuje. Brak wpisu w PGE = brak komunikatu.

Uzycie:
  - sensor.ems_przerwa_planowana (stan = start najblizszej planowanej, atrybuty: lista, trzymanie, blad),
  - binary_sensor.ems_awaria_pge (on = trwa awaria wg PGE),
  - planner: okna (start, koniec) planowanych przerw -> podloga SOC `przerwa_soc` (parametr `przerwa_trzymaj`),
  - powiadomienia: na 24 h przed i przy starcie (persistent_notification + notify.mobile_app_* albo wskazana usluga).
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from .diag import get_logger

LOG = get_logger("przerwy")
WAW = ZoneInfo("Europe/Warsaw")
API = "https://power-outage.gkpge.pl/api/power-outage"
FALCON = "https://falcon.gkpge.pl/public"
HEADERS = {"Accept": "application/json, text/plain, */*", "User-Agent": "HomeAssistant-EMS (+https://github.com/voltronicpl/ems)"}
# v0.6.70: tylko obreby graniczace z Rozalinem (ewidencja gruntow): Mlochow, Kostowiec, Urzut + Siestrzen (gm. Zabia Wola, pow. grodziski)
DEFAULT_WSIE = ["Rozalin", "Młochów", "Kostowiec", "Urzut", "Siestrzeń (grodziski)"]
OLD_WSIE = ["Rozalin", "Młochów", "Kostowiec", "Urzut", "Stara Wieś", "Krakowiany", "Wola Krakowiańska", "Parole", "Rusiec"]   # domyslna z v0.6.69
DEFAULT_POWIAT = "pruszkowski"
REFRESH = timedelta(minutes=14)        # odswiezanie razem z przeliczaniem planu (co 15 min)
AFTER = timedelta(hours=1)             # magazyn trzymany do godziny po planowanym koncu przerwy


def parse_dt(x) -> datetime | None:
    """PGE podaje czas lokalny (Polska) bez strefy."""
    if not x:
        return None
    try:
        dt = datetime.fromisoformat(str(x).replace("Z", "+00:00"))
    except ValueError:
        dt = None
        for fmt in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%d %H:%M", "%d.%m.%Y %H:%M"):
            try:
                dt = datetime.strptime(str(x), fmt)
                break
            except ValueError:
                continue
        if dt is None:
            return None
    return dt if dt.tzinfo else dt.replace(tzinfo=WAW)


def _kind(t) -> str:
    s = str(t).lower()
    return "awaria" if s in ("1", "1.0") or "awar" in s or "fail" in s or "emerg" in s else "planowane"


def rows(raw) -> list:
    """Lista wpisow z odpowiedzi API (rozne ksztalty: {items}, {content}, lista)."""
    if isinstance(raw, dict):
        raw = raw.get("items") or raw.get("content") or raw.get("data") or []
    return [r for r in raw if isinstance(r, dict)] if isinstance(raw, list) else []


def parse(raw, wies: str) -> list[dict]:
    """Wpisy API jednej miejscowosci -> [{typ, od, do, wies, ulice[], opis}] (od / do = datetime ze strefa)."""
    out = []
    for it in rows(raw):
        if it.get("revoked") is True or it.get("deleted") is True:
            continue
        od, do = parse_dt(it.get("startAt")), parse_dt(it.get("stopAt"))
        if not od:
            continue
        street = it.get("streetName") or ""
        nested = it.get("addresses") or it.get("streets") or []
        ulice = [street] if street else []
        for a in nested if isinstance(nested, list) else []:
            n = a.get("streetName") or a.get("name") if isinstance(a, dict) else a
            if n:
                ulice.append(str(n))
        out.append({"typ": _kind(it.get("type")), "od": od, "do": do or od + timedelta(hours=4), "wies": it.get("cityName") or wies,
                    "ulice": ulice, "opis": (it.get("description") or "").strip()})
    return out


def merge(items: list[dict]) -> list[dict]:
    """PGE daje osobny wpis na kazda ulice -> jeden wpis na (typ, od, do, wies) z lista ulic. Posortowane po starcie."""
    acc: dict = {}
    for it in items:
        k = (it["typ"], it["od"], it["do"], it["wies"])
        e = acc.setdefault(k, {**it, "ulice": []})
        for u in it["ulice"]:
            if u not in e["ulice"]:
                e["ulice"].append(u)
        if not e["opis"] and it["opis"]:
            e["opis"] = it["opis"]
    return sorted(acc.values(), key=lambda e: (e["od"], e["wies"]))


def windows(items: list[dict], now: datetime) -> list[tuple[datetime, datetime]]:
    """Okna (start, koniec) planowanych przerw, ktore jeszcze sie nie skonczyly (z godzina zapasu po koncu)."""
    return [(e["od"], e["do"]) for e in items if e["typ"] == "planowane" and e["do"] + AFTER > now]


def pick_city(cands, name: str, powiat: str) -> str | None:
    """Z odpowiedzi teryt-city wybiera symbol miejscowosci o tej nazwie w podanym powiecie."""
    cf = lambda s: str(s or "").casefold().strip()      # noqa: E731
    hit = [c for c in rows(cands) if cf(c.get("cityName")) == cf(name)]
    if powiat:
        hit = [c for c in hit if cf(powiat) in cf(c.get("countyName"))]
    return str(hit[0].get("citySym")) if hit and hit[0].get("citySym") is not None else None


def split_w(w: str, powiat: str) -> tuple[str, str]:
    """„Siestrzeń (grodziski)” -> („Siestrzeń”, „grodziski”); bez nawiasu -> powiat domyslny."""
    if w.endswith(")") and "(" in w:
        n, pw = w[:-1].rsplit("(", 1)
        return n.strip(), pw.strip()
    return w, powiat


def as_json(e: dict) -> dict:
    return {**e, "od": e["od"].isoformat(), "do": e["do"].isoformat()}


class Outages:
    def __init__(self, hass, entry_id: str) -> None:
        from homeassistant.helpers.storage import Store
        self.hass = hass
        self.store = Store(hass, 1, f"ems_przerwy_{entry_id}")
        self.wsie: list[str] = list(DEFAULT_WSIE)
        self.powiat = DEFAULT_POWIAT
        self.notify_svc = ""                  # puste = wszystkie notify.mobile_app_*
        self.sym: dict[str, str] = {}
        self.sent: list[str] = []
        self.items: list[dict] = []
        self.at: datetime | None = None
        self.error: str | None = None

    async def load(self) -> None:
        d = await self.store.async_load() or {}
        self.wsie = d.get("wsie") or list(DEFAULT_WSIE)
        self.powiat = d.get("powiat", DEFAULT_POWIAT)
        self.notify_svc = d.get("notify", "")
        self.sym = d.get("sym", {})
        self.sent = d.get("sent", [])
        if self.wsie == OLD_WSIE:              # nieruszana lista z v0.6.69 -> nowa domyslna (wlasna lista uzytkownika zostaje)
            self.wsie = list(DEFAULT_WSIE)
            self.sym = {k: v for k, v in self.sym.items() if k in self.wsie}
            LOG.info("Przerwy PGE: lista miejscowosci zmieniona na graniczace z Rozalinem: %s", ", ".join(self.wsie))
            self._save()

    def _save(self) -> None:
        self.store.async_delay_save(lambda: {"wsie": self.wsie, "powiat": self.powiat, "notify": self.notify_svc, "sym": self.sym, "sent": self.sent[-200:]}, 2)

    async def set_cfg(self, wsie, powiat, notify) -> None:
        if wsie is not None:
            new = [w.strip() for w in wsie if isinstance(w, str) and w.strip()]
            self.wsie = new or list(DEFAULT_WSIE)
        if powiat is not None and str(powiat).strip() != self.powiat:
            self.powiat = str(powiat).strip()
            self.sym = {}                     # inny powiat -> symbole od nowa
        if notify is not None:
            self.notify_svc = str(notify).strip()
        self.sym = {k: v for k, v in self.sym.items() if k in self.wsie}
        LOG.info("Przerwy PGE – ustawienia: %s (powiat %s), powiadomienia: %s", ", ".join(self.wsie), self.powiat or "-", self.notify_svc or "notify.mobile_app_*")
        self._save()
        await self.refresh(True)

    async def _get(self, url: str, params: dict):
        import aiohttp
        from homeassistant.helpers.aiohttp_client import async_get_clientsession
        async with async_get_clientsession(self.hass).get(url, params=params, headers=HEADERS, timeout=aiohttp.ClientTimeout(total=20)) as r:
            r.raise_for_status()
            return await r.json(content_type=None)

    async def refresh(self, force: bool = False) -> None:
        now = datetime.now(timezone.utc)
        if not force and self.at and now - self.at < REFRESH:
            return
        self.at = now
        got, errs = [], []
        for w in self.wsie:
            try:
                name, pw = split_w(w, self.powiat)
                if w not in self.sym:
                    sym = pick_city(await self._get(f"{FALCON}/teryt-city", {"cityName": name}), name, pw)
                    if not sym:
                        errs.append(f"{w}: nie ma takiej miejscowości w powiecie {pw or '?'} (TERYT)")
                        continue
                    self.sym[w] = sym
                    self._save()
                got += parse(await self._get(API, {"page": 0, "size": 500, "type": "teryt", "citySym": self.sym[w]}), name)
            except Exception as err:  # noqa: BLE001
                errs.append(f"{w}: {type(err).__name__}: {err}")
        if errs and not got and len(errs) == len(self.wsie):
            LOG.warning("PGE wylaczenia: brak danych (%s) – zostaje poprzednia lista", "; ".join(errs[:3]))
        else:
            self.items = [e for e in merge(got) if e["do"] + AFTER > now]
            plan = [e for e in self.items if e["typ"] == "planowane"]
            LOG.info("PGE wylaczenia: %d planowanych, %d awarii w %d miejscowosciach%s", len(plan), len(self.items) - len(plan), len(self.wsie),
                     "".join(f"; {e['od'].astimezone(WAW):%d.%m %H:%M}–{e['do'].astimezone(WAW):%H:%M} {e['wies']}" for e in plan[:5]))
        self.error = "; ".join(errs) or None

    # --- widoki dla encji / planera ---------------------------------------------------------------
    def planned(self, now: datetime | None = None) -> list[dict]:
        now = now or datetime.now(timezone.utc)
        return [e for e in self.items if e["typ"] == "planowane" and e["do"] > now]

    def faults(self, now: datetime | None = None) -> list[dict]:
        now = now or datetime.now(timezone.utc)
        return [e for e in self.items if e["typ"] == "awaria" and e["od"] <= now < e["do"]]

    def windows(self, now: datetime | None = None) -> list[tuple[datetime, datetime]]:
        return windows(self.items, now or datetime.now(timezone.utc))

    def attrs(self) -> dict:
        now = datetime.now(timezone.utc)
        return {"lista": [as_json(e) for e in self.items if e["do"] > now][:30], "miejscowosci": self.wsie, "powiat": self.powiat,
                "pobrano": self.at.isoformat() if self.at else None, "blad": self.error}

    # --- powiadomienia ----------------------------------------------------------------------------
    async def notify(self) -> None:
        now = datetime.now(timezone.utc)
        for e in self.planned(now):
            key = f"{e['od'].isoformat()}|{e['wies']}"
            left = e["od"] - now
            stage = "start" if left <= timedelta(0) else "24h" if left <= timedelta(hours=24) else None
            if not stage or f"{key}|{stage}" in self.sent:
                continue
            self.sent.append(f"{key}|{stage}")
            self._save()
            od, do = e["od"].astimezone(WAW), e["do"].astimezone(WAW)
            kiedy = "Trwa" if stage == "start" else ("Dziś" if od.date() == now.astimezone(WAW).date() else "Jutro")
            msg = f"{kiedy} {od:%H:%M}–{do:%H:%M} ({od:%d.%m}) planowane wyłączenie prądu w okolicy: {e['wies']}" + (f", ul. {', '.join(e['ulice'][:8])}" if e["ulice"] else "") + "."
            LOG.info("Powiadomienie (%s): %s", stage, msg)
            await self._send("EMS – planowane wyłączenie prądu", msg)

    async def _send(self, title: str, msg: str) -> None:
        try:
            await self.hass.services.async_call("persistent_notification", "create", {"title": title, "message": msg, "notification_id": f"ems_przerwa_{abs(hash(msg)) % 10**8}"}, blocking=False)
        except Exception as err:  # noqa: BLE001
            LOG.debug("persistent_notification: %s", err)
        if self.notify_svc:
            names = [self.notify_svc.split(".", 1)[-1]]
        else:
            names = [n for n in self.hass.services.async_services().get("notify", {}) if n.startswith("mobile_app_")]
        for n in names:
            try:
                await self.hass.services.async_call("notify", n, {"title": title, "message": msg}, blocking=False)
            except Exception as err:  # noqa: BLE001
                LOG.warning("Powiadomienie notify.%s nie wyszlo: %s", n, err)


def view():
    """Widok HTTP tworzony leniwie (testy bez Home Assistant importuja ten modul)."""
    from homeassistant.components.http import HomeAssistantView

    class OutagesView(HomeAssistantView):
        """GET /api/ems/przerwy -> ustawienia + lista; POST {wsie: [..], powiat, notify} -> zapis + pobranie + nowy plan."""

        url = "/api/ems/przerwy"
        name = "api:ems:przerwy"
        requires_auth = True

        def _eng(self, hass):
            e = [v for k, v in hass.data.get("ems", {}).items() if not k.startswith("_")]
            return e[0] if e else None

        def _out(self, eng) -> dict:
            o = eng.out
            return {**o.attrs(), "notify": o.notify_svc, "domyslne": DEFAULT_WSIE, "symbole": o.sym,
                    "uslugi": sorted(f"notify.{n}" for n in eng.hass.services.async_services().get("notify", {}))}

        async def get(self, request):
            eng = self._eng(request.app["hass"])
            if not eng:
                return self.json_message("EMS nie jest skonfigurowany", 404)
            return self.json(self._out(eng))

        async def post(self, request):
            hass = request.app["hass"]
            eng = self._eng(hass)
            if not eng:
                return self.json_message("EMS nie jest skonfigurowany", 404)
            b = await request.json()
            await eng.out.set_cfg(b.get("wsie"), b.get("powiat"), b.get("notify"))
            hass.async_create_task(eng.replan("zmiana ustawien przerw PGE"))
            return self.json(self._out(eng))

    return OutagesView
