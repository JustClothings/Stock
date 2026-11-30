# HEMO WATCH

> « Votre sang sait. HEMO WATCH vous prévient. »

Application web (React 19, TypeScript, Tailwind CSS 4, Lucide) de démonstration pour un concept de montre
de surveillance biologique : constantes en continu, analyses sanguines par cartouches, alertes à trois niveaux,
conseils personnalisés, modules PRO simulés.

**HEMO WATCH est un concept de surveillance biologique. Les données affichées sont simulées et ne remplacent pas
un diagnostic ou un examen médical.**

## Lancer

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # dist/, déployable sur n'importe quel hébergeur statique
```

Aucune montre, API externe ni compte n'est nécessaire. Les données sont gardées dans le navigateur (localStorage).

## Architecture

```
src/
  types.ts                 types partagés
  data/params.ts           45 paramètres : unités, références, explications, limites, source, cartouches
  data/scenarios.ts        profil de Nathan et 6 scénarios de démonstration
  lib/data.ts              historiques simulés déterministes, statuts, formats
  lib/alerts.ts            règles d'alerte (vert / orange / rouge) et textes
  lib/insights.ts          Indice HEMO et conseils
  lib/store.tsx            état global + stockage local
  devices/index.ts         interfaces WatchAdapter / ActuatorAdapter et implémentations simulées
  components/              UI, graphiques (Ring, Sparkline, LineChart), fiche paramètre, parcours cartouche
  pages/                   Accueil, Mon sang, Alertes, Conseils, Profil, Intervention (PRO)
```

Pour brancher un vrai bracelet, écrire un adaptateur qui implémente `WatchAdapter` (Web Bluetooth,
HealthKit, Health Connect) et le substituer à `SimulatedWatch` dans `lib/store.tsx`.
