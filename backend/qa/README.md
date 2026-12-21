# Évaluation 2 — validation automatisée Sney3i
Ces tests d'intégration HTTP vérifient l'application existante ; aucun code métier n'est remplacé. Les identifiants SNY dans les noms des tests correspondent aux tickets Xray et à leurs stories Jira.
## Exécution
Exécuter le workflow **Evaluation 2 - QA Xray** sur la branche de validation ou lancer les tests localement avec Node 22, les dépendances du backend installées et une instance NestJS liée à une base PostgreSQL **jetable** nommée `home_service_qa`. Initialiser cette base avec `backend/docker/db/init.sql`, puis configurer le backend comme dans `.env.example` (sans SMTP réel). Ne jamais employer la base de développement habituelle ni une base de production.
Exemple (PowerShell, à partir de backend) :
```powershell
$env:DATABASE_URL = "postgresql://postgres:postgres@127.0.0.1:5433/home_service_qa"
$env:QA_API_BASE = "http://127.0.0.1:3000"
$env:QA_ALLOW_WRITE = "1"
node --test qa/*.test.cjs
```
La suite se limite à localhost et à la base QA, et crée des données fictives uniques. Elle ne supprime pas les données de la base ; recréer uniquement la base QA entre les campagnes quand nécessaire.
## Traçabilité et limites
- Sprint 1 : SNY-17 à SNY-25 (SNY-5 à SNY-10).
- Sprint 2 : SNY-26 à SNY-34 (SNY-11 à SNY-16).
- L'API et les états en base sont testés, pas l'affichage Angular. Vérifier manuellement l'état vide dans SNY-27. Les notifications de SNY-34 nécessitent de contrôler le journal de simulation ; le workflow en compte les occurrences sans imprimer de contenu privé.
- Pour les courriels, les jetons de confirmation/réinitialisation sont récupérés dans la base QA ; la livraison SMTP n'est pas testée.
- Le cas SNY-22 couvre juste avant 48 h puis à partir de 48 h avec une horloge réelle ; il ne fige pas le temps au millième de seconde.
- Ne reporter PASS/FAIL dans Xray qu'après exécution réelle et contrôle des étapes non automatisées. Un échec de démarrage ou de compilation n'est pas un résultat fonctionnel.
- Les résultats obtenus sont disponibles dans les journaux CI et l'artefact TAP du workflow. N'enregistrer aucune donnée sensible dans Jira.
