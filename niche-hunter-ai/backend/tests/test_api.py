import pytest
from fastapi.testclient import TestClient

from app.main import app


@pytest.fixture()
def client(db):
    with TestClient(app) as c:
        yield c


def test_parcours_complet_demo(client):
    assert client.get("/api/health").json()["status"] == "ok"
    d = client.get("/api/dashboard").json()
    assert d["observations"] == 0 and d["last_analysis"] is None
    r = client.post("/api/demo").json()
    assert r["inserted"] > 100 and "FICTIVES" in r["notice"]
    d = client.get("/api/dashboard").json()
    assert d["status_counts"]["sold_confirmed"] > 0 and d["niches"] > 0 and d["demo_observations"] == d["observations"]
    radar = client.get("/api/radar", params={"include_low": True}).json()
    assert radar and all(x["demo_share"] == 1 for x in radar)
    top = radar[0]
    detail = client.get(f"/api/niches/{top['id']}").json()
    assert detail["reasons"] and detail["history"] and set(detail["parts"]) == set(detail["part_labels"])
    buy = client.get("/api/buy").json()
    assert all(x["listed_price"] <= x["max_buy"] or x["risk"] == "élevé" for x in buy)
    assert all(x["is_demo"] for x in buy)
    cmp = client.get("/api/compare", params={"dim": "country", "values": ["FR", "DE"]}).json()
    assert [c["value"] for c in cmp] == ["FR", "DE"]
    cmp2 = client.get("/api/compare", params={"dim": "period", "values": ["2026-09-01:2026-09-30", "2026-10-01:2026-10-31"]})
    assert cmp2.status_code == 200
    rk = client.get("/api/ranking", params={"by": "sold30", "country": "DE"}).json()
    assert all(x["ranking_market"] == "DE" for x in rk)
    assert client.get("/api/history").json()["weekly"]
    assert client.delete("/api/demo").json()["deleted_observations"] > 0
    assert client.get("/api/dashboard").json()["observations"] == 0


def test_import_temps_reel_et_verification(client):
    s = client.post("/api/sources", json={"name": "Mes ventes", "kind": "personal", "terms_accepted": True}).json()
    csv = "id,product,brand,model,category,price,sale_date,verified\n" + "".join(f"{i},Gourde inox,Klean,TK,Gourdes,{18 + i % 5},2026-11-{10 + i:02d},{'true' if i < 6 else 'false'}\n" for i in range(8))
    r = client.post("/api/import", data={"source_id": s["id"], "default_country": "FR"}, files={"file": ("v.csv", csv, "text/csv")}).json()
    assert r["batch"]["counts"]["sold_confirmed"] == 6 and r["batch"]["counts"]["estimated"] == 2
    assert r["analysis"]["status"] == "ok"
    obs = client.get("/api/observations", params={"status": "estimated"}).json()
    assert obs["total"] == 2
    oid = obs["items"][0]["id"]
    assert client.post(f"/api/observations/{oid}/verify", json={"verified": True, "evidence": ""}).status_code == 400
    assert client.post(f"/api/observations/{oid}/verify", json={"verified": True, "evidence": "Facture n°12"}).json()["status"] == "sold_confirmed"
    imports = client.get("/api/imports").json()
    assert imports[0]["rows"] == 8
    assert client.delete(f"/api/imports/{imports[0]['id']}").json()["deleted_observations"] == 8


def test_sources_refuse_vinted_et_reglages(client):
    r = client.post("/api/sources", json={"name": "x", "kind": "api", "api_url": "https://www.vinted.fr/api/v2/catalog/items"})
    assert r.status_code == 400 and "Vinted" in r.json()["detail"]
    assert client.put("/api/settings", json={"min_sales": 3}).json()["min_sales"] == 3
    assert client.put("/api/settings", json={"inconnu": 1}).status_code == 400
    assert client.get("/api/templates/ventes.csv").text.startswith("external_id,product")


def test_jeton_obligatoire_si_configure(client, monkeypatch):
    import app.main as m

    monkeypatch.setattr(m, "API_TOKEN", "secret")
    assert client.get("/api/dashboard").status_code == 401
    assert client.get("/api/dashboard", headers={"Authorization": "Bearer secret"}).status_code == 200
    assert client.get("/api/health").status_code == 200
