"""Orchestration : charge les observations, lance les 4 moteurs, enregistre l'analyse et l'historique.

Mode automatique : run_analysis(trigger="daily") planifié. Mode temps réel : appelé après chaque import.
"""
from __future__ import annotations

from datetime import date, datetime, timezone

import pandas as pd
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import AnalysisRun, NicheSnapshot, Observation, Source
from ..settings import get_settings
from .deals import country_gaps, scan_deals
from .demand import demand_stats
from .discovery import LEVEL_LABELS, discover
from .pricing import price_hunter
from .scoring import explain, score_niche

COLUMNS = ["id", "source_id", "product", "brand", "model", "size", "category", "country", "platform", "price", "currency", "status", "verification", "observed_at", "listed_at", "condition", "url", "is_demo"]


def load_frame(db: Session) -> pd.DataFrame:
    names = {s.id: s.name for s in db.scalars(select(Source))}
    rows = db.execute(select(*[getattr(Observation, c) for c in COLUMNS])).all()
    df = pd.DataFrame(rows, columns=COLUMNS)
    if df.empty:
        return df.assign(source_name=pd.Series(dtype=str))
    df["source_name"] = df["source_id"].map(names).fillna("?")
    df["listed_at"] = df["listed_at"].where(df["listed_at"].notna(), None)
    return df


def analyze_niche(n, obs: pd.DataFrame, s: dict, now: date) -> dict:
    home = obs[(obs["country"] == s["home_market"]) & (obs["currency"] == s["currency"])]
    d = demand_stats(home, now)
    p = price_hunter(d, s)
    sc = score_niche(d, p, s["weights"], s["classes"])
    markets = {c: demand_stats(g[g["currency"] == s["currency"]], now) for c, g in obs.groupby("country") if c != s["home_market"]}
    gaps = country_gaps({s["home_market"]: d, **markets}, p["resale_prudent"])
    return {
        "id": n.id,
        "label": n.label,
        "level": n.level,
        "level_label": LEVEL_LABELS[n.level],
        "category": n.category,
        "brand": n.brand,
        "model": n.model,
        "size": n.size,
        "condition": n.condition,
        "terms": list(n.terms),
        "demand": d,
        "pricing": p,
        **sc,
        "reasons": explain(n.label, d, p, sc),
        "markets": {c: {k: m[k] for k in ("sold30", "sold90", "median_price", "q1_price", "active", "active_q1", "trend", "median_days_to_sell", "coverage_from", "coverage_to")} for c, m in markets.items() if m["sold90"] or m["active"]},
        "country_gaps": gaps,
    }


def run_analysis(db: Session, trigger: str = "manual", now: date | None = None) -> AnalysisRun:
    now = now or date.today()
    run = AnalysisRun(trigger=trigger)
    db.add(run)
    db.commit()
    try:
        s = get_settings(db)
        df = load_frame(db)
        niches = discover(df, now, s["min_sales"], s["max_niches"])
        results, deals = [], []
        for n in niches:
            obs = df.loc[n.obs_index]
            r = analyze_niche(n, obs, s, now)
            if r["demand"]["sold90"] < s["min_sales"] and not r["markets"]:
                continue
            results.append(r)
            deals.extend(scan_deals(r, obs, s, now))
        # une annonce peut appartenir à plusieurs niches : on garde la niche au meilleur score
        best: dict[str, dict] = {}
        for x in deals:
            if x["observation_id"] not in best or x["niche_score"] > best[x["observation_id"]]["niche_score"]:
                best[x["observation_id"]] = x
        deals = sorted(best.values(), key=lambda x: -x["estimated_profit"])
        results.sort(key=lambda r: (-r["score"], -r["demand"]["sold30"]))
        for r in results:
            db.add(NicheSnapshot(run_id=run.id, niche_id=r["id"], label=r["label"], level=r["level"], brand=r["brand"], category=r["category"], score=r["score"], confidence=r["confidence"], klass=r["klass"], sold30=r["demand"]["sold30"], median_price=r["demand"]["median_price"], max_buy=r["pricing"]["max_buy"], metrics=r))
        counts = df["status"].value_counts().to_dict() if len(df) else {}
        sold = df[df["status"] == "sold_confirmed"] if len(df) else df
        run.summary = {
            "as_of": now.isoformat(),
            "observations": int(len(df)),
            "status_counts": {k: int(v) for k, v in counts.items()},
            "countries": sorted(df["country"].unique().tolist()) if len(df) else [],
            "excluded_currency": int((df["currency"] != s["currency"]).sum()) if len(df) else 0,
            "demo_observations": int(df["is_demo"].sum()) if len(df) else 0,
            "niches": len(results),
            "opportunities": len(deals),
            "deals": deals[:500],
            "data_quality": data_quality(df, sold),
            "settings": {k: s[k] for k in ("home_market", "currency", "min_sales")},
        }
        run.status = "ok"
    except Exception as e:  # l'erreur est conservée pour l'interface
        db.rollback()
        run = db.merge(run)
        run.status = "error"
        run.error = f"{type(e).__name__}: {e}"
    run.finished_at = datetime.now(timezone.utc)
    db.commit()
    return run


def data_quality(df: pd.DataFrame, sold: pd.DataFrame) -> dict:
    """Qualité globale : part de ventes vérifiées, complétude des champs utiles, fraîcheur."""
    if df.empty:
        return {"score": 0, "details": ["Aucune donnée importée"]}
    comp = {c: float((df[c].astype(str).str.strip() != "").mean()) for c in ("brand", "model", "category", "size", "condition")}
    listed = float(df["listed_at"].notna().mean())
    verified = float((sold["verification"] == "verified").mean()) if len(sold) else 0.0
    fresh_days = (date.today() - max(df["observed_at"])).days
    score = round(100 * (0.35 * verified + 0.35 * sum(comp.values()) / len(comp) + 0.15 * listed + 0.15 * (1 if fresh_days <= 7 else 0.5 if fresh_days <= 30 else 0)))
    details = [f"{round(verified * 100)} % des ventes confirmées vérifiées ligne par ligne", f"Date de mise en ligne présente sur {round(listed * 100)} % des lignes (nécessaire au délai de vente)"]
    details += [f"{k} renseigné à {round(v * 100)} %" for k, v in comp.items() if v < 0.8]
    details.append(f"Donnée la plus récente : il y a {fresh_days} j")
    return {"score": score, "verified_share": round(verified, 2), "completeness": {k: round(v, 2) for k, v in comp.items()}, "listed_share": round(listed, 2), "freshness_days": fresh_days, "details": details}


def latest_run(db: Session) -> AnalysisRun | None:
    return db.scalars(select(AnalysisRun).where(AnalysisRun.status == "ok").order_by(AnalysisRun.started_at.desc()).limit(1)).first()
