# Démarrage local sous Windows

Cette première version utilise React, Node.js/Express et MySQL sur le même PC Windows. Le schéma suit les diagrammes de \`docs/uml\`. Aucun paramètre réseau de la salle ni adresse Linux n’est figé dans le client.

## 1. Créer la base MySQL

1. Démarrer MySQL Server dans MySQL Workbench.
2. Ouvrir \`database/schema.mysql.sql\`.
3. Exécuter tout le script puis actualiser les schémas.
4. Vérifier la présence de \`application_transport\` et de ses tables.

Le schéma vise MySQL 8.0.16 ou supérieur. Il ne supprime aucune base ni table.

## 2. Configurer le backend

Dans \`backend/.env\`, renseigner au minimum \`DB_HOST\`, \`DB_PORT\`, \`DB_NAME\`, \`DB_USER\`, \`DB_PASSWORD\` et \`JWT_SECRET\`. Le secret JWT doit contenir au moins 32 caractères. Garder les identifiants réels dans \`.env\`, jamais dans Git. \`backend/.env.example\` est un modèle public.

Pour le travail local sur un seul PC, \`DB_HOST=127.0.0.1\` signifie que Node.js rejoint le MySQL de ce même PC. Cette valeur sera remplacée quand la base sera déplacée sur Linux et partagée par le réseau du professeur.

Dans PowerShell :

\`\`\`powershell
cd C:\Users\ogass\OneDrive\Desktop\application_transport_devabaselog\backend
npm install
npm run seed:admin
npm run dev
\`\`\`

La commande d’initialisation lit \`ADMIN_NAME\`, \`ADMIN_EMAIL\` et \`ADMIN_PASSWORD\` du fichier local \`.env\`. Le mot de passe administrateur doit faire au moins 12 caractères. Un compte chauffeur se crée ensuite depuis l’espace admin.

## 3. Démarrer l’interface

Dans une deuxième fenêtre PowerShell :

\`\`\`powershell
cd C:\Users\ogass\OneDrive\Desktop\application_transport_devabaselog\frontend
npm install
npm run dev
\`\`\`

Ouvrir l’adresse locale affichée par Vite. En mode développement, Vite transmet les appels \`/api\` au backend de ce PC. Le navigateur appelle une adresse relative, sans IP codée en dur.

## 4. Préparer des données de démonstration

Connecté comme administrateur, créer dans cet ordre : villes, liaison directe avec tarif et durée, chauffeur, véhicule (capacité et sièges), puis départ publié avec chauffeur affecté. Un siège accessible est créé par défaut sous le numéro 01; ajuster le modèle du véhicule si nécessaire.

Un client peut ensuite s’inscrire, rechercher un départ, choisir un siège et réserver avec paiement sur place. Le chauffeur ouvre l’embarquement, vérifie le QR avec un lecteur (ou colle le jeton), encaisse les réservations concernées et peut enregistrer des ventes directes.

## 5. Servir le frontend avec Node

Pour générer l’interface intégrée au serveur Express :

\`\`\`powershell
cd C:\Users\ogass\OneDrive\Desktop\application_transport_devabaselog\frontend
npm run build
\`\`\`

La génération place les fichiers dans \`backend/public\`. Le serveur backend sert alors les pages et l’API sur la même origine. Cette étape reste une préparation locale, pas le déploiement partagé demandé pour la séance.

## Limites connues de cette V1

- Le paiement en ligne est une simulation : aucun débit bancaire réel n’est effectué.
- Le scan utilise un lecteur de QR ou la saisie du jeton; l’accès caméra n’est pas encore implémenté.
- Le suivi GPS utilise la géolocalisation du navigateur et OpenStreetMap. Pour recevoir la position depuis un appareil connecté au réseau local, l’interface doit être servie en HTTPS (les navigateurs bloquent généralement la géolocalisation sur une adresse IP locale en HTTP).
- Les remboursements bancaires réels, absences, propositions chauffeur, remplacements, notifications et ETA routières ne sont pas intégrés.
- Les IP locales et le déplacement MySQL vers Linux seront configurés séparément avant les essais sur le réseau du professeur.
