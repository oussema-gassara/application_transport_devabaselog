# Fonctionnalités ajoutées — Wassel

Cette version ajoute la gestion des réservations, la gestion du parc et des départs, ainsi que le suivi GPS côté client.

## 1. Réservations client

- Un client peut modifier le siège d'une réservation confirmée sur le même départ.
- Le serveur vérifie le propriétaire, le statut du billet, l'état du départ, l'heure de départ et la disponibilité du nouveau siège.
- Le changement de siège est réalisé dans une transaction MySQL : l'ancien siège est libéré et le nouveau est attribué.
- Un client peut annuler une réservation avant le départ si l'embarquement n'a pas été confirmé.
- L'annulation invalide le billet QR, libère le siège et conserve la réservation dans l'historique.
- Le statut de paiement est mis à jour logiquement. Pour le paiement ONLINE, il s'agit uniquement du paiement de démonstration; aucun remboursement bancaire réel n'est possible.

## 2. Véhicules et départs (administrateur)

- Un véhicule peut être modifié : immatriculation, type et capacité.
- La capacité ne peut être modifiée que si aucun départ n'a encore été créé pour ce véhicule, afin de ne pas casser l'inventaire des sièges existant.
- La suppression d'un véhicule est une désactivation logique (`INACTIVE`) pour préserver les références historiques. Elle est refusée si le véhicule possède un départ planifié ou en cours.
- Un départ planifié/publié peut être modifié : liaison, chauffeur, date/heure et durée.
- La modification d'un départ est bloquée dès qu'un historique de réservation ou de vente lui est associé.
- La suppression d'un départ est une annulation logique (`CANCELLED`), refusée si des sièges sont réservés ou vendus. Les données historiques ne sont pas effacées.
- Le serveur vérifie les conflits d'horaire du véhicule et du chauffeur.

## 3. Suivi GPS

- Le chauffeur peut activer un suivi continu pendant un trajet `IN_PROGRESS`.
- Le navigateur transmet les positions au serveur environ toutes les cinq secondes.
- Le client peut consulter la dernière position du véhicule depuis sa réservation pendant le trajet actif.
- L'API de suivi vérifie que la réservation appartient au client connecté.
- La carte est affichée avec OpenStreetMap; elle se rafraîchit toutes les dix secondes.
- Aucun changement du schéma MySQL n'est nécessaire : la table `gps_locations` et la route d'envoi GPS existaient déjà.

## 4. Limites et prérequis

- La modification d'une réservation concerne le siège, sans changer le départ choisi.
- Les opérations de suppression sont logiques afin de préserver l'historique et les clés étrangères MySQL.
- La géolocalisation du navigateur exige un contexte sécurisé. Pour un accès par IP du réseau local, utiliser HTTPS; une page servie en HTTP sur `192.168.x.x` peut être bloquée par le navigateur.
- Le projet doit être recompilé après modification du frontend avec `npm run build` depuis `frontend`. Vite génère les fichiers dans `backend/public`.

## 5. Scénarios de validation manuelle

1. Connecter un client et réserver un siège sur un départ futur.
2. Dans « Mes billets », modifier le siège; vérifier que l'ancien siège redevient disponible et que le nouveau est indisponible.
3. Annuler une autre réservation; vérifier que le statut devient `CANCELLED`, que le QR n'est plus valide et que le siège est libéré.
4. Dans l'administration, modifier l'immatriculation ou le type d'un véhicule; vérifier la liste des véhicules.
5. Essayer de modifier la capacité d'un véhicule qui a déjà un départ; le serveur doit refuser.
6. Modifier l'horaire d'un départ sans réservation; vérifier que les conflits véhicule/chauffeur sont refusés.
7. Annuler un départ sans vente ni réservation; vérifier qu'il disparaît des recherches clients et reste dans l'historique admin.
8. Avec un chauffeur affecté, démarrer un trajet, activer le GPS et autoriser la géolocalisation.
9. Avec le compte client qui possède une réservation pour ce trajet, ouvrir « Suivre » et vérifier l'actualisation de la carte.
10. Avec un autre compte client, essayer d'appeler l'API de suivi de cette réservation; le serveur doit répondre `404`.
