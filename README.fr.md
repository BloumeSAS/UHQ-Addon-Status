[🇬🇧 English](README.md) · 🇫🇷 Français

# UHQ Status — page de statut pour UHQ Panel OS

Page de statut **publique** : disponibilité sur 90 jours, incidents, maintenances, avec **détection automatique** des pannes et des redéploiements.

> **Free Addon by [Bloume SAS](https://bloume.fr)** — licence MIT. Documentation : <https://uhq-panel-os-docs.bloume.fr/addons/official/status>

## Fonctionnalités

- Page publique `/addon-proxy/status/` (sans connexion), FR / EN, clair / sombre, widget pour le tableau de bord du panel.
- Composants surveillés : panel et API, service proxy, pool, addons (via `/health` et `/api/status` du panel).
- **Incidents automatiques** : composant en échec N vérifications de suite → incident, résolu seul au retour.
- **Redéploiements / redémarrages** : l'interruption est mesurée (arrêt gracieux → retour) et publiée, avec le changement de version ; redémarrage entre deux sondes détecté grâce à `uptimeSec` de `/health` (panel ≥ 2.15).
- Incidents et **maintenances planifiées** publiés à la main ; masquer un faux positif.
- Alertes : e-mail aux abonnés et aux administrateurs, webhook Discord / Slack / JSON.

## Mode embarqué ou séparé

Embarqué dans l'image du panel, l'addon s'arrête avec le panel : une panne totale est **constatée au redémarrage**. Déployé séparément avec `PANEL_URL` pointant vers l'adresse publique du panel, il détecte les pannes **en direct**.

## Variables d'environnement

| Variable | Défaut | Rôle |
|---|---|---|
| `PORT` | `3109` | Port d'écoute |
| `PANEL_URL` | `http://localhost:8000` | Panel surveillé |
| `PANEL_API_KEY` | — | Clé API : e-mails, sauvegarde |
| `DB_PATH` | `./status-data.json` | Fichier de données |

## Développement

```bash
npm run install:all
cd api && npm run start:dev   # API :3109
cd web && npm run dev         # Vite :5179
npm run build
```

## API publique

`GET /api/public/status` — état courant, barres de disponibilité, incidents (aucune donnée interne).

## 💛 Sponsors

UHQ Panel OS, ses extensions et BloumeID sont gratuits et open source. Les sponsors financent les serveurs de test, l'hébergement et le temps de développement.

<p align="center">
<a href="https://github.com/sponsors/BloumeSAS"><img src="https://uhq-panel-os-docs.bloume.fr/sponsors.svg" alt="Sponsors" width="800" /></a>
</p>

<p align="center">

[![Sponsor](https://img.shields.io/badge/Sponsor-BloumeSAS-ea4aaa?style=for-the-badge&logo=githubsponsors&logoColor=white)](https://github.com/sponsors/BloumeSAS)

</p>

La liste se met à jour automatiquement depuis [GitHub Sponsors](https://github.com/sponsors/BloumeSAS) — voir [tous les sponsors et paliers](https://uhq-panel-os-docs.bloume.fr/sponsors). Contact : sponsor@bloume.fr

