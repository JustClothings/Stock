"""Schéma de la base. Chaque observation porte un statut ET un niveau de vérification.

Statuts (exigence absolue) :
  sold_confirmed  vente confirmée (transaction prouvée par la source ou par la ligne)
  active          annonce active
  disappeared     annonce disparue sans preuve de vente — jamais comptée comme vente
  deleted         annonce supprimée
  estimated       donnée estimée / non vérifiée (ex. vente déclarée sans preuve) — jamais comptée comme vente
"""
from datetime import date, datetime, timezone
from uuid import uuid4

from sqlalchemy import JSON, Boolean, Date, DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from .db import Base

STATUSES = ("sold_confirmed", "active", "disappeared", "deleted", "estimated")
STATUS_LABELS = {
    "sold_confirmed": "Vente confirmée",
    "active": "Annonce active",
    "disappeared": "Annonce disparue (vente non prouvée)",
    "deleted": "Annonce supprimée",
    "estimated": "Donnée estimée / non vérifiée",
}
VERIFICATIONS = ("verified", "declared", "unverified", "estimated")


def _uuid() -> str:
    return uuid4().hex


def _now() -> datetime:
    return datetime.now(timezone.utc)


class Source(Base):
    __tablename__ = "sources"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_uuid)
    name: Mapped[str] = mapped_column(String(120))
    # file | api | personal | community | demo
    kind: Mapped[str] = mapped_column(String(20), default="file")
    # la source prouve-t-elle les ventes (transaction observée) ? sinon une « vente » sans colonne verified=true est « estimated »
    trusted_sales: Mapped[bool] = mapped_column(Boolean, default=False)
    terms_accepted: Mapped[bool] = mapped_column(Boolean, default=False)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False)
    # connecteur API autorisé (désactivé tant que non configuré)
    api_url: Mapped[str] = mapped_column(String(500), default="")
    api_auth_header: Mapped[str] = mapped_column(String(80), default="")
    api_items_path: Mapped[str] = mapped_column(String(120), default="")
    api_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    mapping: Mapped[dict] = mapped_column(JSON, default=dict)
    notes: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


class ImportBatch(Base):
    __tablename__ = "import_batches"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_uuid)
    source_id: Mapped[str] = mapped_column(ForeignKey("sources.id", ondelete="CASCADE"))
    filename: Mapped[str] = mapped_column(String(255), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    rows: Mapped[int] = mapped_column(Integer, default=0)
    inserted: Mapped[int] = mapped_column(Integer, default=0)
    updated: Mapped[int] = mapped_column(Integer, default=0)
    duplicates: Mapped[int] = mapped_column(Integer, default=0)
    rejected: Mapped[int] = mapped_column(Integer, default=0)
    errors: Mapped[list] = mapped_column(JSON, default=list)
    counts: Mapped[dict] = mapped_column(JSON, default=dict)
    period_from: Mapped[date | None] = mapped_column(Date, nullable=True)
    period_to: Mapped[date | None] = mapped_column(Date, nullable=True)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False)


class Observation(Base):
    __tablename__ = "observations"
    __table_args__ = (UniqueConstraint("source_id", "fingerprint", name="uq_obs_source_fingerprint"),)
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_uuid)
    source_id: Mapped[str] = mapped_column(ForeignKey("sources.id", ondelete="CASCADE"), index=True)
    batch_id: Mapped[str] = mapped_column(ForeignKey("import_batches.id", ondelete="CASCADE"), index=True)
    # identifiant chez la source (sinon empreinte calculée)
    external_id: Mapped[str] = mapped_column(String(200), default="")
    fingerprint: Mapped[str] = mapped_column(String(64))
    product: Mapped[str] = mapped_column(String(300))
    brand: Mapped[str] = mapped_column(String(120), default="", index=True)
    model: Mapped[str] = mapped_column(String(160), default="")
    size: Mapped[str] = mapped_column(String(40), default="")
    category: Mapped[str] = mapped_column(String(120), default="", index=True)
    country: Mapped[str] = mapped_column(String(2), index=True)
    platform: Mapped[str] = mapped_column(String(60), default="")
    price: Mapped[float] = mapped_column(Float)
    currency: Mapped[str] = mapped_column(String(3), default="EUR")
    status: Mapped[str] = mapped_column(String(20), index=True)
    verification: Mapped[str] = mapped_column(String(20), default="unverified")
    # date de la transaction (vente) ou de l'observation (annonce)
    observed_at: Mapped[date] = mapped_column(Date, index=True)
    listed_at: Mapped[date | None] = mapped_column(Date, nullable=True)
    condition: Mapped[str] = mapped_column(String(60), default="")
    url: Mapped[str] = mapped_column(String(500), default="")
    evidence: Mapped[str] = mapped_column(Text, default="")
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    imported_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


class AnalysisRun(Base):
    __tablename__ = "analysis_runs"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_uuid)
    trigger: Mapped[str] = mapped_column(String(20))  # manual | import | daily | cli
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    status: Mapped[str] = mapped_column(String(20), default="running")
    error: Mapped[str] = mapped_column(Text, default="")
    summary: Mapped[dict] = mapped_column(JSON, default=dict)


class NicheSnapshot(Base):
    """Résultat d'une niche pour une analyse donnée : sert au classement courant ET à l'historique."""

    __tablename__ = "niche_snapshots"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    run_id: Mapped[str] = mapped_column(ForeignKey("analysis_runs.id", ondelete="CASCADE"), index=True)
    niche_id: Mapped[str] = mapped_column(String(300), index=True)
    label: Mapped[str] = mapped_column(String(300))
    level: Mapped[str] = mapped_column(String(30))
    brand: Mapped[str] = mapped_column(String(120), default="")
    category: Mapped[str] = mapped_column(String(120), default="")
    score: Mapped[float] = mapped_column(Float)
    confidence: Mapped[float] = mapped_column(Float)
    klass: Mapped[str] = mapped_column(String(20))
    sold30: Mapped[int] = mapped_column(Integer, default=0)
    median_price: Mapped[float | None] = mapped_column(Float, nullable=True)
    max_buy: Mapped[float | None] = mapped_column(Float, nullable=True)
    metrics: Mapped[dict] = mapped_column(JSON, default=dict)


class Setting(Base):
    __tablename__ = "settings"
    key: Mapped[str] = mapped_column(String(60), primary_key=True)
    value: Mapped[dict] = mapped_column(JSON)
