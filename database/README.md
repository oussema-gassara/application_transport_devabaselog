# Base de données MySQL

Ce dossier contient le premier livrable de la base de données de l'application. Le schéma vise MySQL 8.0.16 ou une version ultérieure afin que les contraintes CHECK soient appliquées.

## Initialisation dans MySQL Workbench

1. Ouvrir schema.mysql.sql dans MySQL Workbench.
2. Exécuter tout le script avec l'icône éclair.
3. Actualiser SCHEMAS et vérifier que application_transport contient les tables.
4. Le script utilise CREATE IF NOT EXISTS et ne supprime pas les tables ni les données existantes.

La base est actuellement destinée au MySQL local sous Windows. Les adresses réseau n'y sont pas inscrites; elles seront configurées lorsque l'application sera déplacée vers le réseau du professeur.

## Modèle couvert

- users contient le rôle CLIENT, DRIVER ou ADMIN et le hash du mot de passe.
- client_profiles, driver_profiles et admin_profiles contiennent les données propres à chaque rôle.
- client_pmr_profiles conserve la demande PMR et sa validation par un administrateur. Les justificatifs médicaux ne sont pas stockés par ce schéma.
- cities et routes décrivent les liaisons directes.
- vehicles et vehicle_seats décrivent les bus/louages et leurs sièges, y compris les sièges accessibles.
- trips, driver_assignments et trip_proposals gèrent les départs, les chauffeurs attitrés ou remplaçants et les propositions de départ.
- trip_seats représente l'inventaire de sièges d'un départ. Le Backend devra créer ses lignes depuis vehicle_seats dans la même transaction que la création d'un départ.
- reservations et walk_in_sales restent distinctes. payments garde les états de paiement séparés des états de réservation et d'embarquement.
- tickets stocke le hash d'un jeton QR aléatoire, plutôt que le jeton lisible. Le Backend remet le jeton au client une seule fois.
- boarding_records conserve les embarquements acceptés; une seule ligne peut exister par billet.
- gps_locations conserve les positions horodatées par départ.

## Règles métier à appliquer dans le Backend

- Un siège ne peut être réservé ou vendu qu'une fois par départ. seat_allocations est l'inventaire actif commun; sa clé primaire trip_id + seat_id empêche le double emploi entre réservation et vente directe. Lors d'une annulation, le Backend supprime l'allocation tout en conservant la réservation ou la vente avec son statut historique.
- Le plafond est floor(capacité du véhicule * 0,25) par départ et concerne uniquement les réservations préalables avec payment_mode PAY_ON_SITE encore actives. Une vente directe (walk-in) n'entre jamais dans ce décompte. Le Backend doit verrouiller la ligne du départ et vérifier ce quota dans une transaction.
- Un client obtient la réduction PMR de 6 % uniquement quand son statut est APPROVED. La remise et le tarif final sont enregistrés sur la réservation pour préserver le montant appliqué à la date d'achat.
- La création d'un ticket et de son allocation, la réservation d'un siège et le traitement du paiement doivent être transactionnels.
- Le QR est vérifié côté serveur. Le Backend génère un jeton aléatoire d'au moins 32 octets, enregistre son SHA-256 dans tickets.qr_token_hash, et n'accepte l'embarquement qu'une seule fois. Une nouvelle tentative pour un billet déjà embarqué doit être refusée.
- La fenêtre de recherche J à J+2, la fermeture de l'embarquement, les remboursements et les chevauchements de véhicules/chauffeurs sont des règles de service à contrôler dans le Backend. Les décisions encore ouvertes sont listées dans le README UML.