"""Score de rentabilité /100 (pondération du cahier des charges) et indice de confiance indépendant.

Une composante non mesurable vaut 0 et est signalée : le score ne suppose jamais une donnée absente.
"""
from __future__ import annotations

import math

PART_LABELS = {
    "volume": "Volume de ventes",
    "regularity": "Régularité",
    "margin": "Marge potentielle",
    "speed": "Vitesse de revente",
    "trend": "Évolution de la demande",
    "competition": "Concurrence",
    "data_quality": "Qualité des données",
}
CLASS_LABELS = {"prioritaire": "Niche prioritaire", "interessante": "Niche intéressante", "a_surveiller": "À surveiller", "peu_interessante": "Peu intéressante"}


def clamp(x: float, lo: float = 0.0, hi: float = 1.0) -> float:
    return max(lo, min(hi, x))


def score_niche(d: dict, p: dict, weights: dict, classes: dict) -> dict:
    missing: list[str] = []
    f: dict[str, float] = {}
    f["volume"] = clamp(math.log1p(d["sold30"]) / math.log1p(30))
    if d["regularity"] is None:
        missing.append("régularité (moins de 4 semaines couvertes)")
    f["regularity"] = d["regularity"] or 0.0
    if p["net_margin_pct"] is None:
        missing.append("marge (pas assez d'annonces actives pour un prix d'achat type)")
        f["margin"] = 0.0
    else:
        f["margin"] = 0.0 if p["net_margin"] <= 0 else clamp(0.6 * p["net_margin_pct"] / 100 + 0.4 * p["net_margin"] / 25)
    if d["median_days_to_sell"] is None:
        missing.append("vitesse de revente (date de mise en ligne absente)")
        f["speed"] = 0.0
    else:
        f["speed"] = clamp((math.log(60) - math.log(max(2.0, d["median_days_to_sell"]))) / (math.log(60) - math.log(2)))
    if d["trend"] is None and d["price_evolution_pct"] is None:
        missing.append("évolution de la demande (moins de 60 jours de données)")
        f["trend"] = 0.0
    else:
        t = d["trend"] if d["trend"] is not None else 0.0
        pe = (d["price_evolution_pct"] or 0.0) / 100
        f["trend"] = clamp((0.7 * t + 0.3 * pe + 0.2) / 0.7)
    if d["sales_to_active"] is None:
        missing.append("concurrence (annonces actives non mesurées)")
        f["competition"] = 0.0
    else:
        f["competition"] = clamp((math.log(max(0.05, d["sales_to_active"])) - math.log(0.1)) / (math.log(1.0) - math.log(0.1)))
    f["data_quality"] = clamp(0.5 * min(1, d["sold90"] / 50) + 0.25 * (d["verified_share"] or 0) + 0.25 * min(1, d["coverage_days"] / 90))

    parts = {k: round(weights[k] * f[k], 1) for k in PART_LABELS}
    total = sum(weights[k] for k in PART_LABELS) or 1
    score = round(sum(parts.values()) * 100 / total, 1)

    # confiance : taille d'échantillon × période couverte × part de ventes vérifiées ligne par ligne ou par la source
    conf = math.sqrt(min(1, d["sold90"] / 30)) * min(1, d["coverage_days"] / 60) * (0.6 + 0.4 * (d["verified_share"] or 0))
    confidence = round(100 * conf)
    klass = "prioritaire" if score >= classes["prioritaire"] else "interessante" if score >= classes["interessante"] else "a_surveiller" if score >= classes["a_surveiller"] else "peu_interessante"
    capped = ""
    # peu de ventes observées : jamais présentée comme une opportunité sûre
    if d["sold90"] < 10 and klass in ("prioritaire", "interessante"):
        klass, capped = "a_surveiller", "Moins de 10 ventes observées : classée « à surveiller » quel que soit le score"
    # pas rentable aux prix d'achat observés : jamais « prioritaire » ni « intéressante »
    elif p["net_margin"] is not None and p["net_margin"] <= 0 and klass in ("prioritaire", "interessante"):
        klass, capped = "a_surveiller", "Bénéfice négatif au prix d'achat type observé : classée « à surveiller » (n'acheter que sous le prix max)"
    elif p["max_buy"] is not None and p["max_buy"] <= 0 and klass != "peu_interessante":
        klass, capped = "peu_interessante", "Aucun prix d'achat ne laisse ta marge minimale : peu intéressante"
    return {"score": score, "parts": parts, "confidence": confidence, "klass": klass, "class_capped": capped, "missing": missing}


def eur(x: float | None) -> str:
    return "—" if x is None else f"{x:,.2f} €".replace(",", " ").replace(".", ",")


def explain(label: str, d: dict, p: dict, sc: dict) -> list[str]:
    """Justifications mesurables (aucune phrase sans chiffre observé derrière)."""
    out = [f"{d['sold30']} ventes confirmées sur 30 j ({d['sold90']} sur 90 j), prix médian {eur(d['median_price'])}"]
    if d["regularity"] is not None:
        out.append(f"Ventes {round(d['regularity'] * 12)} semaines sur 12")
    if d["trend"] is not None and d["trend"] >= 0.2:
        out.append(f"Ventes +{round(d['trend'] * 100)} % vs les 30 jours précédents")
    if d["price_evolution_pct"] is not None and abs(d["price_evolution_pct"]) >= 5:
        out.append(f"Prix vendu médian {'+' if d['price_evolution_pct'] > 0 else ''}{d['price_evolution_pct']} % (30 j vs 31-90 j)")
    if p["max_buy"] is not None:
        out.append(f"Achat max {eur(p['max_buy'])} pour revendre ≈ {eur(p['resale_prudent'])} (1er quartile des ventes)")
    if p["net_margin"] is not None:
        out.append(f"Au prix d'achat type ({eur(p['typical_buy'])}, 1er quartile des annonces actives) : bénéfice net ≈ {eur(p['net_margin'])}")
    if d["sales_to_active"] is not None:
        out.append(f"{d['active']} annonces actives pour {d['sold30']} ventes/30 j (ratio {str(d['sales_to_active']).replace('.', ',')})")
    if d["median_days_to_sell"] is not None:
        out.append(f"Délai médian de vente {d['median_days_to_sell']:g} j (n = {d['days_to_sell_n']})")
    if sc["class_capped"]:
        out.append(sc["class_capped"])
    return out
