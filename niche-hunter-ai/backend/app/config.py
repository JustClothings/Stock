"""Configuration par variables d'environnement (aucun secret dans le code)."""
import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parents[2]
DATA_DIR = Path(os.getenv("NH_DATA_DIR", BASE_DIR / "data"))
DATA_DIR.mkdir(parents=True, exist_ok=True)

# SQLite par défaut (local, tests) ; PostgreSQL en production : postgresql+psycopg://user:pass@host/db
DATABASE_URL = os.getenv("DATABASE_URL", f"sqlite:///{DATA_DIR / 'niche_hunter.db'}")
if DATABASE_URL.startswith("postgres://"):  # format fourni par certains hébergeurs
    DATABASE_URL = DATABASE_URL.replace("postgres://", "postgresql+psycopg://", 1)

FRONTEND_DIST = Path(os.getenv("NH_FRONTEND_DIST", BASE_DIR / "frontend" / "dist"))
# analyse automatique quotidienne dans le processus serveur (désactivable : NH_SCHEDULER=0)
SCHEDULER_ENABLED = os.getenv("NH_SCHEDULER", "1") == "1"
SCHEDULE_HOUR_UTC = int(os.getenv("NH_SCHEDULE_HOUR_UTC", "4"))
MAX_UPLOAD_BYTES = int(os.getenv("NH_MAX_UPLOAD_MB", "20")) * 1_000_000
# jeton optionnel : si défini, toutes les routes /api (sauf /api/health) exigent l'en-tête « Authorization: Bearer <jeton> »
API_TOKEN = os.getenv("NH_API_TOKEN", "")
