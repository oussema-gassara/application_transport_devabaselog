import { readFile, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import dotenv from 'dotenv';
import bcrypt from 'bcryptjs';

const envPath = new URL('../.env', import.meta.url);
const originalEnv = await readFile(envPath, 'utf8');
let env = dotenv.parse(originalEnv);

function updateEnv(source, values) {
  let lines = source.split(/\r?\n/);
  for (const [key, value] of Object.entries(values)) {
    const matcher = new RegExp('^\\s*' + key + '\\s*=');
    lines = lines.filter(line => !matcher.test(line));
    lines.push(key + '=' + value);
  }
  return lines.join('\r\n').replace(/(?:\r\n)*$/, '\r\n');
}

if (!env.ADMIN_NAME || !env.ADMIN_EMAIL || !env.ADMIN_PASSWORD || env.ADMIN_PASSWORD.length < 12) {
  console.error('Configure d’abord ADMIN_NAME, ADMIN_EMAIL et un mot de passe Admin de 12 caractères minimum dans backend/.env.');
  process.exit(1);
}

const values = {
  DEMO_CLIENT_NAME: 'Client PMR de test',
  DEMO_CLIENT_EMAIL: env.DEMO_CLIENT_EMAIL || 'client.demo@example.test',
  DEMO_CLIENT_PASSWORD: env.DEMO_CLIENT_PASSWORD || randomBytes(18).toString('hex'),
  DEMO_DRIVER_NAME: 'Chauffeur de test',
  DEMO_DRIVER_EMAIL: env.DEMO_DRIVER_EMAIL || 'chauffeur.demo@example.test',
  DEMO_DRIVER_PASSWORD: env.DEMO_DRIVER_PASSWORD || randomBytes(18).toString('hex')
};
const updatedEnv = updateEnv(originalEnv, values);
await writeFile(envPath, updatedEnv, 'utf8');
env = { ...env, ...values };
for (const [key, value] of Object.entries(env)) process.env[key] = value;

const { pool, withTransaction } = await import('../src/db.js');

async function ensureUser(connection, { role, name, email, password, phone }) {
  const passwordHash = await bcrypt.hash(password, 12);
  const [existing] = await connection.execute('SELECT id, role FROM users WHERE email=?', [email]);
  let userId;
  if (existing.length) {
    if (existing[0].role !== role) throw new Error('L’adresse ' + email + ' existe déjà avec un autre rôle.');
    userId = existing[0].id;
    await connection.execute(
      "UPDATE users SET full_name=?,password_hash=?,account_status='ACTIVE' WHERE id=?",
      [name, passwordHash, userId]
    );
  } else {
    const [created] = await connection.execute(
      "INSERT INTO users (role,full_name,email,phone,password_hash,account_status) VALUES (?,?,?,?,?,'ACTIVE')",
      [role, name, email, phone || null, passwordHash]
    );
    userId = created.insertId;
  }
  if (role === 'CLIENT') {
    await connection.execute(
      'INSERT IGNORE INTO client_profiles (user_id,client_number) VALUES (?,?)',
      [userId, 'DEMO-CL-' + String(userId).padStart(6, '0')]
    );
  } else if (role === 'DRIVER') {
    await connection.execute(
      'INSERT IGNORE INTO driver_profiles (user_id,driver_code) VALUES (?,?)',
      [userId, 'DEMO-DR-' + String(userId).padStart(6, '0')]
    );
  }
  return userId;
}

try {
  const summary = await withTransaction(async (connection) => {
    const adminPasswordHash = await bcrypt.hash(env.ADMIN_PASSWORD, 12);
    const [adminRows] = await connection.execute(
      'SELECT id,role FROM users WHERE email=? LIMIT 1', [env.ADMIN_EMAIL]
    );
    let adminId;
    if (adminRows.length) {
      if (adminRows[0].role !== 'ADMIN') throw new Error('ADMIN_EMAIL est déjà associé à un autre rôle.');
      adminId = adminRows[0].id;
      await connection.execute(
        "UPDATE users SET full_name=?,password_hash=?,account_status='ACTIVE' WHERE id=?",
        [env.ADMIN_NAME, adminPasswordHash, adminId]
      );
    } else {
      const [created] = await connection.execute(
        "INSERT INTO users (role,full_name,email,password_hash,account_status) VALUES ('ADMIN',?,?,?,'ACTIVE')",
        [env.ADMIN_NAME, env.ADMIN_EMAIL, adminPasswordHash]
      );
      adminId = created.insertId;
    }
    await connection.execute(
      'INSERT IGNORE INTO admin_profiles (user_id,admin_code) VALUES (?,?)',
      [adminId, 'AD-' + String(adminId).padStart(6, '0')]
    );

    const clientId = await ensureUser(connection, {
      role: 'CLIENT', name: values.DEMO_CLIENT_NAME, email: values.DEMO_CLIENT_EMAIL,
      password: values.DEMO_CLIENT_PASSWORD, phone: '+216 20 000 001'
    });
    await connection.execute(
      "INSERT IGNORE INTO client_pmr_profiles (client_user_id,verification_status) VALUES (?,'PENDING')",
      [clientId]
    );
    const driverId = await ensureUser(connection, {
      role: 'DRIVER', name: values.DEMO_DRIVER_NAME, email: values.DEMO_DRIVER_EMAIL,
      password: values.DEMO_DRIVER_PASSWORD, phone: '+216 20 000 002'
    });

    async function cityId(name) {
      const [rows] = await connection.execute('SELECT id FROM cities WHERE name=? LIMIT 1', [name]);
      if (rows.length) return rows[0].id;
      const [created] = await connection.execute('INSERT INTO cities (name) VALUES (?)', [name]);
      return created.insertId;
    }
    const originId = await cityId('Tunis - Test');
    const destinationId = await cityId('Sousse - Test');

    let [routes] = await connection.execute(
      'SELECT id FROM routes WHERE origin_city_id=? AND destination_city_id=? LIMIT 1',
      [originId, destinationId]
    );
    let routeId;
    if (routes.length) routeId = routes[0].id;
    else {
      const [created] = await connection.execute(
        'INSERT INTO routes (origin_city_id,destination_city_id,base_fare,planned_duration_minutes) VALUES (?,?,15.00,120)',
        [originId, destinationId]
      );
      routeId = created.insertId;
    }

    const registration = 'TEST-001';
    let [vehicles] = await connection.execute(
      'SELECT id,vehicle_type,capacity FROM vehicles WHERE registration_number=? LIMIT 1', [registration]
    );
    let vehicleId;
    if (vehicles.length) {
      if (vehicles[0].vehicle_type !== 'LOUAGE' || Number(vehicles[0].capacity) !== 8)
        throw new Error('Le véhicule TEST-001 existe déjà avec des caractéristiques différentes; il n’a pas été modifié.');
      vehicleId = vehicles[0].id;
    } else {
      const [created] = await connection.execute(
        "INSERT INTO vehicles (registration_number,vehicle_type,capacity) VALUES (?,'LOUAGE',8)", [registration]
      );
      vehicleId = created.insertId;
    }

    const seats = Array.from({ length: 8 }, (_, index) => [
      vehicleId, String(index + 1).padStart(2, '0'), index === 0 ? 1 : 0
    ]);
    await connection.query(
      'INSERT IGNORE INTO vehicle_seats (vehicle_id,seat_number,is_accessible) VALUES ?',
      [seats]
    );
    await connection.execute(
      "UPDATE vehicle_seats SET is_accessible=1 WHERE vehicle_id=? AND seat_number='01'", [vehicleId]
    );

    const [assignments] = await connection.execute(
      'SELECT id FROM driver_assignments WHERE vehicle_id=? AND driver_user_id=? AND is_temporary=0 AND valid_to IS NULL LIMIT 1',
      [vehicleId, driverId]
    );
    if (!assignments.length) {
      await connection.execute(
        'INSERT INTO driver_assignments (vehicle_id,driver_user_id,is_temporary,valid_from) VALUES (?,?,0,CURRENT_TIMESTAMP)',
        [vehicleId, driverId]
      );
    }

    const [[dateRow]] = await connection.query(
      "SELECT DATE_FORMAT(DATE_ADD(CURDATE(), INTERVAL 1 DAY), '%Y-%m-%d 09:00:00') AS departure"
    );
    const departure = dateRow.departure;
    const [existingTrips] = await connection.execute(
      "SELECT id FROM trips WHERE route_id=? AND vehicle_id=? AND driver_user_id=? AND planned_departure_at=? AND trip_status='PUBLISHED' LIMIT 1",
      [routeId, vehicleId, driverId, departure]
    );
    let tripId;
    if (existingTrips.length) tripId = existingTrips[0].id;
    else {
      const [created] = await connection.execute(
        "INSERT INTO trips (route_id,vehicle_id,driver_user_id,planned_departure_at,estimated_duration_minutes," +
        "trip_status,boarding_status,created_by_admin_user_id,published_at) " +
        "VALUES (?,?,?,?,120,'PUBLISHED','NOT_OPEN',?,CURRENT_TIMESTAMP)",
        [routeId, vehicleId, driverId, departure, adminId]
      );
      tripId = created.insertId;
    }
    await connection.execute(
      'INSERT IGNORE INTO trip_seats (trip_id,vehicle_id,seat_id) SELECT ?,vehicle_id,id FROM vehicle_seats WHERE vehicle_id=?',
      [tripId, vehicleId]
    );
    const [tripSeats] = await connection.execute('SELECT COUNT(*) AS total FROM trip_seats WHERE trip_id=?', [tripId]);
    if (Number(tripSeats[0].total) !== 8) throw new Error('Le départ de test ne possède pas exactement 8 sièges.');
    return { tripId, departure, clientId, driverId };
  });

  console.log('Jeu de données de démonstration créé ou déjà présent.');
  console.log('Trajet : Tunis - Test → Sousse - Test; tarif 15 TND; départ demain à 09:00; 8 places.');
  console.log('Comptes client et chauffeur : identifiants et mots de passe enregistrés dans backend/.env.');
  console.log('Client PMR : demande créée au statut PENDING pour validation par l’Admin.');
  console.log('Aucune réservation n’est précréée : le départ reste libre pour tester le parcours de réservation.');
} catch (error) {
  console.error('Le jeu de données n’a pas été créé : ' + error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
