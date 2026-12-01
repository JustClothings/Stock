# Plan de déploiement gratuit

Les offres gratuites changent souvent : vérifie les conditions actuelles de chaque service avant de t’y inscrire.
Aucune de ces options n’est nécessaire pour utiliser l’outil : l’option 1 suffit.

## Option 1 — Ton ordinateur (recommandée, 0 €, aucune limite)

- Suis le « Démarrage rapide » du README. Données dans `data/niche_hunter.db` (sauvegarde = copier ce fichier).
- L’analyse quotidienne tourne tant que le serveur est lancé. Pour l’automatiser sans laisser le serveur ouvert :
  - macOS / Linux (cron) : `0 6 * * * cd /chemin/niche-hunter-ai/backend && .venv/bin/python -m app.cli sync`
  - Windows : Planificateur de tâches → `.venv\Scripts\python.exe -m app.cli sync` (dossier de départ : `backend`).
- Accès depuis ton téléphone sur le même Wi-Fi : `uvicorn app.main:app --host 0.0.0.0 --port 8000`, puis `http://IP-de-ton-PC:8000`
  (définis `NH_API_TOKEN` dans ce cas).

## Option 2 — Mini-serveur permanent (0 € si tu as le matériel)

Un vieux PC ou un Raspberry Pi 4/5 allumé en continu : même installation que l’option 1, lancée au démarrage (service systemd).
Pour y accéder hors de chez toi sans ouvrir de port : un tunnel gratuit (par exemple Cloudflare Tunnel ou Tailscale) — garde `NH_API_TOKEN`.

## Option 3 — Hébergement en ligne gratuit

Architecture : **conteneur web** (le `Dockerfile` fourni : API + interface) + **PostgreSQL gratuit** + **analyse quotidienne par GitHub Actions**.

1. Base PostgreSQL : crée une base sur une offre gratuite (par exemple Neon ou Supabase) et récupère son URL de connexion.
2. Service web : déploie le dépôt sur une plateforme qui construit un `Dockerfile` avec une offre gratuite (par exemple Render).
   - Répertoire du Dockerfile : `niche-hunter-ai/`
   - Variables : `DATABASE_URL=<URL PostgreSQL>`, `NH_API_TOKEN=<chaîne longue et aléatoire>`, `NH_SCHEDULER=0`
   - Les offres gratuites mettent souvent le service en veille : le premier chargement peut prendre plusieurs dizaines de secondes.
3. Analyse quotidienne : dans GitHub → Settings → Secrets and variables → Actions, ajoute `NH_DATABASE_URL` (même URL).
   Le workflow `niche-hunter.yml` lance chaque jour `python -m app.cli sync` contre cette base.
4. Connecteurs API : ajoute leurs clés en variables d’environnement `NH_SECRET_<ID_SOURCE>` (nom affiché dans Données → Sources),
   sur le service web et en secrets GitHub si l’analyse planifiée doit les utiliser.

Points de vigilance : sauvegardes de la base (export régulier), limites de stockage des offres gratuites, ne jamais committer de clé.
