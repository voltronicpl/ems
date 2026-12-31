"""Filtr licznikow energii (v0.6.80): chwilowe zera i skoki, ktorych przylacze fizycznie by nie dalo.

Bez Home Assistant w srodku (czyste funkcje). Ten sam algorytm dla godzin jest w frontend/licznik.js.
"""
from __future__ import annotations

from datetime import datetime

MAX_KW = 30.0            # wiecej przylacze domu nie da
TOL_KWH = 1.0            # luz na zaokraglenia i rzadkie odczyty
DOBRY_H = 24.0           # tak dlugo pamietamy stan sprzed falszywego „nowego licznika”
NOWY_STAN_S = 900        # tyle trwa stabilny nowy stan, zanim uznamy wymiane / reset licznika


def limit(hours: float) -> float:
    return MAX_KW * max(hours, 0.0) + TOL_KWH


def _plausible(d: float, hours: float) -> bool:
    return 0 <= d <= limit(hours)


def krok(d: dict, key: str, val: float, now: datetime) -> tuple[float, datetime] | None:
    """Kolejny odczyt licznika na zywo; stan w d: last_<key>, last_<key>_time, kand_<key>, dobry_<key>.

    Zwraca (przyrost kWh, czas poprzedniego odczytu) albo None (pierwszy odczyt / odczyt podejrzany / nowy licznik).
    """
    old, ot = d.get(f"last_{key}"), d.get(f"last_{key}_time")
    prev = datetime.fromisoformat(ot) if ot else None

    def accept(v):
        d[f"last_{key}"], d[f"last_{key}_time"] = v, now.isoformat()
        d.pop(f"kand_{key}", None)

    if old is None or prev is None or prev > now:
        accept(val)
        return None
    if _plausible(val - old, (now - prev).total_seconds() / 3600):
        accept(val)
        return val - old, prev
    good = d.get(f"dobry_{key}")                       # stan sprzed falszywego „nowego licznika” (np. dlugie zero)
    if good:
        gt = datetime.fromisoformat(good["t"])
        gh = (now - gt).total_seconds() / 3600
        if gh > DOBRY_H:
            d.pop(f"dobry_{key}", None)
        elif _plausible(val - good["v"], gh):
            accept(val)
            d.pop(f"dobry_{key}", None)
            return val - good["v"], gt
    k = d.get(f"kand_{key}")
    if k and _plausible(val - k["v"], (now - datetime.fromisoformat(k["t"])).total_seconds() / 3600):
        k["v"], k["t"], k["n"] = val, now.isoformat(), k["n"] + 1
        t0 = datetime.fromisoformat(k["t0"])
        if k["n"] >= 3 and (now - t0).total_seconds() >= NOWY_STAN_S:
            d[f"dobry_{key}"] = {"v": old, "t": ot}
            delta = val - k["v0"]
            accept(val)
            return delta, t0
        return None
    d[f"kand_{key}"] = {"v0": val, "t0": now.isoformat(), "v": val, "t": now.isoformat(), "n": 1}
    return None


def popraw(rows: list[tuple[datetime, float | None, float | None]], staly: bool = True, dzien=None) -> dict[datetime, float]:
    """Wiersze statystyk godzinowych (poczatek godziny, change, state) -> {godzina: kWh} bez falszywych skokow.

    staly: licznik narastajacy bez kasowania (_lacznie) – wtedy przyrost = roznica stanow;
    dzien: funkcja godzina -> dzien dla licznikow dziennych (roznica stanow tylko w obrebie dnia).
    """
    out: list[float | None] = []
    for i, (t, c, s) in enumerate(rows):
        if c is None:
            out.append(None)
            continue
        ptr = rows[i - 1] if i else None
        gap = (t - ptr[0]).total_seconds() / 3600 if ptr else 1.0
        if ptr and s is not None and ptr[2] is not None and (staly or (dzien and dzien(t) == dzien(ptr[0]))) and _plausible(s - ptr[2], gap):
            out.append(s - ptr[2])
            continue
        if c <= limit(gap):
            out.append(max(c, 0.0))
            continue
        v = 0.0
        if s is not None:
            for k in range(i - 1, max(-1, i - 49), -1):          # ostatni dobry stan przed skokiem
                if rows[k][2] is not None and _plausible(s - rows[k][2], (t - rows[k][0]).total_seconds() / 3600):
                    v = max(0.0, s - rows[k][2] - sum(x or 0.0 for x in out[k + 1:]))
                    break
            else:
                v = c - s if _plausible(c - s, gap) else 0.0      # brak wczesniejszego stanu: czesc sprzed zera
        out.append(v)
    return {r[0]: v for r, v in zip(rows, out) if v is not None}
