# Achat-Revente · Dashboard & suivi produits

Application web (installable sur téléphone et ordinateur) pour piloter une activité d'achat-revente :
suivre chaque article de l'achat à la vente, calculer marges et ROI, et repérer le stock qui dort.

## Fonctionnalités

**Dashboard**
- Indicateurs : chiffre d'affaires, bénéfice net (après dépenses), marge, ROI, valeur du stock, montant investi, taux d'écoulement, délai moyen de vente
- Objectif de bénéfice mensuel avec barre de progression
- Graphiques : CA et bénéfice par mois, répartition du stock par statut, bénéfice par plateforme et par catégorie
- Top ventes et alertes de **stock dormant** (articles invendus depuis X jours)
- Filtre de période : 30 jours, 90 jours, 12 mois, année en cours, tout

**Suivi des articles (Stock)**
- Fiche complète : nom, marque, catégorie, taille, état, photo, SKU, prix et frais d'achat, source, prix affiché, plateformes de mise en vente, notes
- Statuts : En stock → En vente → Réservé → Vendu / Retourné
- Bénéfice estimé avant la vente (selon la commission de la plateforme), âge de chaque article
- Recherche, filtres (statut, catégorie, plateforme), tri par colonne
- Actions rapides : marquer vendu (commission calculée automatiquement), modifier, dupliquer, supprimer
- Export CSV compatible Excel

**Ventes** : historique avec frais, bénéfice, ROI et délai de vente par article.

**Dépenses** : frais généraux (emballages, essence, boosts, abonnements…) déduits du bénéfice net.

**Réglages** : plateformes et commissions (Vinted, Leboncoin, eBay, Vestiaire Collective, Depop…), catégories,
seuil de stock dormant, objectif mensuel, sauvegarde/restauration JSON, données de démo.

**Synchronisation Google Sheets** (Réglages) : colle le lien d'une feuille partagée en lecture
(« Tous les utilisateurs disposant du lien »). Les lignes sont importées à chaque ouverture de l'app ou via « Synchroniser » :
prix de vente rempli (ou statut « Vendu ») → vendu, sinon → en cours d'achat. Colonnes reconnues : Référence / Modèle, Photo,
Date d'Achat, Prix d'Achat, Frais, Date de Vente, Prix de Vente, Statut. La feuille fait foi pour ces champs.

**Vinted AI Fast Buy** (onglet *Fast Buy*) : repérer vite les bonnes affaires, en vérifier l'authenticité et la rentabilité,
puis rejoindre en un clic le parcours d'achat **officiel** de Vinted. Détails plus bas.

Mode clair / sombre, interface responsive avec barre de navigation mobile, fonctionne hors-ligne (PWA).

## Vinted AI Fast Buy

**Chaîne de traitement** (`src/fastbuy/`) : source → déduplication → analyse préliminaire locale (< 1 ms, sans réseau)
→ file prioritaire d'analyses IA (asynchrone, concurrence réglable) → notification → récapitulatif → validation humaine → annonce officielle Vinted.

- **Critères** : plusieurs recherches (marques, modèles, tailles, catégories, états, prix max, mots-clés, mots exclus,
  bénéfice minimum en € et marge minimum en %).
- **Analyse préliminaire** : coût total (prix + protection acheteur + port), prix de revente de référence (cache alimenté par
  tes références et l'historique de tes ventes), marge, score d'authenticité heuristique (mots suspects, prix anormalement bas,
  photos, vendeur, marques très contrefaites), verdict et priorité.
- **Analyse IA (Claude)** : identification produit/marque/modèle, examen des photos, risque de contrefaçon, cohérence du prix,
  estimation de revente, résumé. Rapide et automatique, ou **approfondie à la demande** (points à contrôler, questions au vendeur).
  Clé API Anthropic à saisir dans *Fast Buy → Réglages* (stockée dans le navigateur, exclue des sauvegardes). Le SDK n'est chargé qu'à la première analyse.
- **Délai maximal de traitement** configurable : si l'IA n'a pas fini à temps, la notification part avec l'analyse préliminaire
  et l'IA la met à jour ensuite. Onglet *Performances* : médiane / 95e centile de chaque étape et taux de respect du délai.
- **Notifications** : système (avec image, priorité, lien direct vers le récapitulatif), sons distincts opportunité / urgente /
  risque de contrefaçon, vibration, bannière dans l'app. Option « garder l'écran allumé ».
- **Achat** : « ACHETER MAINTENANT » ouvre le récapitulatif ; « VALIDER L'ACHAT » (case à cocher obligatoire, deuxième case si
  risque de contrefaçon) ouvre **la page officielle de l'annonce** sur Vinted. Tu y cliques toi-même sur *Acheter*, vérifies le
  montant et confirmes le paiement. Au retour, « J'ai acheté » crée l'article dans le stock (statut « En cours d'achat »).

**Ce que le module ne fait jamais** : passer commande, accéder à un moyen de paiement, stocker des données bancaires,
valider un paiement ou une authentification bancaire, interroger Vinted automatiquement.

**Sources d'annonces (autorisées uniquement)** : Vinted ne propose pas d'API publique de recherche et ses conditions interdisent la
collecte automatisée ; l'app n'interroge donc jamais Vinted et refuse une URL Vinted comme flux. Les annonces arrivent par :
1. les alertes officielles de Vinted (recherches enregistrées) puis **Partager → Achat-Revente** (Android, app installée ;
   `share_target` du manifeste) ou lien collé dans « Analyser une annonce » (avec prix et captures d'écran possibles) ;
2. sur iPhone, un Raccourci qui ouvre `https://<app>/?share_url=<lien>` ;
3. un **flux JSON autorisé** (ton serveur, un partenaire…) interrogé toutes les N secondes (15 s minimum), avec ETag/304,
   respect de `Retry-After` et ralentissement automatique en cas d'erreur. Format : tableau ou `{ "items": [...] }` avec
   `id, url, title, description, brand, model, size, category, condition, price, shipping, photos, seller { login, rating, reviews }, created_at, is_sold`.
   Le serveur doit autoriser le CORS.

**Limites** : sans serveur de push, la surveillance et les notifications fonctionnent tant que l'app est ouverte (premier plan
ou arrière-plan récent) ; sur iPhone, installer l'app sur l'écran d'accueil (iOS 16.4+). Les scores sont des aides à la
décision, pas une authentification certifiée.

## Niche Hunter AI — application complète (`niche-hunter-ai/`)

Application full-stack autonome (FastAPI + Pandas + PostgreSQL/SQLite, React + Tailwind + Chart.js) : voir [`niche-hunter-ai/README.md`](niche-hunter-ai/README.md).
Le module ci-dessous est la version navigateur publiée comme site Claude.

## Niche Hunter AI (version navigateur)

Onglet **Niches** (`src/niche/`) : découvre seul des niches de revente rentables — y compris des produits auxquels on ne pense pas
(gourdes inox, lampes frontales, foulards en soie, mousquetons…) — **uniquement à partir de données observées**.

**Données (aucun chiffre inventé)**
- Sources : **Comps** (API d'historique de prix vendus, FR/DE/IT/ES/NL/PL/UK), **PLOTT Data** (jeux d'annonces CSV), toute autre API JSON
  ou export CSV/JSON autorisé, et **tes propres ventes** (ajoutées automatiquement). Chaque source exige que tu acceptes ses conditions d'utilisation ;
  l'app n'interroge jamais Vinted et refuse toute URL Vinted. Correspondance des colonnes configurable (détection automatique des en-têtes).
- Quatre statuts strictement séparés : **vente confirmée**, **annonce disparue**, **annonce supprimée**, **annonce active**.
  Une « vente » d'un fournisseur n'est comptée confirmée que si tu as coché « le fournisseur observe réellement les ventes » ; sinon elle est rangée
  en disparue. Deux instantanés successifs d'un même périmètre détectent les disparitions — jamais comptées comme ventes. Favoris affichés à part, jamais comptés comme achats.
- Lignes incomplètes (prix, date, statut inconnu, devise non EUR) rejetées et comptées, jamais complétées.
- Observations stockées dans IndexedDB (hors sauvegarde JSON) ; clés API des fournisseurs sur l'appareil uniquement.

**Découverte** : extraction des types de produits récurrents (mots / paires de mots des titres vendus) par catégorie, plus niches par marque et par
catégorie, fusion des niches qui recouvrent les mêmes ventes. Aucune liste de marques imposée. Exploration automatique : recherches transverses
(vintage, technique, sport, accessoires, collection, petits équipements) × marchés (FR puis DE, IT, ES…) auprès des API configurées, avec délai et quota par source.
L'IA (Claude) peut proposer des **pistes non évidentes** à partir des statistiques réelles : ce sont des hypothèses sans chiffre, ajoutées à l'exploration.

**Statistiques par niche et par marché** (avec taille d'échantillon, période couverte et date de mise à jour) : ventes confirmées 7/30/90 j, prix
vendus min / Q1 / médiane / Q3 / max, délai médian avant vente, tendance (si ≥ 60 j de données), annonces actives (vues ≤ 14 j), mois d'offre.

**Rentabilité** : bénéfice net = revente prudente (Q1 des ventes confirmées) − achat visé (Q1 des annonces actives) − protection acheteur − port
− commission − préparation. **Indice /100** (demande, vitesse, marge, concurrence, fiabilité des données, qualité/état) affiché à côté d'une
**confiance statistique** distincte : l'indice n'est pas une probabilité de vente.

**Tableau de bord** : pépites, top 20, nouvelles niches, forte demande, faible concurrence, sous-évaluées, marques émergentes, catégories en
progression, produits à éviter ; comparaison européenne ; annonces sous-évaluées avec **analyse photo** (score produit — IA vision ou état déclaré,
signalé — et score de présentation mesuré : luminosité, netteté, contraste, résolution, nombre de photos) pour repérer les annonces mal présentées en bon état.

**Apprentissage mensuel** : les prévisions sont figées puis comparées aux ventes confirmées des 30 jours suivants (erreur moyenne, erreur de prix,
taux de réussite, corrélation de rang, corrélation de chaque composante), niches devenues saturées, nouvelles tendances ; poids ajustés **seulement
après validation**. Chaque niche peut être validée / rejetée / mise sous surveillance avec un retour terrain.

**Intégration Fast Buy** : « Surveiller dans Fast Buy » crée une recherche (mots-clés, prix max, marge) et un prix de référence issu des ventes confirmées.

## Accès privé

*Réglages → Accès privé* : un code d'accès (6 caractères min.) est demandé à l'ouverture de l'app sur l'appareil.
- Code vérifié localement (PBKDF2-SHA-256, 210 000 itérations, sel aléatoire) : jamais stocké en clair.
- L'application et ses moteurs (Fast Buy, Niche Hunter) ne sont chargés qu'après déverrouillage.
- Verrouillage automatique après 5 min, 15 min ou 1 h d'inactivité ou d'app en arrière-plan ; bouton « Verrouiller maintenant ».
- Après 5 codes faux : attente croissante (30 s, 1 min, 2 min… jusqu'à 15 min).
- Le site demande aux moteurs de recherche de ne pas l'indexer (`robots.txt`, balise `noindex`).

**Limite** : l'app est un site statique (GitHub Pages). Le code protège l'interface et les données stockées sur l'appareil ; il ne rend pas
l'adresse du site privée et ne chiffre pas les données locales. Pour un site réellement inaccessible aux inconnus, il faut un hébergement
avec contrôle d'accès côté serveur (ex. GitHub Pages privé sur une offre GitHub Enterprise, ou un proxy d'authentification type Cloudflare Access).

## Données

Toutes les données sont stockées **localement dans le navigateur** (localStorage) : rien n'est envoyé sur un serveur.
Pense à exporter régulièrement une sauvegarde JSON depuis *Réglages* (et pour transférer tes données vers un autre appareil).

## Lancer en local

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # build de production dans dist/
npm test         # tests du module Fast Buy (Vitest)
```

## Mise en ligne (GitHub Pages)

Le workflow `.github/workflows/deploy.yml` publie automatiquement l'application à chaque push sur `main` :

1. Dans le dépôt GitHub : **Settings → Pages → Source : GitHub Actions**
2. Fusionner sur `main` → l'application est disponible sur `https://<compte>.github.io/<depot>/`
3. Sur téléphone, ouvrir le lien puis « Ajouter à l'écran d'accueil » pour l'installer comme une app.

## Stack

React 19, TypeScript, Vite, Recharts, lucide-react, SDK Anthropic (Claude) + Zod pour l'analyse IA, Vitest.
