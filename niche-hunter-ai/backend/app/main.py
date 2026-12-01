"""API Niche Hunter AI (FastAPI). Sert aussi l'interface construite (frontend/dist)."""
from __future__ import annotations

import asyncio
import logging
from contextlib import asynccontextmanager
from datetime import date, datetime, timedelta, timezone

import pandas as pd
from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from . import __version__
from .config import API_TOKEN, FRONTEND_DIST, MAX_UPLOAD_BYTES, SCHEDULE_HOUR_UTC, SCHEDULER_ENABLED
from .connectors.http_json import HttpJsonConnector, secret_env_name, validate_url
from .db import SessionLocal, get_db, init_db
from .demo import clear_demo, load_demo
from .engines.compare import DIMENSIONS, compare
from .engines.discovery import discover
from .engines.runner import latest_run, load_frame, run_analysis
from .engines.scoring import CLASS_LABELS, PART_LABELS
from .importer import FIELDS, import_dataframe, read_table
from .models import STATUS_LABELS, STATUSES, AnalysisRun, ImportBatch, NicheSnapshot, Observation, Source
from .settings import DEFAULTS, get_settings, save_settings

log = logging.getLogger("niche_hunter")


# ───────── analyse quotidienne (mode automatique) ─────────
async def _daily_loop():
    while True:
        now = datetime.now(timezone.utc)
        nxt = now.replace(hour=SCHEDULE_HOUR_UTC, minute=0, second=0, microsecond=0)
        if nxt <= now:
            nxt += timedelta(days=1)
        await asyncio.sleep((nxt - now).total_seconds())
        try:
            await asyncio.to_thread(_run_daily)
        except Exception:  # noqa: BLE001
            log.exception("Analyse quotidienne en échec")


def _run_daily():
    with SessionLocal() as db:
        for src in db.scalars(select(Source).where(Source.api_enabled.is_(True))):
            try:
                _sync_source(db, src)
            except Exception:  # noqa: BLE001
                log.exception("Synchronisation %s en échec", src.name)
        run_analysis(db, "daily")


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    task = asyncio.create_task(_daily_loop()) if SCHEDULER_ENABLED else None
    yield
    if task:
        task.cancel()


app = FastAPI(title="Niche Hunter AI", version=__version__, lifespan=lifespan,
              description="Découverte de niches d'achat-revente à partir de ventes réellement observées.")


def auth(authorization: str = Header(default="")):
    if API_TOKEN and authorization != f"Bearer {API_TOKEN}":
        raise HTTPException(401, "Jeton d'accès requis")


def _404(what: str):
    raise HTTPException(404, f"{what} introuvable")


@app.get("/api/health")
def health():
    return {"status": "ok", "app": "Niche Hunter AI", "version": __version__, "auth": bool(API_TOKEN)}


# ───────── tableau de bord ─────────
def _run_or_none(db: Session) -> AnalysisRun | None:
    return latest_run(db)


def _compact(m: dict) -> dict:
    d, p = m["demand"], m["pricing"]
    return {
        "id": m["id"], "label": m["label"], "level": m["level"], "level_label": m["level_label"], "brand": m["brand"], "category": m["category"],
        "model": m["model"], "size": m["size"], "condition": m["condition"],
        "score": m["score"], "confidence": m["confidence"], "klass": m["klass"], "class_label": CLASS_LABELS[m["klass"]],
        "sold7": d["sold7"], "sold30": d["sold30"], "sold90": d["sold90"], "median_price": d["median_price"], "trend": d["trend"],
        "price_evolution_pct": d["price_evolution_pct"], "active": d["active"], "active_measured": d["active_measured"], "sales_to_active": d["sales_to_active"],
        "median_days_to_sell": d["median_days_to_sell"], "regularity": d["regularity"],
        "resale_prudent": p["resale_prudent"], "max_buy": p["max_buy"], "net_margin": p["net_margin"], "net_margin_pct": p["net_margin_pct"],
        "unsold_risk": p["unsold_risk"], "coverage_from": d["coverage_from"], "coverage_to": d["coverage_to"], "demo_share": d["demo_share"],
        "markets": {c: x["sold30"] for c, x in m["markets"].items()}, "reasons": m["reasons"][:3],
    }


def _snapshots(db: Session, run: AnalysisRun | None) -> list[NicheSnapshot]:
    if not run:
        return []
    return list(db.scalars(select(NicheSnapshot).where(NicheSnapshot.run_id == run.id).order_by(NicheSnapshot.score.desc())))


@app.get("/api/dashboard", dependencies=[Depends(auth)])
def dashboard(db: Session = Depends(get_db)):
    counts = dict(db.execute(select(Observation.status, func.count()).group_by(Observation.status)).all())
    run = _run_or_none(db)
    last_any = db.scalars(select(AnalysisRun).order_by(AnalysisRun.started_at.desc()).limit(1)).first()
    snaps = _snapshots(db, run)
    summary = {k: v for k, v in (run.summary if run else {}).items() if k != "deals"}
    return {
        "status_counts": {s: counts.get(s, 0) for s in STATUSES},
        "status_labels": STATUS_LABELS,
        "observations": sum(counts.values()),
        "demo_observations": db.scalar(select(func.count()).where(Observation.is_demo.is_(True))) or 0,
        "sources": db.scalar(select(func.count()).select_from(Source)) or 0,
        "niches": len(snaps),
        "opportunities": summary.get("opportunities", 0),
        "last_analysis": run.finished_at.isoformat() if run and run.finished_at else None,
        "last_attempt": {"status": last_any.status, "error": last_any.error, "at": last_any.started_at.isoformat(), "trigger": last_any.trigger} if last_any else None,
        "data_quality": summary.get("data_quality"),
        "summary": summary,
        "class_counts": {k: sum(1 for s in snaps if s.klass == k) for k in CLASS_LABELS},
        "class_labels": CLASS_LABELS,
        "top": [_compact(s.metrics) for s in snaps[:6]],
    }


@app.post("/api/analysis/run", dependencies=[Depends(auth)])
def analysis_run(db: Session = Depends(get_db)):
    r = run_analysis(db, "manual")
    if r.status != "ok":
        raise HTTPException(500, f"Analyse en échec : {r.error}")
    return {"id": r.id, "status": r.status, "niches": r.summary.get("niches"), "opportunities": r.summary.get("opportunities")}


@app.get("/api/analysis/runs", dependencies=[Depends(auth)])
def analysis_runs(limit: int = Query(50, le=500), db: Session = Depends(get_db)):
    runs = db.scalars(select(AnalysisRun).order_by(AnalysisRun.started_at.desc()).limit(limit))
    return [{"id": r.id, "trigger": r.trigger, "status": r.status, "error": r.error, "started_at": r.started_at.isoformat(),
             "finished_at": r.finished_at.isoformat() if r.finished_at else None,
             "niches": r.summary.get("niches"), "opportunities": r.summary.get("opportunities"), "observations": r.summary.get("observations")} for r in runs]


# ───────── radar & classement ─────────
@app.get("/api/radar", dependencies=[Depends(auth)])
def radar(level: str = "", klass: str = "", q: str = "", include_low: bool = False, db: Session = Depends(get_db)):
    snaps = _snapshots(db, _run_or_none(db))
    out = [_compact(s.metrics) for s in snaps]
    if level:
        out = [x for x in out if x["level"] == level]
    if klass:
        out = [x for x in out if x["klass"] == klass]
    if not include_low:
        out = [x for x in out if x["klass"] != "peu_interessante"]
    if q:
        ql = q.lower()
        out = [x for x in out if ql in f"{x['label']} {x['brand']} {x['category']}".lower()]
    return out


@app.get("/api/ranking", dependencies=[Depends(auth)])
def ranking(by: str = "score", country: str = "", limit: int = Query(50, le=500), db: Session = Depends(get_db)):
    """Classement dynamique : par score (marché de référence) ou par ventes sur un pays européen donné."""
    snaps = _snapshots(db, _run_or_none(db))
    rows = []
    for s in snaps:
        m = s.metrics
        c = _compact(m)
        if country and country.upper() != get_settings(db)["home_market"]:
            mk = m["markets"].get(country.upper())
            if not mk:
                continue
            c = {**c, "sold30": mk["sold30"], "sold90": mk["sold90"], "median_price": mk["median_price"], "trend": mk["trend"], "active": mk["active"], "ranking_market": country.upper()}
        rows.append(c)
    keyf = {"score": lambda x: x["score"], "sold30": lambda x: x["sold30"], "margin": lambda x: x["net_margin"] or -1e9, "trend": lambda x: x["trend"] if x["trend"] is not None else -1e9, "confidence": lambda x: x["confidence"]}
    if by not in keyf:
        raise HTTPException(400, f"Tri inconnu : {by}")
    return sorted(rows, key=keyf[by], reverse=True)[:limit]


@app.get("/api/niches/{niche_id:path}", dependencies=[Depends(auth)])
def niche_detail(niche_id: str, db: Session = Depends(get_db)):
    run = _run_or_none(db)
    snap = db.scalars(select(NicheSnapshot).where(NicheSnapshot.run_id == (run.id if run else ""), NicheSnapshot.niche_id == niche_id)).first()
    if not snap:
        _404("Niche")
    hist = db.execute(
        select(AnalysisRun.finished_at, NicheSnapshot.score, NicheSnapshot.confidence, NicheSnapshot.sold30, NicheSnapshot.median_price, NicheSnapshot.max_buy)
        .join(AnalysisRun, AnalysisRun.id == NicheSnapshot.run_id).where(NicheSnapshot.niche_id == niche_id).order_by(AnalysisRun.finished_at)
    ).all()
    deals = [d for d in run.summary.get("deals", []) if d["niche_id"] == niche_id]
    return {**snap.metrics, "class_label": CLASS_LABELS[snap.klass], "part_labels": PART_LABELS,
            "history": [{"at": h[0].isoformat() if h[0] else None, "score": h[1], "confidence": h[2], "sold30": h[3], "median_price": h[4], "max_buy": h[5]} for h in hist],
            "deals": deals}


# ───────── comparer ─────────
@app.get("/api/compare", dependencies=[Depends(auth)])
def compare_route(dim: str, values: list[str] = Query(...), db: Session = Depends(get_db)):
    if dim not in DIMENSIONS:
        raise HTTPException(400, f"Dimension : {', '.join(DIMENSIONS)}")
    if not 2 <= len(values) <= 4:
        raise HTTPException(400, "Compare 2 à 4 éléments")
    s = get_settings(db)
    df = load_frame(db)
    index = {}
    if dim == "niche" and len(df):
        index = {n.id: n.obs_index for n in discover(df, date.today(), 1, 100_000) if n.id in values}
    try:
        return compare(df, dim, values, s, index, date.today()) if len(df) else []
    except ValueError as e:
        raise HTTPException(400, str(e)) from e


@app.get("/api/compare/options", dependencies=[Depends(auth)])
def compare_options(db: Session = Depends(get_db)):
    brands = [b for (b,) in db.execute(select(Observation.brand).where(Observation.brand != "").group_by(Observation.brand).order_by(func.count().desc()).limit(200))]
    cats = [c for (c,) in db.execute(select(Observation.category).where(Observation.category != "").group_by(Observation.category).order_by(func.count().desc()).limit(200))]
    countries = [c for (c,) in db.execute(select(Observation.country).group_by(Observation.country).order_by(func.count().desc()))]
    niches = [{"id": s.niche_id, "label": s.label} for s in _snapshots(db, _run_or_none(db))[:300]]
    return {"brand": brands, "category": cats, "country": countries, "niche": niches}


# ───────── acheter (deal scanner) ─────────
@app.get("/api/buy", dependencies=[Depends(auth)])
def buy(country: str = "", max_risk: str = "", min_profit: float = 0, include_demo: bool = True, db: Session = Depends(get_db)):
    run = _run_or_none(db)
    deals = run.summary.get("deals", []) if run else []
    order = {"faible": 0, "modéré": 1, "élevé": 2}
    return [d for d in deals
            if (not country or d["country"] == country.upper())
            and (not max_risk or order[d["risk"]] <= order.get(max_risk, 2))
            and d["estimated_profit"] >= min_profit
            and (include_demo or not d["is_demo"])]


# ───────── historique ─────────
@app.get("/api/history", dependencies=[Depends(auth)])
def history(db: Session = Depends(get_db)):
    """Évolution globale : ventes confirmées et prix médian par semaine, et résultats de chaque analyse."""
    df = load_frame(db)
    weekly = []
    if len(df):
        sold = df[df["status"] == "sold_confirmed"].copy()
        if len(sold):
            sold["week"] = pd.to_datetime(sold["observed_at"]).dt.to_period("W").dt.start_time.dt.date
            g = sold.groupby("week")["price"]
            weekly = [{"week": w.isoformat(), "sales": int(n), "median_price": round(float(m), 2)} for (w, n), m in zip(g.count().items(), g.median().values)][-52:]
    runs = analysis_runs(limit=60, db=db)
    return {"weekly": weekly, "runs": runs[::-1]}


# ───────── données : sources, imports, observations ─────────
class SourceIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    kind: str = Field(default="file", pattern="^(file|api|personal|community)$")
    trusted_sales: bool = False
    terms_accepted: bool = False
    api_url: str = ""
    api_auth_header: str = ""
    api_items_path: str = ""
    api_enabled: bool = False
    mapping: dict = {}
    notes: str = ""


def _src_out(s: Source, db: Session) -> dict:
    n = db.scalar(select(func.count()).where(Observation.source_id == s.id)) or 0
    return {"id": s.id, "name": s.name, "kind": s.kind, "trusted_sales": s.trusted_sales, "terms_accepted": s.terms_accepted, "is_demo": s.is_demo,
            "api_url": s.api_url, "api_auth_header": s.api_auth_header, "api_items_path": s.api_items_path, "api_enabled": s.api_enabled,
            "secret_env": secret_env_name(s.id), "mapping": s.mapping, "notes": s.notes, "observations": n, "created_at": s.created_at.isoformat()}


@app.get("/api/sources", dependencies=[Depends(auth)])
def sources(db: Session = Depends(get_db)):
    return [_src_out(s, db) for s in db.scalars(select(Source).order_by(Source.created_at))]


def _check_api(body: SourceIn):
    if body.api_url and (err := validate_url(body.api_url)):
        raise HTTPException(400, err)
    if body.api_enabled and not body.api_url:
        raise HTTPException(400, "Renseigne l'URL de l'API avant de l'activer")


@app.post("/api/sources", dependencies=[Depends(auth)])
def create_source(body: SourceIn, db: Session = Depends(get_db)):
    _check_api(body)
    s = Source(**body.model_dump())
    db.add(s)
    db.commit()
    return _src_out(s, db)


@app.put("/api/sources/{sid}", dependencies=[Depends(auth)])
def update_source(sid: str, body: SourceIn, db: Session = Depends(get_db)):
    s = db.get(Source, sid) or _404("Source")
    if s.is_demo:
        raise HTTPException(400, "La source de démonstration n'est pas modifiable")
    _check_api(body)
    for k, v in body.model_dump().items():
        setattr(s, k, v)
    db.commit()
    return _src_out(s, db)


@app.delete("/api/sources/{sid}", dependencies=[Depends(auth)])
def delete_source(sid: str, db: Session = Depends(get_db)):
    s = db.get(Source, sid) or _404("Source")
    n = db.query(Observation).filter(Observation.source_id == sid).delete()
    db.query(ImportBatch).filter(ImportBatch.source_id == sid).delete()
    db.delete(s)
    db.commit()
    run_analysis(db, "import")
    return {"deleted_observations": n}


def _batch_out(b: ImportBatch, names: dict) -> dict:
    return {"id": b.id, "source": names.get(b.source_id, "?"), "source_id": b.source_id, "filename": b.filename, "created_at": b.created_at.isoformat(),
            "rows": b.rows, "inserted": b.inserted, "updated": b.updated, "duplicates": b.duplicates, "rejected": b.rejected, "errors": b.errors,
            "counts": b.counts, "period_from": b.period_from.isoformat() if b.period_from else None, "period_to": b.period_to.isoformat() if b.period_to else None, "is_demo": b.is_demo}


@app.post("/api/import", dependencies=[Depends(auth)])
async def import_file(source_id: str = Form(...), default_country: str = Form("FR"), file: UploadFile = File(...), db: Session = Depends(get_db)):
    src = db.get(Source, source_id) or _404("Source")
    content = await file.read()
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(413, f"Fichier limité à {MAX_UPLOAD_BYTES // 1_000_000} Mo")
    try:
        df = read_table(file.filename or "import.csv", content)
        batch = import_dataframe(db, df, src, file.filename or "import", default_country.upper()[:2] or "FR")
    except ValueError as e:
        db.rollback()
        raise HTTPException(400, str(e)) from e
    except Exception as e:  # fichier illisible
        db.rollback()
        raise HTTPException(400, f"Fichier illisible : {e}") from e
    # mode temps réel : statistiques, scores et opportunités recalculés immédiatement
    run = run_analysis(db, "import")
    return {"batch": _batch_out(batch, {src.id: src.name}), "analysis": {"status": run.status, "error": run.error, "niches": run.summary.get("niches"), "opportunities": run.summary.get("opportunities")}}


def _sync_source(db: Session, src: Source) -> ImportBatch:
    if not (src.api_enabled and src.api_url and src.terms_accepted):
        raise ValueError("Connecteur non configuré, non activé ou conditions non acceptées")
    df = HttpJsonConnector(src.api_url, src.api_items_path, src.api_auth_header, secret_env_name(src.id)).fetch()
    return import_dataframe(db, df, src, f"API {datetime.now(timezone.utc):%Y-%m-%d %H:%M}")


@app.post("/api/sources/{sid}/sync", dependencies=[Depends(auth)])
def sync_source(sid: str, db: Session = Depends(get_db)):
    src = db.get(Source, sid) or _404("Source")
    try:
        batch = _sync_source(db, src)
    except Exception as e:  # noqa: BLE001
        db.rollback()
        raise HTTPException(400, f"Synchronisation impossible : {e}") from e
    run = run_analysis(db, "import")
    return {"batch": _batch_out(batch, {src.id: src.name}), "analysis": {"status": run.status, "niches": run.summary.get("niches")}}


@app.get("/api/imports", dependencies=[Depends(auth)])
def imports(db: Session = Depends(get_db)):
    names = {s.id: s.name for s in db.scalars(select(Source))}
    return [_batch_out(b, names) for b in db.scalars(select(ImportBatch).order_by(ImportBatch.created_at.desc()).limit(200))]


@app.delete("/api/imports/{bid}", dependencies=[Depends(auth)])
def delete_import(bid: str, db: Session = Depends(get_db)):
    b = db.get(ImportBatch, bid) or _404("Import")
    n = db.query(Observation).filter(Observation.batch_id == bid).delete()
    db.delete(b)
    db.commit()
    run_analysis(db, "import")
    return {"deleted_observations": n}


@app.get("/api/observations", dependencies=[Depends(auth)])
def observations(status: str = "", q: str = "", country: str = "", verification: str = "", offset: int = 0, limit: int = Query(50, le=500), db: Session = Depends(get_db)):
    stmt = select(Observation, Source.name).join(Source, Source.id == Observation.source_id)
    if status:
        stmt = stmt.where(Observation.status == status)
    if country:
        stmt = stmt.where(Observation.country == country.upper())
    if verification:
        stmt = stmt.where(Observation.verification == verification)
    if q:
        like = f"%{q}%"
        stmt = stmt.where(Observation.product.ilike(like) | Observation.brand.ilike(like) | Observation.model.ilike(like))
    total = db.scalar(select(func.count()).select_from(stmt.subquery()))
    rows = db.execute(stmt.order_by(Observation.observed_at.desc()).offset(offset).limit(limit)).all()
    cols = ("id", "external_id", "product", "brand", "model", "size", "category", "country", "platform", "price", "currency", "status", "verification", "condition", "url", "evidence", "is_demo")
    return {"total": total, "items": [{**{c: getattr(o, c) for c in cols}, "observed_at": o.observed_at.isoformat(), "listed_at": o.listed_at.isoformat() if o.listed_at else None, "source": name} for o, name in rows]}


class VerifyIn(BaseModel):
    verified: bool
    evidence: str = Field(default="", max_length=1000)


@app.post("/api/observations/{oid}/verify", dependencies=[Depends(auth)])
def verify_observation(oid: str, body: VerifyIn, db: Session = Depends(get_db)):
    """Vérification humaine d'une vente : confirmée (preuve fournie) ou rétrogradée en donnée non vérifiée."""
    o = db.get(Observation, oid) or _404("Observation")
    if o.status not in ("sold_confirmed", "estimated"):
        raise HTTPException(400, "Seules les ventes (confirmées ou non vérifiées) se vérifient ; une annonce disparue n'est pas une vente")
    if body.verified and not body.evidence.strip():
        raise HTTPException(400, "Indique la preuve de la vente (transaction, facture, export…)")
    o.status, o.verification = ("sold_confirmed", "verified") if body.verified else ("estimated", "unverified")
    if body.evidence:
        o.evidence = body.evidence
    db.commit()
    run_analysis(db, "import")
    return {"id": o.id, "status": o.status, "verification": o.verification}


@app.post("/api/demo", dependencies=[Depends(auth)])
def demo_load(db: Session = Depends(get_db)):
    b = load_demo(db)
    run_analysis(db, "import")
    return {"inserted": b.inserted, "updated": b.updated, "notice": "Données FICTIVES de démonstration, marquées « DÉMO »."}


@app.delete("/api/demo", dependencies=[Depends(auth)])
def demo_clear(db: Session = Depends(get_db)):
    n = clear_demo(db)
    run_analysis(db, "import")
    return {"deleted_observations": n}


TEMPLATES = {
    "ventes": "external_id,product,brand,model,size,category,country,currency,price,sale_date,listed_at,condition,platform,verified,evidence\n"
              "exemple-001,Remplacer par une vraie vente,Marque,Modèle,M,Vêtements,FR,EUR,25.00,2026-11-20,2026-11-12,Très bon état,Vinted,false,Preuve de la transaction\n",
    "annonces": "external_id,product,brand,model,size,category,country,currency,price,status,observed_date,listed_at,condition,platform,url\n"
                "annonce-001,Remplacer par une vraie annonce,Marque,Modèle,M,Vêtements,FR,EUR,12.00,active,2026-11-25,2026-11-10,Bon état,Vinted,\n",
}


@app.get("/api/templates/{kind}.csv")
def template(kind: str):
    if kind not in TEMPLATES:
        _404("Modèle")
    return Response(TEMPLATES[kind], media_type="text/csv; charset=utf-8", headers={"Content-Disposition": f'attachment; filename="modele-{kind}.csv"'})


@app.get("/api/fields")
def fields():
    return {"fields": FIELDS, "statuses": STATUS_LABELS}


# ───────── réglages ─────────
@app.get("/api/settings", dependencies=[Depends(auth)])
def settings_get(db: Session = Depends(get_db)):
    return {"values": get_settings(db), "defaults": DEFAULTS, "part_labels": PART_LABELS, "class_labels": CLASS_LABELS}


@app.put("/api/settings", dependencies=[Depends(auth)])
def settings_put(patch: dict, db: Session = Depends(get_db)):
    try:
        s = save_settings(db, patch)
    except (ValueError, TypeError) as e:
        raise HTTPException(400, str(e)) from e
    run_analysis(db, "manual")
    return s


# ───────── interface (build React) ─────────
if FRONTEND_DIST.exists():
    app.mount("/assets", StaticFiles(directory=FRONTEND_DIST / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str):
        f = FRONTEND_DIST / path
        if path and f.is_file() and FRONTEND_DIST in f.resolve().parents:
            return FileResponse(f)
        return FileResponse(FRONTEND_DIST / "index.html")


