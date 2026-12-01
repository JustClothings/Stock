"""PRICE HUNTER ENGINE — prix de revente prudent, prix d'achat maximum, marges, risque d'invendu.

Prix d'achat maximum = prix de revente prudent − frais − coûts supplémentaires − marge minimale souhaitée.
Les frais d'achat (protection acheteur) dépendant du prix d'achat, l'équation est résolue exactement :
  B·(1 + p) + fixe + port_achat ≤ R − frais_revente − préparation − port_vente − marge_min
"""
from __future__ import annotations


def _r(x: float | None) -> float | None:
    return None if x is None else round(x, 2)


def buy_cost(price: float, s: dict) -> float:
    return price * (1 + s["buyer_protection_pct"] / 100) + s["buyer_protection_fixed"] + s["buy_shipping"]


def resale_costs(resale: float, s: dict) -> float:
    return resale * s["resale_fee_pct"] / 100 + s["resale_fee_fixed"] + s["prep_cost"] + s["seller_shipping"]


def max_buy_price(resale_prudent: float | None, s: dict) -> float | None:
    if resale_prudent is None:
        return None
    room = resale_prudent - resale_costs(resale_prudent, s)
    k = 1 + s["buyer_protection_pct"] / 100
    by_amount = (room - s["min_margin_eur"] - s["buyer_protection_fixed"] - s["buy_shipping"]) / k
    by_pct = (room / (1 + s["min_margin_pct"] / 100) - s["buyer_protection_fixed"] - s["buy_shipping"]) / k
    b = min(by_amount, by_pct)
    return max(0.0, int(b * 2) / 2)  # arrondi au 0,50 € inférieur


def profit_at(buy_price: float, resale: float, s: dict) -> dict:
    cost = buy_cost(buy_price, s)
    fees = resale_costs(resale, s)
    net = resale - cost - fees
    return {"buy_cost": _r(cost), "fees": _r(fees + (cost - buy_price - s["buy_shipping"])), "net": _r(net), "net_margin_pct": _r(net / cost * 100) if cost > 0 else None}


def unsold_risk(d: dict) -> tuple[str, list[str]]:
    """Risque d'invendu à partir de mesures observées ; « inconnu » si les mesures manquent."""
    why: list[str] = []
    pts = 0
    measured = 0
    if d["sales_to_active"] is not None:
        measured += 1
        if d["sales_to_active"] < 0.25:
            pts += 2
            why.append(f"{d['active']} annonces actives pour {d['sold30']} ventes/30 j")
        elif d["sales_to_active"] < 0.6:
            pts += 1
    if d["median_days_to_sell"] is not None:
        measured += 1
        if d["median_days_to_sell"] > 30:
            pts += 2
            why.append(f"délai médian de vente {d['median_days_to_sell']} j")
        elif d["median_days_to_sell"] > 14:
            pts += 1
    if d["regularity"] is not None:
        measured += 1
        if d["regularity"] < 0.4:
            pts += 1
            why.append("ventes irrégulières")
    if d["trend"] is not None and d["trend"] <= -0.3:
        pts += 1
        why.append(f"ventes en baisse ({round(d['trend'] * 100)} %)")
    if not measured:
        return "inconnu", ["offre, délai et régularité non mesurés"]
    return ("élevé" if pts >= 3 else "moyen" if pts >= 1 else "faible"), why


def price_hunter(d: dict, s: dict) -> dict:
    """d : sortie de demand_stats pour le marché de référence."""
    n = d["sold90"]
    prudent = d["q1_price"] if n >= 3 else None
    median = d["median_price"] if n >= 3 else None
    mb = max_buy_price(prudent, s)
    typical_buy = d["active_q1"] if d["active"] >= 5 else None
    at_typical = profit_at(typical_buy, prudent, s) if typical_buy is not None and prudent is not None else None
    risk, risk_why = unsold_risk(d)
    return {
        "resale_prudent": prudent,
        "resale_median": median,
        "max_buy": mb,
        "typical_buy": typical_buy,
        "gross_margin": _r(prudent - typical_buy) if at_typical else None,
        "net_margin": at_typical["net"] if at_typical else None,
        "net_margin_pct": at_typical["net_margin_pct"] if at_typical else None,
        "fees_estimate": at_typical["fees"] if at_typical else (_r(resale_costs(prudent, s)) if prudent else None),
        "unsold_risk": risk,
        "unsold_risk_why": risk_why,
        "profitability": "rentable" if at_typical and at_typical["net"] >= s["min_margin_eur"] else "marginale" if at_typical and at_typical["net"] > 0 else "non rentable" if at_typical else "non mesurée",
    }
