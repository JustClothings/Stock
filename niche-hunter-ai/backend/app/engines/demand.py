"""DEMAND ANALYSIS ENGINE — statistiques mesurées sur les observations.

Seules les lignes `sold_confirmed` sont des ventes. Disparitions, suppressions et estimations sont comptées à part.
"""
from __future__ import annotations

from datetime import date, timedelta

import numpy as np
import pandas as pd

FRESH_DAYS = 14  # une annonce active n'est « disponible » que si elle a été vue récemment


def _r(x: float | None, n: int = 2) -> float | None:
    return None if x is None or pd.isna(x) else round(float(x), n)


def window(df: pd.DataFrame, now: date, days: int, end_days: int = 0) -> pd.DataFrame:
    lo, hi = now - timedelta(days=days), now - timedelta(days=end_days)
    return df[(df["observed_at"] > lo) & (df["observed_at"] <= hi)]


def _ord(col: pd.Series) -> np.ndarray:
    return np.array([d.toordinal() if d is not None and not (isinstance(d, float) and np.isnan(d)) else np.nan for d in col], dtype=float)


def demand_stats(df: pd.DataFrame, now: date) -> dict:
    """df : observations d'une niche sur UN marché. Calcul vectorisé (numpy) : âge en jours de chaque observation."""
    n0 = now.toordinal()
    age = n0 - _ord(df["observed_at"]) if len(df) else np.array([])
    listed = _ord(df["listed_at"]) if len(df) else np.array([])
    st = df["status"].to_numpy() if len(df) else np.array([])
    price = df["price"].to_numpy(dtype=float) if len(df) else np.array([])
    ver = df["verification"].to_numpy() if len(df) else np.array([])
    sold = st == "sold_confirmed"

    def win(mask: np.ndarray, days: int, end: int = 0) -> np.ndarray:
        return mask & (age < days) & (age >= end)

    s7, s30, s90, prev30 = win(sold, 7), win(sold, 30), win(sold, 90), win(sold, 60, 30)
    p90 = price[s90]
    act = (st == "active") & (age < FRESH_DAYS) & (age >= 0)
    alld = np.concatenate([n0 - age, listed[~np.isnan(listed)]]) if len(df) else np.array([])
    cov_from = date.fromordinal(int(alld.min())) if len(alld) else None
    cov_to = date.fromordinal(int(alld.max())) if len(alld) else None
    coverage_days = (cov_to - cov_from).days + 1 if cov_from else 0

    weeks = [int(win(sold, 7 * (w + 1), 7 * w).sum()) for w in range(12)]
    covered_weeks = min(12, max(0, coverage_days // 7)) if cov_from and cov_from <= now else 0
    regularity = _r(sum(1 for c in weeks[:covered_weeks] if c > 0) / covered_weeks) if covered_weeks >= 4 else None

    can_trend = cov_from is not None and cov_from <= now - timedelta(days=60)
    a, b = int(s30.sum()), int(prev30.sum())
    trend = _r((a - b) / max(b, 1)) if can_trend and a + b >= 4 else None
    older = price[win(sold, 90, 30)]
    price_evolution = _r((np.median(price[s30]) - np.median(older)) / np.median(older) * 100, 1) if a >= 3 and len(older) >= 3 else None

    tts = (n0 - age[s90]) - listed[s90]
    tts = tts[~np.isnan(tts) & (tts >= 0)]
    pa = price[act]
    q = lambda x, k: _r(float(np.quantile(x, k))) if len(x) else None  # noqa: E731
    return {
        "sold7": int(s7.sum()),
        "sold30": a,
        "sold90": int(s90.sum()),
        "sold_total": int(sold.sum()),
        "median_price": q(p90, 0.5),
        "mean_price": _r(float(p90.mean())) if len(p90) else None,
        "q1_price": q(p90, 0.25),
        "q3_price": q(p90, 0.75),
        "min_price": _r(float(p90.min())) if len(p90) else None,
        "max_price": _r(float(p90.max())) if len(p90) else None,
        "price_evolution_pct": price_evolution,
        "regularity": regularity,
        "weekly_sales": weeks[::-1],
        "median_days_to_sell": _r(float(np.median(tts)), 1) if len(tts) else None,
        "days_to_sell_n": int(len(tts)),
        "active": int(act.sum()),
        "active_measured": bool((st == "active").any()) if len(st) else False,
        "active_q1": q(pa, 0.25),
        "active_median": q(pa, 0.5),
        "sales_to_active": _r(a / int(act.sum())) if act.any() else None,
        "trend": trend,
        "disappeared30": int(win(st == "disappeared", 30).sum()) if len(st) else 0,
        "deleted30": int(win(st == "deleted", 30).sum()) if len(st) else 0,
        "estimated90": int(win(st == "estimated", 90).sum()) if len(st) else 0,
        "verified_share": _r(float((ver[sold] == "verified").mean())) if sold.any() else None,
        "coverage_from": cov_from.isoformat() if cov_from else None,
        "coverage_to": cov_to.isoformat() if cov_to else None,
        "coverage_days": int(coverage_days),
        "sources": sorted(df["source_name"].unique().tolist()) if "source_name" in df and len(df) else [],
        "demo_share": _r(float(df["is_demo"].mean())) if len(df) else 0,
    }
