from datetime import date

import pandas as pd
import pytest

from app.importer import import_dataframe, read_table
from app.models import Observation, Source


def src(db, trusted=False, terms=True):
    s = Source(name="t", trusted_sales=trusted, terms_accepted=terms)
    db.add(s)
    db.commit()
    return s


def test_vente_confirmee_seulement_si_verifiee(db):
    df = read_table("v.csv", b"id,product,price,sale_date,verified,country\n1,Sac,20,2026-11-01,true,FR\n2,Sac,21,2026-11-02,false,FR\n3,Sac,22,2026-11-03,,FR\n")
    b = import_dataframe(db, df, src(db))
    assert b.counts["sold_confirmed"] == 1 and b.counts["estimated"] == 2
    b2 = import_dataframe(db, df.drop(columns=["verified"]), src(db, trusted=True))
    assert b2.counts["sold_confirmed"] == 3


def test_disparue_et_supprimee_ne_sont_pas_des_ventes(db):
    df = read_table("a.csv", "id;titre;prix;statut;date_observation\n1;Gourde;5;disparu;01/11/2026\n2;Gourde;6;supprimé;02/11/2026\n3;Gourde;7;actif;03/11/2026\n".encode())
    b = import_dataframe(db, df, src(db, trusted=True))
    assert b.counts == {"sold_confirmed": 0, "active": 1, "disappeared": 1, "deleted": 1, "estimated": 0}
    assert db.query(Observation).filter_by(external_id="1").one().observed_at == date(2026, 11, 1)


def test_rejets_sans_invention(db):
    df = pd.DataFrame([
        {"product": "A", "price": "", "status": "active", "observed_date": "2026-11-01"},
        {"product": "B", "price": "5", "status": "favori", "observed_date": "2026-11-01"},
        {"product": "C", "price": "5", "status": "active", "observed_date": ""},
        {"product": "D", "price": "1.234,5", "status": "active", "observed_date": "2026-11-01"},
    ])
    b = import_dataframe(db, df, src(db))
    assert b.inserted == 1 and b.rejected == 3
    assert {e["raison"].split(" ")[0] for e in b.errors} == {"prix", "statut", "date"}
    assert db.query(Observation).one().price == 1234.5


def test_doublons_et_vente_jamais_retrogradee(db):
    s = src(db, trusted=True)
    sale = pd.DataFrame([{"id": "9", "product": "Sac", "price": "20", "sale_date": "2026-11-01"}])
    import_dataframe(db, sale, s)
    again = import_dataframe(db, pd.concat([sale, sale]), s)
    assert again.duplicates >= 1 and again.inserted == 0
    later = pd.DataFrame([{"id": "9", "product": "Sac", "price": "20", "status": "active", "observed_date": "2026-11-05"}])
    b = import_dataframe(db, later, s)
    assert b.duplicates == 1
    assert db.query(Observation).one().status == "sold_confirmed"


def test_pays_detectes_et_conditions_obligatoires(db):
    df = pd.DataFrame([{"product": "X", "price": "5", "status": "active", "observed_date": "2026-11-01", "url": "https://www.vinted.de/items/123-x"},
                       {"product": "Y", "price": "5", "status": "active", "observed_date": "2026-11-01", "pays": "Italie"}])
    import_dataframe(db, df, src(db))
    assert sorted(o.country for o in db.query(Observation)) == ["DE", "IT"]
    with pytest.raises(ValueError, match="conditions"):
        import_dataframe(db, df, src(db, terms=False))


def test_formats_json_et_modeles_mvp(db):
    df = read_table("x.json", b'{"items":[{"source_record_id":"a1","product_name":"Gourde","model":"TK","asking_price":"9","observed_date":"2026-11-02","status":"active","country":"ES"}]}')
    import_dataframe(db, df, src(db))
    o = db.query(Observation).one()
    assert (o.external_id, o.product, o.price, o.country) == ("a1", "Gourde TK", 9.0, "ES")
