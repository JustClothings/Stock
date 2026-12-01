# Niche Hunter AI

Outil personnel qui **découvre seul** les meilleures niches d’achat-revente à partir de **ventes réellement observées** sur les
marketplaces européennes (Vinted FR, DE, IT, ES, BE, NL…), calcule le **prix d’achat maximum**, la **marge**, le **risque d’invendu**,
et repère les **annonces sous leur valeur** — sans jamais inventer une vente.

- Backend : Python · FastAPI · Pandas · SQLAlchemy (SQLite en local, PostgreSQL en production)
- Frontend : React · TypeScript · Tailwind CSS · Chart.js (thème sombre)
- Automatisation : analyse quotidienne intégrée + analyse en temps réel à chaque import + workflow GitHub Actions optionnel
- Coût : 0 € (open source, traitements locaux, imports autorisés)

## Démarrage rapide (local, 5 minutes)

Prérequis : **Python 3.11+** et **Node.js 20+**.

```bash
cd niche-hunter-ai

# 1. Interface
cd frontend && npm install && npm run build && cd ..

# 2. Serveur
cd backend
python -m venv .venv
source .venv/bin/activate            # Windows PowerShell : .venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --port 8000
```

Ouvre **http://127.0.0.1:8000**. La base SQLite est créée dans `niche-hunter-ai/data/niche_hunter.db`.
Documentation interactive de l’API : http://127.0.0.1:8000/docs.

Pour essayer sans données : *Dashboard → Charger la démo (fictive)*. Les données de démo utilisent des marques inventées,
portent le badge **DÉMO · fictif** partout et se suppriment en un clic.

Développement de l’interface avec rechargement à chaud : `cd frontend && npm run dev` (http://localhost:5173, l’API est relayée vers le port 8000).

## Utilisation

1. **Données → Nouvelle source** : nomme-la, indique si elle **prouve les ventes**, confirme que tu as le droit d’utiliser ces données.
2. **Importer** un CSV ou JSON (modèles téléchargeables dans l’interface et dans `backend/samples/`). Les colonnes sont reconnues
   automatiquement (français / anglais, y compris les modèles du MVP : `product_name`, `asking_price`, `observed_date`, `verified`…).
3. L’analyse se relance **immédiatement** (mode temps réel) : validation, doublons, statistiques, scores, opportunités.
4. **Radar / Classement** : niches découvertes, **Acheter** : annonces sous leur prix maximum, **Comparer** : 2 à 4 produits,
   marques, catégories, pays ou périodes, **Historique** : évolution des ventes, prix et analyses.

En ligne de commande :

```bash
python -m app.cli import mes_ventes.csv --source "Mes ventes" --trusted   # import + analyse
python -m app.cli analyze                                                 # analyse complète
python -m app.cli sync                                                    # connecteurs API activés + analyse
```

## Règles de données (non négociables)

| Statut | Signification | Compté comme vente ? |
|---|---|---|
| `sold_confirmed` | Vente confirmée (preuve ligne par ligne `verified=true`, ou source déclarée « prouve les ventes ») | **Oui** |
| `active` | Annonce active | Non (offre / concurrence) |
| `disappeared` | Annonce disparue sans preuve de vente | **Jamais** |
| `deleted` | Annonce supprimée | Non |
| `estimated` | Donnée estimée ou vente non vérifiée | **Jamais** |

Chaque observation porte : identifiant, produit, marque, modèle, taille, catégorie, pays, prix, devise, date de transaction ou d’observation,
date de mise en ligne, état, plateforme, source, **niveau de vérification** (`verified`, `declared`, `unverified`, `estimated`) et preuve.

- Une ligne incomplète (prix, date, statut inconnu, date future) est **rejetée** avec sa raison — jamais complétée.
- Doublons : même identifiant chez la même source (ou même empreinte de contenu) ; une annonce revue met à jour son statut,
  mais une vente confirmée n’est **jamais** rétrogradée par un import.
- Devises : seules les observations dans la devise de référence entrent dans les calculs (aucune conversion inventée).
- Une vente non vérifiée peut être **confirmée à la main** (Données → Observations) en saisissant sa preuve.
- Toute statistique affiche sa taille d’échantillon, sa période couverte et ses sources ; toute composante non mesurable vaut 0 et est signalée.

## Les quatre moteurs

| Moteur | Fichier | Rôle |
|---|---|---|
| Niche Discovery | `engines/discovery.py` | Explore toutes les données, sans liste fournie : catégories, marques, **références précises** (marque + modèle), référence + **taille**, référence + **état**, et **types de produit** tirés des titres vendus. Élimine les niches peu documentées (< N ventes confirmées sur 90 j) et fusionne les quasi-doublons en gardant la plus précise. |
| Demand Analysis | `engines/demand.py` | Ventes confirmées 7/30/90 j, prix médian / moyen / quartiles, évolution des prix (30 j vs 31-90 j), régularité (semaines avec ventes sur 12), délai médian de revente, annonces actives (vues ≤ 14 j), ratio ventes / annonces, tendance (30 j vs 30 j précédents, si 60 j couverts). Disparitions, suppressions et estimations comptées à part. |
| Price Hunter | `engines/pricing.py` | Revente prudente (1er quartile des ventes), revente médiane, **prix d’achat maximum**, marge brute, marge nette au prix d’achat type (1er quartile des annonces), frais, risque d’invendu, rentabilité. |
| Deal Scanner | `engines/deals.py` | Annonces actives sous le prix maximum de leur niche (ou anormalement basses → risque élevé), écarts entre pays, bénéfice estimé et **justificatif** (échantillon, période, sources). Aucun achat automatique. |

**Prix d’achat maximum** = revente prudente − frais − coûts supplémentaires − marge minimale. La protection acheteur dépendant du prix,
l’équation est résolue exactement ; arrondi au 0,50 € inférieur. Une marge minimale en % du coût peut s’ajouter.

## Score de rentabilité /100 et confiance

| Composante | Points | Mesure |
|---|---|---|
| Volume de ventes | 25 | ventes confirmées 30 j (échelle logarithmique, 30/mois = plein) |
| Régularité | 15 | part des semaines avec au moins une vente (12 dernières) |
| Marge potentielle | 20 | marge nette (% et €) au prix d’achat type observé |
| Vitesse de revente | 15 | délai médian (2 j = plein, 60 j = 0) |
| Évolution de la demande | 10 | tendance des ventes et des prix |
| Concurrence | 10 | ventes 30 j / annonces actives |
| Qualité des données | 5 | taille d’échantillon, vérification, période couverte |

Classes initiales (à calibrer dans Réglages) : **85-100 prioritaire**, **70-84 intéressante**, **50-69 à surveiller**, **< 50 peu intéressante**.
Garde-fous : moins de 10 ventes observées ou bénéfice négatif au prix d’achat type → jamais « prioritaire » ni « intéressante ».
L’**indice de confiance** (0-100 %) est indépendant du score : échantillon × période couverte × part de ventes vérifiées.

## Automatisation

- **Mode automatique** : le serveur lance chaque jour (heure UTC `NH_SCHEDULE_HOUR_UTC`, défaut 4 h) la synchronisation des connecteurs
  API activés puis l’analyse complète ; chaque analyse est historisée (niches, scores, opportunités).
- **Mode temps réel** : chaque import, suppression ou vérification relance l’analyse.
- **GitHub Actions** (`.github/workflows/niche-hunter.yml`, optionnel) : tests à chaque modification ; analyse quotidienne planifiée
  uniquement si le secret `NH_DATABASE_URL` pointe vers ta base PostgreSQL (utile quand l’hébergement gratuit se met en veille).

Performance mesurée : 30 000 observations → import 2,6 s, analyse complète 7 s (500 niches).

## Sources de données

Autorisées : exports de transactions, fichiers CSV/JSON de fournisseurs disposant des droits, tes ventes personnelles, contributions
communautaires autorisées, API d’un fournisseur dont tu as les droits (connecteur générique `connectors/http_json.py`, désactivé
tant qu’il n’est pas configuré ; la clé est lue dans une variable d’environnement, jamais stockée en base).

**Aucune API gratuite de ventes Vinted n’est connue** : aucune n’est préconfigurée, et toute URL Vinted est refusée (pas d’API publique
de ventes, collecte automatisée interdite par ses conditions). Ajouter un fournisseur = une classe `Connector` (`connectors/base.py`),
sans toucher aux moteurs.

## Tests

```bash
cd backend && pip install -r requirements-dev.txt && python -m pytest -q
```

19 tests : règles de statut et de vérification, rejets, doublons, détection des pays, formats CSV/JSON, fenêtres 7/30/90 j, tendance,
formule du prix maximum, pondération et plafonds du score, découverte autonome, deal scanner, parcours API complet, jeton d’accès.
Le parcours complet a aussi été validé sur PostgreSQL 16.

## Arborescence

```
niche-hunter-ai/
├── backend/
│   ├── app/
│   │   ├── main.py            API FastAPI + service de l’interface + planificateur quotidien
│   │   ├── models.py          tables : sources, imports, observations, analyses, snapshots, réglages
│   │   ├── importer.py        lecture CSV/JSON, détection des colonnes, validation, doublons, vérification
│   │   ├── settings.py        coûts, marge, pondération, seuils (modifiables dans l’interface)
│   │   ├── demo.py            données de démonstration FICTIVES
│   │   ├── cli.py             commandes analyze / sync / import
│   │   ├── config.py, db.py   configuration par variables d’environnement, base de données
│   │   ├── connectors/        interface Connector + connecteur API JSON autorisé
│   │   └── engines/           discovery, demand, pricing, deals, scoring, compare, runner
│   ├── tests/                 pytest
│   ├── samples/               modèles CSV
│   └── requirements*.txt
├── frontend/                  React + TypeScript + Tailwind + Chart.js
│   └── src/pages/             Dashboard, Radar, Compare, Buy, Ranking, Data, History, Settings
├── docs/DEPLOIEMENT.md        plan de déploiement gratuit
├── Dockerfile, .env.example
```

## Sécurité

Usage personnel. Si l’app est accessible sur Internet, définis `NH_API_TOKEN` (toutes les routes `/api` l’exigent, à saisir dans
Réglages → Accès), utilise HTTPS (fourni par les hébergeurs listés) et PostgreSQL avec sauvegardes. Les imports sont limités en taille
(`NH_MAX_UPLOAD_MB`). N’importe pas de données personnelles inutiles (noms ou adresses d’acheteurs).

## Limites connues

- Les statistiques ne valent que ce que valent les données importées : sans ventes confirmées, pas de niche.
- Pas de conversion de devises ; pas de rapprochement flou des variantes (« TK Wide » ≠ « TKWide ») au-delà de la normalisation (casse, accents).
- Le score est descriptif et calibrable : il classe, il ne prédit pas une vente.
- L’analyse est recalculée entièrement à chaque import (quelques secondes jusqu’à ~30 000 lignes).
- Le Dockerfile n’a pas pu être construit dans l’environnement de développement (pas de démon Docker) ; l’app a été testée sans Docker, sur SQLite et PostgreSQL.
