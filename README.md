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

Mode clair / sombre, interface responsive avec barre de navigation mobile, fonctionne hors-ligne (PWA).

## Données

Toutes les données sont stockées **localement dans le navigateur** (localStorage) : rien n'est envoyé sur un serveur.
Pense à exporter régulièrement une sauvegarde JSON depuis *Réglages* (et pour transférer tes données vers un autre appareil).

## Lancer en local

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # build de production dans dist/
```

## Mise en ligne (GitHub Pages)

Le workflow `.github/workflows/deploy.yml` publie automatiquement l'application à chaque push sur `main` :

1. Dans le dépôt GitHub : **Settings → Pages → Source : GitHub Actions**
2. Fusionner sur `main` → l'application est disponible sur `https://<compte>.github.io/<depot>/`
3. Sur téléphone, ouvrir le lien puis « Ajouter à l'écran d'accueil » pour l'installer comme une app.

## Stack

React 19, TypeScript, Vite, Recharts, lucide-react.
