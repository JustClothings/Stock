from datetime import date, timedelta

import pandas as pd
import pytest

from app.engines.deals import scan_deals
from app.engines.demand import demand_stats
from app.engines.discovery import discover, tokens
from app.engines.pricing import buy_cost, max_buy_price, price_hunter, resale_costs
from app.engines.scoring import score_niche
from app.settings import DEFAULTS

NOW = date(2026, 12, 1)


def obs(n=1, status="sold_confirmed", days=5, price=20.0, listed=10, **kw):
    base = dict(id="x", source_id="s", source_name="test", product="Gourde inox", brand="Klean", model="TKWide", size="", category="Gourdes",
                country="FR", platform="", currency="EUR", status=status, verification="verified", condition="", url="", is_demo=False)
    rows = []
    for i in range(n):
        d = NOW - timedelta(days=days if isinstance(days, int) else days[i])
        rows.append({**base, **kw, "id": f"{status}{i}{days}{price}", "price": price if isinstance(price, float) else price[i],
                     "observed_at": d, "listed_at": d - timedelta(days=listed) if listed is not None else None})
    return pd.DataFrame(rows)


def test_disparitions_jamais_comptees_comme_ventes():
    df = pd.concat([obs(3, days=2), obs(4, status="disappeared", days=3), obs(2, status="estimated", days=4), obs(2, status="active", days=1)])
    d = demand_stats(df, NOW)
    assert (d["sold7"], d["sold30"], d["sold90"]) == (3, 3, 3)
    assert d["disappeared30"] == 4 and d["estimated90"] == 2 and d["active"] == 2
    assert d["median_days_to_sell"] == 10


def test_fenetres_7_30_90_et_tendance():
    df = pd.concat([obs(1, days=3), obs(1, days=10), obs(1, days=20), obs(1, days=45), obs(1, days=80, listed=20)])
    d = demand_stats(df, NOW)
    assert (d["sold7"], d["sold30"], d["sold90"]) == (1, 3, 5)
    assert d["trend"] == 2.0  # 3 ventes (0-30 j) vs 1 (30-60 j), 100 jours couverts
    assert demand_stats(obs(4, days=[1, 2, 3, 4]), NOW)["trend"] is None  # couverture insuffisante


def test_prix_achat_max_respecte_la_formule():
    s = {**DEFAULTS, "min_margin_eur": 8, "min_margin_pct": 0}
    b = max_buy_price(30.0, s)
    # bénéfice au prix max ≥ marge minimale, et 0,50 € de plus la ferait passer sous le seuil
    assert 30 - buy_cost(b, s) - resale_costs(30, s) >= 8
    assert 30 - buy_cost(b + 0.5, s) - resale_costs(30, s) < 8
    assert max_buy_price(5.0, s) == 0
    assert max_buy_price(None, s) is None


def test_score_ponderation_et_classe_plafonnee():
    df = pd.concat([obs(8, days=list(range(1, 9))), obs(6, status="active", days=1, price=6.0)])
    d = demand_stats(df, NOW)
    p = price_hunter(d, DEFAULTS)
    sc = score_niche(d, p, DEFAULTS["weights"], DEFAULTS["classes"])
    assert set(sc["parts"]) == set(DEFAULTS["weights"])
    assert all(0 <= sc["parts"][k] <= DEFAULTS["weights"][k] for k in sc["parts"])
    assert sc["klass"] in ("a_surveiller", "peu_interessante")  # < 10 ventes : jamais prioritaire
    assert 0 <= sc["confidence"] <= 100


def test_composante_absente_vaut_zero_et_est_signalee():
    d = demand_stats(obs(12, days=list(range(1, 13)), listed=None), NOW)
    sc = score_niche(d, price_hunter(d, DEFAULTS), DEFAULTS["weights"], DEFAULTS["classes"])
    assert sc["parts"]["speed"] == 0 and sc["parts"]["competition"] == 0
    assert any("vitesse" in m for m in sc["missing"]) and any("concurrence" in m for m in sc["missing"])


def test_decouverte_autonome_reference_precise_et_type_produit():
    df = pd.concat([
        obs(8, days=list(range(1, 9)), size="42"),
        obs(6, days=list(range(1, 7)), brand="", model="", product="Mousqueton inox escalade", category="Randonnée"),
        obs(1, days=3, brand="Nike", model="Air", product="Basket Nike Air", category="Chaussures"),
    ]).reset_index(drop=True)
    ids = [n.id for n in discover(df, NOW, 5, 100)]
    assert any(i.startswith("ref|klean|tkwide") or i.startswith("refsize|klean|tkwide|42") for i in ids)
    assert any(i.startswith("type|randonnee|") and "mousqueton" in i for i in ids)
    assert not any("nike" in i for i in ids)  # une seule vente : niche peu documentée éliminée
    assert tokens("Lot de 2 T-shirts NOIRS taille M") == ["shirt"]


def test_deal_scanner_justifie_et_filtre():
    sold = obs(12, days=list(range(1, 13)), price=[20.0 + i for i in range(12)])
    act = obs(3, status="active", days=1, price=[5.0, 25.0, 3.0])
    df = pd.concat([sold, act]).reset_index(drop=True)
    d = demand_stats(df, NOW)
    p = price_hunter(d, DEFAULTS)
    niche = {"id": "n", "label": "N", "score": 60, "confidence": 80, "demand": d, "pricing": p}
    deals = scan_deals(niche, df, DEFAULTS, NOW)
    prices = sorted(x["listed_price"] for x in deals)
    assert prices == [3.0, 5.0]  # 25 € > prix max : exclu
    low = next(x for x in deals if x["listed_price"] == 3.0)
    assert low["risk"] == "élevé" and "vérifier" in low["risks"][0]
    assert "ventes confirmées" in low["evidence"]


@pytest.mark.parametrize("n", [0])
def test_frame_vide(n):
    assert discover(pd.DataFrame(), NOW, 5, 10) == []


def test_marge_negative_jamais_interessante():
    # beaucoup de ventes régulières, mais annonces actives trop chères pour un bénéfice : classe plafonnée
    df = pd.concat([obs(40, days=[1 + i * 2 for i in range(40)], price=[20.0 + i % 3 for i in range(40)]), obs(8, status="active", days=1, price=19.0)])
    d = demand_stats(df, NOW)
    p = price_hunter(d, DEFAULTS)
    assert p["net_margin"] is not None and p["net_margin"] <= 0
    sc = score_niche(d, p, DEFAULTS["weights"], {"prioritaire": 10, "interessante": 5, "a_surveiller": 1})
    assert sc["klass"] == "a_surveiller" and "négatif" in sc["class_capped"]
