# AuditFlow V2 — Reporting comité, niveaux de findings, relances

Dans GitHub (même dossier, même nom) :
- REMPLACER : index2.html (racine), css/af2.css, js/af2-data.js, js/af2-app.js, js/af2-excel.js
- AJOUTER   : js/af2-report.js  (nouveau)

Démo : https://white-moss-0f615d11e.7.azurestaticapps.net/index2.html?demo=1  (Ctrl + F5)
Les données de démo sont réinitialisées avec cette version.

Mode réel : au premier chargement, les nouvelles colonnes SharePoint (e-mail owner,
niveau, relances, date de clôture d'audit) sont ajoutées automatiquement.
Les relances partent de la boîte Outlook de l'utilisateur connecté (permission Mail.Send déjà accordée à la V1).
