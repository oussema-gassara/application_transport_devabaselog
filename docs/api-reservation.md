# API REST — version locale

Base locale : \`/api\`. Les routes protégées attendent \`Authorization: Bearer <token>\`. Les erreurs sont retournées au format \`{"error":"..."}\`.

## Santé et consultation publique

| Méthode | Endpoint | Description |
|---|---|---|
| GET | \`/health\` | État de Node et vérification de la connexion MySQL |
| GET | \`/cities\` | Liste des villes actives |
| GET | \`/routes\` | Liaisons directes et tarifs |
| GET | \`/trips?originId=&destinationId=&date=\` | Départs publiés, recherche du jour demandé à J+2 |
| GET | \`/trips/:tripId/seats\` | Sièges du départ et disponibilités |

## Authentification

| Méthode | Endpoint | Rôle | Corps / résultat |
|---|---|---|---|
| POST | \`/auth/register\` | Public | \`fullName,email,password,phone?\`; crée un client |
| POST | \`/auth/login\` | Public | \`email,password\`; retourne le jeton et le profil |
| GET | \`/auth/me\` | Connecté | Profil du jeton courant |

## Client

| Méthode | Endpoint | Description |
|---|---|---|
| GET | \`/client/reservations\` | Historique, départs, paiements et billets |
| GET | \`/client/pmr-status\` | État de la demande PMR |
| POST | \`/client/pmr-request\` | Envoie ou renouvelle la demande PMR |
| POST | \`/client/reservations\` | Réserve \`tripId,seatId,paymentMode=PAY_ON_SITE\`; retourne réservation et QR |
| PATCH | \`/client/reservations/:id\` | Modifie le siège sur le même départ; corps \`seatId\` |
| POST | \`/client/reservations/:id/cancel\` | Annule une réservation éligible, invalide le QR et libère le siège |
| GET | \`/client/reservations/:id/tracking\` | Dernière position GPS, réservée au propriétaire du billet pendant un trajet actif |
| POST | \`/client/reservations/:id/qr\` | Renouvelle le jeton QR d’un billet encore valide |

Le quota de 25 % ne s’applique qu’aux réservations faites à l’avance avec paiement sur place. Les ventes directes du chauffeur n’y entrent pas. Une allocation unique commune empêche de réserver et vendre le même siège. La réduction PMR de 6 % n’est appliquée qu’après validation. Le paiement en ligne reste une simulation et ne déclenche aucun débit réel. La modification permet de changer le siège sur le même départ. L’annulation est autorisée uniquement avant le départ, tant que le billet n’est pas embarqué et que le trajet est encore publié. Le siège est libéré; les billets sont invalidés et l’historique est conservé.

## Chauffeur

| Méthode | Endpoint | Description |
|---|---|---|
| GET | \`/driver/trips\` | Départs affectés au chauffeur connecté |
| GET | \`/driver/trips/:tripId/reservations\` | Passagers et états de paiement/embarquement |
| POST | \`/driver/trips/:tripId/boarding\` | Corps \`{"action":"OPEN"}\` ou \`{"action":"CLOSED"}\` |
| POST | \`/driver/boarding/scan\` | Corps \`{"token":"..."}\`; valide le billet et affiche le montant dû |
| POST | \`/driver/boarding/confirm\` | Corps \`{"token":"...","cashReceived":true|false}\`; embarque une seule fois |
| POST | \`/driver/trips/:tripId/sales\` | Vente directe en espèces avec \`seatId,passengerName?\`; retourne ticket et QR |
| POST | \`/driver/trips/:tripId/start\` | Démarre le trajet après fermeture de l’embarquement |
| POST | \`/driver/trips/:tripId/finish\` | Termine un trajet actif |
| POST | \`/driver/trips/:tripId/gps\` | Corps \`latitude,longitude,accuracyMeters?\`; stocke les positions GPS envoyées pendant le trajet |

## Administrateur

| Méthode | Endpoint | Description |
|---|---|---|
| GET | \`/admin/overview\` | Comptes, départs publiés et réservations confirmées |
| GET | \`/admin/pmr-requests\` | Demandes PMR |
| PATCH | \`/admin/pmr-requests/:clientId\` | Corps \`{"status":"APPROVED"|"REJECTED","note"?}\` |
| GET | \`/admin/drivers\` | Chauffeurs actifs |
| POST | \`/admin/drivers\` | Crée un chauffeur avec \`fullName,email,password,phone?\` |
| GET | \`/admin/vehicles\` | Véhicules actifs |
| POST | \`/admin/cities\` | Corps \`{"name":"..."}\` |
| POST | \`/admin/routes\` | Corps \`originCityId,destinationCityId,baseFare,durationMinutes\` |
| POST | \`/admin/vehicles\` | Corps \`registrationNumber,vehicleType,capacity\`; crée les sièges |
| PATCH | \`/admin/vehicles/:id\` | Modifie immatriculation, type et capacité (capacité uniquement sans historique) |
| DELETE | \`/admin/vehicles/:id\` | Désactivation logique; refus si un départ est planifié ou en cours |
| GET | \`/admin/trips\` | Départs enregistrés |
| POST | \`/admin/trips\` | Corps \`routeId,vehicleId,driverId?,departureAt,durationMinutes\`; publie le départ et crée son inventaire de sièges |
| PATCH | \`/admin/trips/:id\` | Modifie liaison, chauffeur, horaire et durée si aucun historique réservation/vente n’existe |
| DELETE | \`/admin/trips/:id\` | Annulation logique d’un départ sans siège réservé ou vendu; historique conservé |

## Codes usuels

- \`200\` : lecture ou action réussie.
- \`201\` : création réussie.
- \`400\` : paramètres invalides.
- \`401\` : jeton absent ou invalide.
- \`403\` : rôle non autorisé.
- \`404\` : ressource absente.
- \`409\` : conflit de siège, quota ou état métier.
- \`501\` : fonctionnalité non configurée.
