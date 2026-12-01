"""Comparaisons : deux produits/niches, marques, catégories, pays ou périodes, avec les mêmes calculs."""
from __future__ import annotations

from datetime import date

import pandas as pd

from ..importer import norm
from .demand import demand_stats
from .pricing import price_hunter

DIMENSIONS = ("niche", "brand", "category", "country", "period")


def _period(v: str) -> tuple[date, date]:
    a, b = v.split(":")
    return date.fromisoformat(a), date.fromisoformat(b)


def subset(df: pd.DataFrame, dim: str, value: str, niche_index: dict[str, list[int]], home: str) -> tuple[pd.DataFrame, date | None]:
    if dim == "niche":
        return df.loc[niche_index.get(value, [])], None
    if dim == "brand":
        return df[df["brand"].map(norm) == norm(value)], None
    if dim == "category":
        return df[df["category"].map(norm) == norm(value)], None
    if dim == "country":
        return df[df["country"] == value.upper()], None
    if dim == "period":
        a, b = _period(value)
        return df[(df["observed_at"] >= a) & (df["observed_at"] <= b)], b
    raise ValueError(f"Dimension inconnue : {dim}")


def compare(df: pd.DataFrame, dim: str, values: list[str], s: dict, niche_index: dict[str, list[int]], now: date) -> list[dict]:
    out = []
    for v in values:
        sub, end = subset(df, dim, v, niche_index, s["home_market"])
        if dim not in ("country",):
            sub = sub[sub["country"] == s["home_market"]] if dim != "period" else sub[sub["country"] == s["home_market"]]
        sub = sub[sub["currency"] == s["currency"]]
        d = demand_stats(sub, end or now)
        out.append({"value": v, "observations": int(len(sub)), "demand": d, "pricing": price_hunter(d, s)})
    return out
