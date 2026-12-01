"""Données de démonstration — ENTIÈREMENT FICTIVES, marquées comme telles partout (source « DÉMO », is_demo=True).

Elles servent uniquement à essayer l'interface ; un bouton les supprime en un clic. Aucune ne prétend refléter le marché réel.
"""
from __future__ import annotations

import random
from datetime import date, timedelta

import pandas as pd
from sqlalchemy import select
from sqlalchemy.orm import Session

from .importer import import_dataframe
from .models import ImportBatch, Observation, Source

DEMO_NAME = "DÉMO — données fictives"
# produits inventés (marques imaginaires) pour éviter toute confusion avec des données réelles
PRODUCTS = [
    ("Démo Gourde isotherme", "Fictiva", "Aqua 750", "Gourdes & thermos", (14, 24), 2.2, (2, 9)),
    ("Démo Lampe frontale", "Lumiréa", "Trail 400", "Randonnée & camping", (12, 22), 1.4, (3, 12)),
    ("Démo Foulard soie vintage", "Maison Exemple", "Carré 90", "Accessoires", (15, 32), 1.6, (4, 15)),
    ("Démo Baskets running", "Runfake", "Glide 2", "Chaussures", (25, 45), 1.8, (5, 20)),
    ("Démo Sweat capuche", "Basico", "Hood", "Vêtements", (8, 14), 0.9, (20, 60)),
    ("Démo Veste softshell", "Montafictif", "Shell Pro", "Vêtements techniques", (30, 55), 1.2, (4, 14)),
]
COUNTRIES = ["FR", "FR", "FR", "DE", "IT", "ES", "BE", "NL"]
SIZES = ["S", "M", "L", "40", "42", "Unique"]
CONDS = ["Neuf avec étiquette", "Très bon état", "Bon état"]


def demo_frame(today: date | None = None, seed: int = 7) -> pd.DataFrame:
    today = today or date.today()
    rnd = random.Random(seed)
    rows = []
    n = 0
    for name, brand, model, cat, (lo, hi), demand, (dlo, dhi) in PRODUCTS:
        for day in range(1, 121):
            # demande croissante sur les 30 derniers jours pour certains produits (pour illustrer les tendances)
            rate = demand * (1.6 if day <= 30 and demand > 1.5 else 1.0) / 2
            for _ in range(int(rate) + (1 if rnd.random() < rate - int(rate) else 0)):
                n += 1
                sold = today - timedelta(days=day)
                rows.append({"id": f"demo-s{n}", "product": name, "brand": brand, "model": model, "category": cat, "size": rnd.choice(SIZES), "country": rnd.choice(COUNTRIES), "currency": "EUR", "price": round(rnd.uniform(lo, hi), 2), "status": "sold", "verified": "true", "sale_date": sold.isoformat(), "listed_at": (sold - timedelta(days=rnd.randint(dlo, dhi))).isoformat(), "condition": rnd.choice(CONDS), "platform": "Démo"})
        for _ in range(int(14 / demand) + 4):
            n += 1
            rows.append({"id": f"demo-a{n}", "product": name, "brand": brand, "model": model, "category": cat, "size": rnd.choice(SIZES), "country": rnd.choice(COUNTRIES), "currency": "EUR", "price": round(rnd.uniform(lo * 0.3, hi * 0.95), 2), "status": "active", "verified": "", "sale_date": "", "observed_date": (today - timedelta(days=rnd.randint(0, 6))).isoformat(), "listed_at": (today - timedelta(days=rnd.randint(1, 40))).isoformat(), "condition": rnd.choice(CONDS), "platform": "Démo"})
        for _ in range(6):
            n += 1
            rows.append({"id": f"demo-d{n}", "product": name, "brand": brand, "model": model, "category": cat, "size": "M", "country": "FR", "currency": "EUR", "price": round(rnd.uniform(lo, hi), 2), "status": "disappeared", "verified": "", "sale_date": "", "observed_date": (today - timedelta(days=rnd.randint(1, 25))).isoformat(), "listed_at": "", "condition": "", "platform": "Démo"})
    return pd.DataFrame(rows)


def load_demo(db: Session) -> ImportBatch:
    src = db.scalars(select(Source).where(Source.is_demo.is_(True))).first()
    if not src:
        src = Source(name=DEMO_NAME, kind="demo", trusted_sales=False, terms_accepted=True, is_demo=True, notes="Données inventées pour essayer l'application. À supprimer avant tout usage réel.")
        db.add(src)
        db.commit()
    return import_dataframe(db, demo_frame(), src, "démo (fictif)", is_demo=True)


def clear_demo(db: Session) -> int:
    n = db.query(Observation).filter(Observation.is_demo.is_(True)).delete()
    db.query(Source).filter(Source.is_demo.is_(True)).delete()
    db.commit()
    return n
