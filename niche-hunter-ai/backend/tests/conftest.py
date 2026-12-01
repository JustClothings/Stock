import os
import sys
import tempfile
from pathlib import Path

# base de test isolée, sans planificateur
os.environ["NH_DATA_DIR"] = tempfile.mkdtemp(prefix="nh-test-")
os.environ["NH_SCHEDULER"] = "0"
os.environ.pop("NH_API_TOKEN", None)
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import pytest  # noqa: E402

from app.db import Base, SessionLocal, engine, init_db  # noqa: E402


@pytest.fixture()
def db():
    init_db()
    s = SessionLocal()
    yield s
    s.close()
    Base.metadata.drop_all(bind=engine)
