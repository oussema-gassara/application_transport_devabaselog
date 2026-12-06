# Séance sur le réseau local

Ce guide configure l'application sans `localhost`, `127.0.0.1` ni `0.0.0.0`.

## Architecture attendue

| Composant | Machine | Adresse pendant la séance |
| --- | --- | --- |
| Frontend React | Windows | `192.168.1.X:5173` |
| Backend Node.js | Windows | `192.168.1.X:3000` |
| Base MySQL | Ubuntu dans VirtualBox | `192.168.1.Y:3306` |

`X` est l'adresse IPv4 de Windows sur le réseau du professeur et `Y` celle de la VM Ubuntu. Elles doivent appartenir au même réseau `192.168.1.0/24`.

## Avant de démarrer l'application

### 1. Mettre la VM Ubuntu sur le réseau du professeur

1. Éteindre complètement Ubuntu.
2. Dans **VirtualBox → Configuration → Réseau → Adaptateur 1** : cocher *Activer l'interface réseau*.
3. Dans **Attached to**, choisir **Accès par pont**.
4. Dans **Name**, choisir la carte réellement connectée au réseau du professeur : Wi-Fi ou Ethernet.
5. Désactiver l'**Adaptateur 2** (le réseau hôte `192.168.56.X` ne sert que pour les essais personnels).
6. Démarrer Ubuntu.

Sur Ubuntu, relever l'adresse :

```bash
ip -br address
```

Noter l'adresse IPv4 `192.168.1.Y` de l'interface active, en général `enp0s3`.

Sur Windows, exécuter :

```powershell
ipconfig
```

Noter l'adresse IPv4 `192.168.1.X` de la carte Wi-Fi ou Ethernet connectée au professeur.

### 2. Autoriser MySQL sur l'adresse Ubuntu

Sur Ubuntu, remplacer `192.168.1.Y` par l'adresse trouvée :

```bash
sudo nano /etc/mysql/mysql.conf.d/mysqld.cnf
```

Dans le fichier, remplacer la ligne `bind-address` par :

```ini
bind-address = 192.168.1.Y
```

Enregistrer, puis redémarrer MySQL :

```bash
sudo systemctl restart mysql
sudo ss -ltnp | grep 3306
```

Le résultat doit contenir `192.168.1.Y:3306`.

### 3. Autoriser Windows dans MySQL

Sur Ubuntu, créer l'autorisation pour l'adresse Windows. Remplacer `192.168.1.X` par l'adresse Windows et réutiliser le même mot de passe déjà choisi pour `transport_user` :

```bash
sudo mysql
```

```sql
CREATE USER 'transport_user'@'192.168.1.X'
  IDENTIFIED BY 'LE_MEME_MOT_DE_PASSE';

GRANT ALL PRIVILEGES ON application_transport.*
  TO 'transport_user'@'192.168.1.X';

FLUSH PRIVILEGES;
EXIT;
```

Ne pas envoyer ce mot de passe dans un message ou une capture.

### 4. Mettre à jour le backend Windows

Ouvrir `backend/.env` et remplacer seulement ces valeurs :

```env
APP_HOST=192.168.1.X
CORS_ORIGIN=http://192.168.1.X:5173
DB_HOST=192.168.1.Y
```

Garder `DB_PORT=3306`, `DB_USER=transport_user`, `DB_NAME=application_transport`, le mot de passe MySQL et `JWT_SECRET` inchangés.

### 5. Mettre à jour le frontend Windows

Ouvrir `frontend/.env` et remplacer :

```env
VITE_FRONTEND_HOST=192.168.1.X
VITE_API_BASE_URL=http://192.168.1.X:3000/api
```

## Vérification dans l'ordre

Depuis Windows :

```powershell
Test-NetConnection 192.168.1.Y -Port 3306
```

Le résultat attendu est `TcpTestSucceeded : True`.

Ensuite, ouvrir deux terminaux Windows.

Backend :

```powershell
cd "C:\Users\ogass\OneDrive\Desktop\application_transport_devabaselog\backend"
npm run dev
```

Frontend :

```powershell
cd "C:\Users\ogass\OneDrive\Desktop\application_transport_devabaselog\frontend"
npm run dev
```

Dans le navigateur, ouvrir :

```text
http://192.168.1.X:5173
```

Vérifier aussi :

```text
http://192.168.1.X:3000/api/health
```

Le résultat attendu est :

```json
{"status":"ok","database":"connected"}
```

Enfin, connecter un client, rechercher un départ et créer une réservation. Cette action valide le chemin complet : Frontend Windows → Backend Windows → MySQL Ubuntu.

## Configuration actuelle de test personnel

Avant la séance, les essais utilisent :

```text
Windows : 192.168.56.1
Ubuntu  : 192.168.56.101
```

Ces valeurs ne doivent pas être utilisées sur le réseau du professeur.
