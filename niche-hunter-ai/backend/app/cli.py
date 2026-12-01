"""Ligne de commande (tâches planifiées, cron, GitHub Actions).

  python -m app.cli analyze            # analyse complète (mode automatique)
  python -m app.cli sync               # synchronise les connecteurs API activés puis analyse
  python -m app.cli import FICHIER --source "Nom" [--trusted] [--country FR]
"""
import argparse
import sys
from pathlib import Path

from sqlalchemy import select

from .db import SessionLocal, init_db
from .engines.runner import run_analysis
from .importer import import_dataframe, read_table
from .models import Source


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="niche-hunter")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("analyze")
    sub.add_parser("sync")
    imp = sub.add_parser("import")
    imp.add_argument("file")
    imp.add_argument("--source", required=True)
    imp.add_argument("--trusted", action="store_true", help="la source prouve les ventes")
    imp.add_argument("--country", default="FR")
    a = ap.parse_args(argv)
    init_db()
    with SessionLocal() as db:
        if a.cmd == "import":
            src = db.scalars(select(Source).where(Source.name == a.source)).first()
            if not src:
                src = Source(name=a.source, kind="file", trusted_sales=a.trusted, terms_accepted=True)
                db.add(src)
                db.commit()
            p = Path(a.file)
            b = import_dataframe(db, read_table(p.name, p.read_bytes()), src, p.name, a.country)
            print(f"Importés {b.inserted}, mis à jour {b.updated}, doublons {b.duplicates}, rejetés {b.rejected} · {b.counts}")
            for e in b.errors[:10]:
                print(f"  ligne {e['ligne']} : {e['raison']}")
        if a.cmd == "sync":
            from .main import _sync_source  # import tardif : évite de démarrer l'API

            for src in db.scalars(select(Source).where(Source.api_enabled.is_(True))):
                try:
                    b = _sync_source(db, src)
                    print(f"{src.name} : {b.inserted} nouvelles observations")
                except Exception as e:  # noqa: BLE001
                    db.rollback()
                    print(f"{src.name} : échec ({e})", file=sys.stderr)
        r = run_analysis(db, "cli")
        print(f"Analyse {r.status} : {r.summary.get('niches', 0)} niches, {r.summary.get('opportunities', 0)} opportunités" + (f" — {r.error}" if r.error else ""))
        return 0 if r.status == "ok" else 1


if __name__ == "__main__":
    raise SystemExit(main())
