# Wassel - application de transport

Application web multi-tier : frontend React (Vite) servi par Nginx, backend Node.js/Express (JWT, bcrypt, RBAC ADMIN / CLIENT / DRIVER) et base MySQL 8.4. Le deploiement est decrit avec Docker Compose.

## Lancer avec Docker (Ubuntu ou tout hote Docker)

```bash
cp .env.example .env
# renseigner MYSQL_ROOT_PASSWORD, JWT_SECRET (openssl rand -hex 32) et ADMIN_PASSWORD
docker compose up -d --build
docker compose ps
docker compose exec backend npm run seed:admin
```

Application : http://localhost:8080 - verification de l'API : http://localhost:8080/api/health

## Architecture

| Service | Technologie | Port |
|---|---|---|
| frontend | React/Vite servi par Nginx, proxy /api vers le backend | 8080 vers 80 |
| backend | Node.js / Express, JWT et bcryptjs | 3000 (reseau interne) |
| db | MySQL 8.4, schema charge depuis database/schema.mysql.sql | 3306 (reseau interne) |

- Reseau Docker dedie : wassel_net. Le backend joint MySQL par le nom de service db.
- Donnees MySQL conservees dans le volume nomme mysql_data.
- `docker compose down` conserve les donnees ; `docker compose down -v` supprime le volume.

## Commandes utiles

```bash
docker compose logs --tail=30
docker compose down
```

## Documentation

Voir le dossier docs/ (backlog Scrum, diagrammes UML, cahier des charges) et database/README.md.
