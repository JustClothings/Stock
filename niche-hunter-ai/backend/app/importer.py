"""Import CSV / JSON : détection des colonnes, validation, normalisation des statuts, doublons, vérification.

Règles :
- une ligne « vendue » n'est une VENTE CONFIRMÉE que si sa colonne `verified` vaut vrai, ou (sans cette colonne)
  si la source est déclarée « prouve les ventes » ; sinon elle est rangée en « estimated » (non comptée) ;
- une annonce disparue reste « disappeared » : jamais une vente ;
- aucune valeur manquante n'est inventée : la ligne est rejetée avec sa raison.
"""
from __future__ import annotations

import hashlib
import io
import json
import re
import unicodedata
from datetime import date

import pandas as pd
from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import ImportBatch, Observation, Source

FIELDS = {
    "external_id": ["external_id", "source_record_id", "id", "item_id", "listing_id", "sale_id", "identifiant", "transaction_id"],
    "product": ["product", "product_name", "title", "titre", "name", "nom", "produit", "article"],
    "brand": ["brand", "marque", "brand_title", "brand_name"],
    "model": ["model", "modele", "reference", "ref", "model_name"],
    "size": ["size", "taille", "size_title", "pointure"],
    "category": ["category", "categorie", "catalog", "catalog_title", "category_name", "rayon"],
    "country": ["country", "pays", "market", "marche", "country_code", "site", "domain"],
    "platform": ["platform", "plateforme", "marketplace"],
    "price": ["price", "prix", "sold_price", "sale_price", "prix_vente", "asking_price", "prix_affiche", "amount", "price_eur"],
    "currency": ["currency", "devise", "currency_code"],
    "status": ["status", "statut", "state", "etat_annonce", "availability", "listing_status", "type"],
    "verified": ["verified", "verifie", "verification", "confirmed", "vente_verifiee", "proof"],
    "sale_date": ["sale_date", "sold_at", "date_vente", "sold_date", "transaction_date", "date_transaction"],
    "observed_date": ["observed_date", "observed_at", "date_observation", "last_seen", "scraped_at", "captured_at", "collected_at", "date"],
    "listed_at": ["listed_at", "created_at", "posted_at", "date_publication", "date_mise_en_ligne", "first_seen"],
    "condition": ["condition", "etat", "item_condition", "status_title"],
    "url": ["url", "link", "lien", "item_url", "listing_url"],
    "evidence": ["evidence", "evidence_note", "preuve", "note", "notes"],
}

STATUS_MAP = {
    "sold": "sold", "vendu": "sold", "vendue": "sold", "sold_confirmed": "sold", "sale": "sold", "vente": "sold", "verkauft": "sold", "venduto": "sold", "vendido": "sold",
    "active": "active", "actif": "active", "active_listing": "active", "available": "active", "disponible": "active", "listed": "active", "for_sale": "active", "en_vente": "active", "listing": "active",
    "disappeared": "disappeared", "disparu": "disappeared", "disparue": "disappeared", "removed": "disappeared", "gone": "disappeared", "unavailable": "disappeared", "ended": "disappeared", "not_found": "disappeared",
    "deleted": "deleted", "supprime": "deleted", "supprimee": "deleted", "hidden": "deleted", "closed": "deleted",
    "estimated": "estimated", "estime": "estimated", "estimee": "estimated", "estimate": "estimated",
}
TRUE = {"true", "1", "yes", "oui", "vrai", "y", "verified", "verifie", "x"}
COUNTRY_ALIASES = {
    "france": "FR", "allemagne": "DE", "germany": "DE", "deutschland": "DE", "italie": "IT", "italy": "IT", "italia": "IT",
    "espagne": "ES", "spain": "ES", "espana": "ES", "belgique": "BE", "belgium": "BE", "pays-bas": "NL", "pays bas": "NL",
    "netherlands": "NL", "nederland": "NL", "pologne": "PL", "poland": "PL", "portugal": "PT", "autriche": "AT", "austria": "AT",
    "luxembourg": "LU", "royaume-uni": "UK", "united kingdom": "UK", "uk": "UK", "gb": "UK", "irlande": "IE", "ireland": "IE",
}
TLD = {"fr": "FR", "de": "DE", "it": "IT", "es": "ES", "be": "BE", "nl": "NL", "pl": "PL", "pt": "PT", "at": "AT", "lu": "LU", "co.uk": "UK", "ie": "IE", "cz": "CZ", "lt": "LT", "sk": "SK", "hu": "HU", "ro": "RO", "se": "SE", "fi": "FI", "dk": "DK", "gr": "GR", "hr": "HR"}


def norm(s: object) -> str:
    t = unicodedata.normalize("NFD", str(s or "")).encode("ascii", "ignore").decode().lower().strip()
    return re.sub(r"\s+", " ", t)


def key(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", norm(s)).strip("_")


def detect_mapping(columns: list[str], override: dict | None = None) -> dict[str, str]:
    by_key = {key(c): c for c in columns}
    out: dict[str, str] = {}
    for field, syns in FIELDS.items():
        for s in syns:
            if s in by_key:
                out[field] = by_key[s]
                break
    for f, c in (override or {}).items():
        if c in columns:
            out[f] = c
    return out


def to_price(v: object) -> float | None:
    if v is None or (isinstance(v, float) and pd.isna(v)):
        return None
    if isinstance(v, (int, float)):
        return float(v)
    if isinstance(v, dict):
        return to_price(v.get("amount"))
    s = re.sub(r"[\s€$£]", "", str(v))
    if not s:
        return None
    if "," in s and "." in s:
        s = s.replace(".", "").replace(",", ".") if s.rfind(",") > s.rfind(".") else s.replace(",", "")
    else:
        s = s.replace(",", ".")
    try:
        return float(re.sub(r"[^\d.\-]", "", s))
    except ValueError:
        return None


def to_date(v: object) -> date | None:
    if v is None or (isinstance(v, float) and pd.isna(v)) or str(v).strip() == "":
        return None
    s = str(v).strip()
    if re.fullmatch(r"\d{9,13}", s):
        n = int(s)
        return pd.Timestamp(n, unit="s" if n < 1e12 else "ms").date()
    m = re.match(r"^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})", s)
    try:
        if m:
            return date(int(m.group(3)), int(m.group(2)), int(m.group(1)))
        return pd.Timestamp(s).date()
    except (ValueError, TypeError):
        return None


def to_country(v: object, url: str, default: str) -> str:
    s = str(v or "").strip()
    if re.fullmatch(r"[A-Za-z]{2}", s):
        return "UK" if s.upper() == "GB" else s.upper()
    if norm(s) in COUNTRY_ALIASES:
        return COUNTRY_ALIASES[norm(s)]
    m = re.search(r"vinted\.([a-z.]+)", f"{s} {url}".lower())
    if m and m.group(1) in TLD:
        return TLD[m.group(1)]
    return default


def read_table(filename: str, content: bytes) -> pd.DataFrame:
    name = filename.lower()
    if name.endswith((".xlsx", ".xls")):
        raise ValueError("Format Excel : exporte le fichier en CSV puis importe-le.")
    text = content.decode("utf-8-sig", errors="replace")
    if name.endswith(".json") or text.lstrip().startswith(("[", "{")):
        body = json.loads(text)
        if isinstance(body, dict):
            body = body.get("items") or body.get("data") or body.get("results") or body.get("sales") or body.get("listings")
        if not isinstance(body, list):
            raise ValueError("JSON : il faut un tableau d'objets ou { \"items\": [...] }")
        return pd.json_normalize(body)
    return pd.read_csv(io.StringIO(text), sep=None, engine="python", dtype=str, keep_default_na=False)


def fingerprint(r: dict) -> str:
    if r["external_id"]:
        return "id:" + r["external_id"][:180]
    raw = "|".join(str(r[k]) for k in ("product", "brand", "model", "size", "country", "price", "currency", "status", "observed_at"))
    return "h:" + hashlib.sha256(raw.encode()).hexdigest()[:40]


def normalize_row(row: dict, mp: dict[str, str], src: Source, default_country: str) -> tuple[dict | None, str | None]:
    g = lambda f: row.get(mp[f]) if f in mp else None  # noqa: E731
    s = lambda f: "" if g(f) is None or (isinstance(g(f), float) and pd.isna(g(f))) else str(g(f)).strip()  # noqa: E731
    product = s("product") or " ".join(x for x in (s("brand"), s("model")) if x)
    if not product:
        return None, "produit manquant"
    price = to_price(g("price"))
    if price is None or price <= 0:
        return None, "prix manquant ou invalide"
    raw_status = key(s("status"))
    sale_date = to_date(g("sale_date"))
    if raw_status:
        status = STATUS_MAP.get(raw_status)
        if not status:
            return None, f"statut inconnu « {s('status')} »"
    elif sale_date:
        status = "sold"
    else:
        return None, "statut absent (ni colonne statut, ni date de vente)"
    ver_raw = norm(s("verified"))
    verification = "unverified"
    if status == "sold":
        if ver_raw:
            ok = ver_raw in TRUE
        else:
            ok = src.trusted_sales
        status, verification = ("sold_confirmed", "verified" if ver_raw else "declared") if ok else ("estimated", "unverified")
    elif status == "estimated":
        verification = "estimated"
    else:
        verification = "verified" if ver_raw in TRUE else "declared"
    observed = sale_date if status in ("sold_confirmed", "estimated") and sale_date else to_date(g("observed_date")) or sale_date
    if not observed:
        return None, "date de transaction / d'observation manquante"
    if observed > date.today():
        return None, "date dans le futur"
    url = s("url")
    model = s("model")
    if model and norm(model) not in norm(product):
        product = f"{product} {model}"
    return {
        "external_id": s("external_id") or (re.search(r"/items/(\d+)", url).group(1) if re.search(r"/items/(\d+)", url) else ""),
        "product": product[:300],
        "brand": s("brand")[:120],
        "model": model[:160],
        "size": s("size")[:40],
        "category": s("category")[:120],
        "country": to_country(g("country"), url, default_country),
        "platform": s("platform")[:60],
        "price": round(price, 2),
        "currency": (s("currency") or "EUR").upper()[:3].replace("€", "EUR") or "EUR",
        "status": status,
        "verification": verification,
        "observed_at": observed,
        "listed_at": to_date(g("listed_at")),
        "condition": s("condition")[:60],
        "url": url[:500] if url.startswith("https://") else "",
        "evidence": s("evidence")[:1000],
    }, None


def import_dataframe(db: Session, df: pd.DataFrame, src: Source, filename: str = "import", default_country: str = "FR", is_demo: bool = False) -> ImportBatch:
    if not src.terms_accepted:
        raise ValueError(f"Confirme d'abord que l'usage de « {src.name} » respecte ses conditions d'utilisation.")
    mp = detect_mapping(list(df.columns), src.mapping)
    missing = [f for f in ("product", "price") if f not in mp and not (f == "product" and ("brand" in mp or "model" in mp))]
    if missing:
        raise ValueError(f"Colonnes introuvables : {', '.join(missing)}. Colonnes du fichier : {', '.join(map(str, df.columns))}")
    batch = ImportBatch(source_id=src.id, filename=filename[:255], rows=len(df), is_demo=is_demo)
    db.add(batch)
    db.flush()
    existing = {o.fingerprint: o for o in db.scalars(select(Observation).where(Observation.source_id == src.id))}
    counts = {s: 0 for s in ("sold_confirmed", "active", "disappeared", "deleted", "estimated")}
    errors: list[dict] = []
    seen: set[str] = set()
    dates: list[date] = []
    for i, row in enumerate(df.to_dict(orient="records"), start=2):
        r, err = normalize_row(row, mp, src, default_country)
        if err:
            batch.rejected += 1
            if len(errors) < 50:
                errors.append({"ligne": i, "raison": err})
            continue
        fp = fingerprint(r)
        if fp in seen:
            batch.duplicates += 1
            continue
        seen.add(fp)
        prev = existing.get(fp)
        if prev:
            # même annonce revue : on met à jour son statut, sauf qu'une vente confirmée n'est jamais rétrogradée
            if prev.status == "sold_confirmed" and r["status"] != "sold_confirmed":
                batch.duplicates += 1
                continue
            if r["observed_at"] < prev.observed_at and r["status"] == prev.status:
                batch.duplicates += 1
                continue
            for k, v in r.items():
                setattr(prev, k, v)
            prev.batch_id = batch.id
            batch.updated += 1
        else:
            db.add(Observation(source_id=src.id, batch_id=batch.id, fingerprint=fp, is_demo=is_demo, **r))
            batch.inserted += 1
        counts[r["status"]] += 1
        dates.append(r["observed_at"])
    batch.counts = counts
    batch.errors = errors
    batch.period_from = min(dates) if dates else None
    batch.period_to = max(dates) if dates else None
    db.commit()
    return batch
