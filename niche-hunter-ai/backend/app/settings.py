"""Paramètres d'analyse (modifiables dans l'interface, stockés en base)."""
from copy import deepcopy

from sqlalchemy.orm import Session

from .models import Setting

DEFAULTS: dict = {
    "home_market": "FR",
    "currency": "EUR",
    # coûts d'achat (protection acheteur Vinted : vérifie le barème en vigueur)
    "buyer_protection_pct": 5.0,
    "buyer_protection_fixed": 0.70,
    "buy_shipping": 3.50,
    # coûts de revente
    "resale_fee_pct": 0.0,
    "resale_fee_fixed": 0.0,
    "seller_shipping": 0.0,
    "prep_cost": 1.0,
    # marge minimale souhaitée : montant (€) et/ou pourcentage du coût d'achat
    "min_margin_eur": 8.0,
    "min_margin_pct": 0.0,
    # une niche doit compter au moins N ventes confirmées (90 j) pour être classée
    "min_sales": 5,
    "max_niches": 500,
    # pondération du score /100 (cahier des charges)
    "weights": {"volume": 25, "regularity": 15, "margin": 20, "speed": 15, "trend": 10, "competition": 10, "data_quality": 5},
    "classes": {"prioritaire": 85, "interessante": 70, "a_surveiller": 50},
    # deal scanner : prix anormalement bas (risque arnaque / contrefaçon / erreur)
    "risk_low_ratio": 0.35,
}


def get_settings(db: Session) -> dict:
    row = db.get(Setting, "analysis")
    s = deepcopy(DEFAULTS)
    if row:
        for k, v in row.value.items():
            if k in s:
                s[k] = {**s[k], **v} if isinstance(s[k], dict) and isinstance(v, dict) else v
    return s


def save_settings(db: Session, patch: dict) -> dict:
    s = get_settings(db)
    for k, v in patch.items():
        if k not in DEFAULTS:
            raise ValueError(f"Paramètre inconnu : {k}")
        s[k] = {**s[k], **v} if isinstance(DEFAULTS[k], dict) else type(DEFAULTS[k])(v)
    row = db.get(Setting, "analysis")
    if row:
        row.value = s
    else:
        db.add(Setting(key="analysis", value=s))
    db.commit()
    return s
