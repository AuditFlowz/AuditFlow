# AuditFlow

Outil d'audit interne (Axway) : plan d'audit, workflow en 6 étapes (Kick Off, Interviews, Work Program, Tests, Rapport, Plans d'action), matrice des risques, BU Controls, campagnes de suivi des plans d'action, reporting comité.

Application statique (HTML/CSS/JS, sans build) hébergée sur Azure Static Web Apps. Les données sont dans des listes SharePoint `AF2_*` (via Microsoft Graph, connexion Microsoft).

## Structure

| Fichier | Rôle |
|---|---|
| `index.html` | Page unique de l'application |
| `index2.html` | Redirige l'ancienne adresse vers `/` |
| `config.js` | Identifiants Azure AD et site SharePoint |
| `css/af2.css` | Styles |
| `js/graph.js` | Connexion Microsoft, accès SharePoint et Graph |
| `js/af2-data.js` | Données, stockage (SharePoint ou démo), jeux de démo |
| `js/af2-app.js` | Interface principale (navigation, audits, plans d'action, matrice, paramètres) |
| `js/af2-report.js` | Reporting comité et one-pager |
| `js/af2-bu.js` | BU Controls : référentiel, couverture par BU, rattachement |
| `js/af2-follow.js` | Reporting « Suivi des actions » |
| `js/af2-camp.js` | Campagnes de suivi |
| `js/af2-excel.js` | Modèles et imports Excel |
| `js/msal-browser.min.js` | Bibliothèque de connexion Microsoft |

## Démo

Ajouter `?demo=1` à l'adresse : les données sont fictives et enregistrées dans le navigateur uniquement.

## Mise à jour

1. Déposer les fichiers modifiés sur la branche `V2` (sans les rouvrir ni les ré-enregistrer).
2. Ouvrir une Pull Request vers `main` et la fusionner.
3. Ctrl + F5 sur l'application.

Les fichiers `js/af2-*.js` ne contiennent que des caractères ASCII (accents échappés en `\uXXXX`) pour éviter toute corruption d'encodage.

## Données

Listes SharePoint : `AF2_Processes`, `AF2_Risks`, `AF2_AuditPlan`, `AF2_AuditData`, `AF2_Actions`, `AF2_Config` (comités, référentiel BU, campagnes de suivi). Ne pas renommer ni supprimer de colonnes à la main. Exporter les listes avant tout changement important.

L'ancienne version (V1) reste disponible sur la branche `V1`.
