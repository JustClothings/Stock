"""NICHE DISCOVERY ENGINE — découverte autonome, sans liste de marques fournie.

Le moteur explore toutes les données et propose des niches à plusieurs niveaux de précision :
  catégorie → marque → référence (marque + modèle) → référence + taille → référence + état,
  plus des « types de produit » tirés des mots des titres vendus (pour les produits sans marque connue).
Une niche n'est retenue que si elle compte assez de ventes confirmées ; les niches quasi identiques
(mêmes ventes) sont fusionnées en gardant la plus précise.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import date, timedelta

import pandas as pd

from ..importer import norm

STOP = set(
    """le la les un une des de du d l et ou en au aux a pour par sur sous avec sans tres bon bonne etat neuf neuve tbe be
    taille t tu xs s m l xl xxl ans an mois homme femme enfant enfants fille garcon bebe unisexe mixte kids men women
    the and of for with new used size good very in on lot pieces piece pcs
    noir noire blanc blanche bleu bleue rouge vert verte gris grise rose beige marron jaune violet orange kaki marine bordeaux
    black white blue red green grey gray pink brown yellow der die das und mit fur neu il lo con per nuovo el los las y para nuevo
    porte portee peu jamais ete original originale authentique article vend vends vente prix""".split()
)
KEEP = {"vintage", "retro", "y2k", "inox", "cuir", "laine", "lin", "soie", "cachemire", "gore", "tex", "merinos", "velours"}

LEVEL_LABELS = {
    "reference_size": "Référence + taille",
    "reference_condition": "Référence + état",
    "reference": "Référence",
    "type": "Type de produit",
    "brand": "Marque",
    "category": "Catégorie",
}
SPECIFICITY = {"reference_size": 5, "reference_condition": 5, "reference": 4, "type": 3, "brand": 2, "category": 1}


def stem(t: str) -> str:
    if len(t) <= 3:
        return t
    if t.endswith("eaux"):
        return t[:-1]
    if t.endswith("aux") and len(t) > 4:
        return t[:-3] + "al"
    if re.search(r"[eo]ux$", t):
        return t[:-1]
    if re.search(r"[^s]s$", t):
        return t[:-1]
    return t


def tokens(text: str, brand: str = "") -> list[str]:
    b = set(norm(brand).split())
    out = []
    for t in re.split(r"[^a-z0-9]+", norm(text)):
        if not t or t in b or re.fullmatch(r"\d+", t):
            continue
        if t in KEEP or (len(t) >= 3 and t not in STOP and stem(t) not in STOP):
            out.append(stem(t))
    return list(dict.fromkeys(out))[:10]


@dataclass
class Niche:
    id: str
    level: str
    label: str
    category: str = ""
    brand: str = ""
    model: str = ""
    size: str = ""
    condition: str = ""
    terms: tuple[str, ...] = ()
    obs_index: list[int] = field(default_factory=list)


def _label(*parts: str) -> str:
    s = " · ".join(p for p in parts if p)
    return s[:1].upper() + s[1:] if s else "Sans catégorie"


def discover(df: pd.DataFrame, now: date, min_sales: int, max_niches: int) -> list[Niche]:
    """df : toutes les observations (tous marchés). Retourne les niches retenues avec l'index de leurs observations."""
    if df.empty:
        return []
    d = df.assign(
        _cat=df["category"].map(lambda x: x.strip()),
        _b=df["brand"].map(norm),
        _m=df["model"].map(norm),
        _s=df["size"].map(norm),
        _c=df["condition"].map(norm),
    )
    recent_sold = (d["status"] == "sold_confirmed") & (d["observed_at"] > now - timedelta(days=90))
    cands: dict[str, Niche] = {}

    def add(nid: str, idx: list[int], **kw) -> None:
        if nid not in cands:
            cands[nid] = Niche(id=nid, obs_index=idx, **kw)

    for cat, g in d.groupby("_cat"):
        add(f"cat|{norm(cat)}", list(g.index), level="category", label=_label(cat), category=cat)
    for (b, cat), g in d[d["_b"] != ""].groupby(["_b", "_cat"]):
        add(f"brand|{b}|{norm(cat)}", list(g.index), level="brand", label=_label(g["brand"].iloc[0], cat), category=cat, brand=g["brand"].iloc[0])
    ref = d[(d["_b"] != "") & (d["_m"] != "")]
    for (b, m), g in ref.groupby(["_b", "_m"]):
        brand, model = g["brand"].iloc[0], g["model"].iloc[0]
        cat = g["_cat"].mode().iloc[0]
        add(f"ref|{b}|{m}", list(g.index), level="reference", label=_label(f"{brand} {model}"), category=cat, brand=brand, model=model)
        for s, gs in g[g["_s"] != ""].groupby("_s"):
            add(f"refsize|{b}|{m}|{s}", list(gs.index), level="reference_size", label=_label(f"{brand} {model}", f"taille {gs['size'].iloc[0]}"), category=cat, brand=brand, model=model, size=gs["size"].iloc[0])
        for c, gc in g[g["_c"] != ""].groupby("_c"):
            add(f"refcond|{b}|{m}|{c}", list(gc.index), level="reference_condition", label=_label(f"{brand} {model}", gc["condition"].iloc[0]), category=cat, brand=brand, model=model, condition=gc["condition"].iloc[0])

    # types de produit : mots et paires de mots des titres, par catégorie (indépendant des marques)
    term_idx: dict[tuple[str, tuple[str, ...]], list[int]] = {}
    for i, row in d[["product", "brand", "_cat"]].iterrows():
        toks = tokens(row["product"], row["brand"])
        for a in range(len(toks)):
            term_idx.setdefault((row["_cat"], (toks[a],)), []).append(i)
            for b in range(a + 1, len(toks)):
                term_idx.setdefault((row["_cat"], tuple(sorted((toks[a], toks[b])))), []).append(i)
    for (cat, terms), idx in term_idx.items():
        add(f"type|{norm(cat)}|{'+'.join(terms)}", idx, level="type", label=_label(" ".join(terms), cat), category=cat, terms=terms)

    # élimination des niches peu documentées
    rs = recent_sold.to_numpy()
    pos = {lab: k for k, lab in enumerate(d.index)}
    sold_sets = {nid: {i for i in n.obs_index if rs[pos[i]]} for nid, n in cands.items()}
    kept_ids = [nid for nid, s in sold_sets.items() if len(s) >= min_sales]
    # fusion des quasi-doublons : on garde la plus précise, puis la plus fournie
    kept_ids.sort(key=lambda nid: (-SPECIFICITY[cands[nid].level], -len(sold_sets[nid])))
    result: list[Niche] = []
    by_cat: dict[str, list[set]] = {}
    for nid in kept_ids:
        s = sold_sets[nid]
        same_cat = by_cat.setdefault(cands[nid].category, [])
        # Jaccard ≥ 0,9 impossible si les tailles diffèrent de plus de 10 % : filtre rapide avant l'intersection
        if any(0.9 * len(t) <= len(s) <= len(t) / 0.9 and len(s & t) >= 0.9 * len(s | t) for t in same_cat):
            continue
        same_cat.append(s)
        result.append(cands[nid])
    result.sort(key=lambda n: -len(sold_sets[n.id]))
    return result[:max_niches]
