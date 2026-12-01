"""DEAL SCANNER ENGINE — annonces actives (obtenues légalement) comparées aux ventes confirmées.

Chaque opportunité porte ses justificatifs : échantillon, période, sources, calcul du bénéfice.
"""
from __future__ import annotations

from datetime import date, timedelta

import pandas as pd

from .demand import FRESH_DAYS
from .pricing import buy_cost, resale_costs


def scan_deals(niche: dict, obs: pd.DataFrame, s: dict, now: date) -> list[dict]:
    """niche : résultat analysé (marché de référence) ; obs : observations de la niche, tous marchés."""
    p, d = niche["pricing"], niche["demand"]
    prudent, mb = p["resale_prudent"], p["max_buy"]
    if prudent is None or mb is None or niche["demand"]["sold90"] < s["min_sales"]:
        return []
    act = obs[(obs["status"] == "active") & (obs["observed_at"] > now - timedelta(days=FRESH_DAYS)) & (obs["currency"] == s["currency"])]
    out = []
    for _, o in act.iterrows():
        price = float(o["price"])
        risky_low = d["median_price"] is not None and price < s["risk_low_ratio"] * d["median_price"]
        if price > mb and not risky_low:
            continue
        cross = o["country"] != s["home_market"]
        net = prudent - buy_cost(price, s) - resale_costs(prudent, s)
        risks = []
        if risky_low:
            risks.append(f"Prix {round(price / d['median_price'] * 100)} % du médian vendu : vérifier authenticité, état et vendeur")
        if cross:
            risks.append("Achat à l'étranger : port international et délais non inclus")
        if niche["confidence"] < 40:
            risks.append(f"Confiance statistique faible ({niche['confidence']} %)")
        if p["unsold_risk"] == "élevé":
            risks.append("Risque d'invendu élevé dans cette niche")
        out.append({
            "observation_id": o["id"],
            "product": o["product"],
            "brand": o["brand"],
            "size": o["size"],
            "condition": o["condition"],
            "country": o["country"],
            "platform": o["platform"],
            "url": o["url"],
            "listed_price": round(price, 2),
            "observed_at": o["observed_at"].isoformat(),
            "niche_id": niche["id"],
            "niche_label": niche["label"],
            "niche_score": niche["score"],
            "resale_prudent": prudent,
            "max_buy": mb,
            "estimated_profit": round(net, 2),
            "risk": "élevé" if risky_low or len(risks) >= 2 else "modéré" if risks else "faible",
            "risks": risks,
            "evidence": f"{d['sold90']} ventes confirmées (90 j) du {d['coverage_from']} au {d['coverage_to']} · sources : {', '.join(d['sources'])}",
            "source": o["source_name"],
            "is_demo": bool(o["is_demo"]),
        })
    return out


def country_gaps(markets: dict[str, dict], prudent: float | None) -> list[dict]:
    """Écarts entre pays : prix d'achat observés ailleurs vs revente prudente sur le marché de référence.
    markets : statistiques de demande par pays (marché de référence inclus), déjà calculées."""
    rows = []
    for c, m in markets.items():
        if not m["sold90"] and not m["active"]:
            continue
        buy = m["active_q1"] if m["active"] >= 3 else m["q1_price"] if m["sold90"] >= 3 else None
        rows.append({
            "country": c,
            "sold90": m["sold90"],
            "sold_median": m["median_price"],
            "active": m["active"],
            "active_q1": m["active_q1"],
            "gap_vs_home": round(prudent - buy, 2) if prudent is not None and buy is not None else None,
        })
    return sorted(rows, key=lambda r: -(r["gap_vs_home"] if r["gap_vs_home"] is not None else -1e9))
