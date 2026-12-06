import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { pool, withTransaction } from '../db.js';
import { requireAuth, allowRoles } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth, allowRoles('ADMIN'));

router.get('/drivers', async (_req, res) => {
  const [drivers] = await pool.execute(
    "SELECT u.id,u.full_name AS fullName,u.email FROM users u JOIN driver_profiles p ON p.user_id=u.id " +
    "WHERE u.account_status='ACTIVE' ORDER BY u.full_name"
  );
  return res.json({ drivers });
});
router.get('/vehicles', async (_req, res) => {
  const [vehicles] = await pool.execute(
    "SELECT id,registration_number AS registrationNumber,vehicle_type AS vehicleType,capacity " +
    "FROM vehicles WHERE vehicle_status='ACTIVE' ORDER BY registration_number"
  );
  return res.json({ vehicles });
});

router.patch('/vehicles/:id', async (req, res) => {
  const registration = String(req.body.registrationNumber || '').trim().toUpperCase();
  const type = req.body.vehicleType;
  const capacity = Number(req.body.capacity);
  if (!registration || !['BUS', 'LOUAGE'].includes(type) || !Number.isInteger(capacity) || capacity < 1 || capacity > 80)
    return res.status(400).json({ error: 'Immatriculation, type et capacité (1 à 80) valides requis.' });
  try {
    await withTransaction(async (connection) => {
      const [rows] = await connection.execute('SELECT id,capacity FROM vehicles WHERE id=? FOR UPDATE', [req.params.id]);
      if (!rows.length) throw Object.assign(new Error('Véhicule introuvable.'), { status: 404 });
      const current = rows[0];
      if (Number(current.capacity) !== capacity) {
        const [trips] = await connection.execute('SELECT id FROM trips WHERE vehicle_id=? LIMIT 1', [req.params.id]);
        if (trips.length) throw Object.assign(new Error('La capacité ne peut pas changer : ce véhicule possède déjà un historique de départs.'), { status: 409 });
        await connection.execute('DELETE FROM vehicle_seats WHERE vehicle_id=?', [req.params.id]);
        const seats = Array.from({ length: capacity }, (_, index) => [Number(req.params.id), String(index + 1).padStart(2, '0'), index === 0 ? 1 : 0]);
        await connection.query('INSERT INTO vehicle_seats (vehicle_id,seat_number,is_accessible) VALUES ?', [seats]);
      }
      await connection.execute(
        'UPDATE vehicles SET registration_number=?,vehicle_type=?,capacity=? WHERE id=?',
        [registration, type, capacity, req.params.id]
      );
    });
    return res.json({ message: 'Véhicule modifié.' });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.message });
    if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Cette immatriculation est déjà utilisée.' });
    throw error;
  }
});

router.delete('/vehicles/:id', async (req, res) => {
  const [activeTrips] = await pool.execute(
    "SELECT id FROM trips WHERE vehicle_id=? AND trip_status IN ('DRAFT','PUBLISHED','IN_PROGRESS') LIMIT 1", [req.params.id]
  );
  if (activeTrips.length) return res.status(409).json({ error: 'Impossible de désactiver ce véhicule : il est associé à un départ actif.' });
  const [result] = await pool.execute("UPDATE vehicles SET vehicle_status='INACTIVE' WHERE id=? AND vehicle_status<>'INACTIVE'", [req.params.id]);
  if (!result.affectedRows) return res.status(404).json({ error: 'Véhicule introuvable ou déjà désactivé.' });
  return res.json({ message: 'Véhicule désactivé. Son historique est conservé.' });
});

router.get('/overview', async (_req, res) => {
  const [[clients]] = await pool.execute("SELECT COUNT(*) AS count FROM users WHERE role='CLIENT'");
  const [[drivers]] = await pool.execute("SELECT COUNT(*) AS count FROM users WHERE role='DRIVER'");
  const [[trips]] = await pool.execute("SELECT COUNT(*) AS count FROM trips WHERE trip_status='PUBLISHED'");
  const [[reservations]] = await pool.execute("SELECT COUNT(*) AS count FROM reservations WHERE reservation_status='CONFIRMED'");
  return res.json({ clients: clients.count, drivers: drivers.count, trips: trips.count, reservations: reservations.count });
});

router.get('/pmr-requests', async (_req, res) => {
  const [requests] = await pool.execute(
    'SELECT p.client_user_id AS clientId,u.full_name AS client,u.email,p.verification_status AS status,' +
    'p.requested_at AS requestedAt,p.admin_note AS note FROM client_pmr_profiles p ' +
    'JOIN users u ON u.id=p.client_user_id ORDER BY p.requested_at'
  );
  return res.json({ requests });
});
router.patch('/pmr-requests/:clientId', async (req, res) => {
  const status = req.body.status;
  if (!['APPROVED', 'REJECTED'].includes(status))
    return res.status(400).json({ error: 'Statut attendu : APPROVED ou REJECTED.' });
  const [result] = await pool.execute(
    'UPDATE client_pmr_profiles SET verification_status=?,validated_by_admin_user_id=?,validated_at=CURRENT_TIMESTAMP,admin_note=? ' +
    'WHERE client_user_id=?',
    [status, req.user.id, String(req.body.note || '').trim() || null, req.params.clientId]
  );
  if (!result.affectedRows) return res.status(404).json({ error: 'Demande PMR introuvable.' });
  return res.json({ message: 'Demande PMR traitée.', status });
});

router.post('/drivers', async (req, res) => {
  const fullName = String(req.body.fullName || '').trim();
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  if (fullName.length < 2 || !email.includes('@') || password.length < 8)
    return res.status(400).json({ error: 'Nom, email et mot de passe (8 caractères minimum) requis.' });
  try {
    await withTransaction(async (connection) => {
      const [user] = await connection.execute(
        "INSERT INTO users (role,full_name,email,phone,password_hash) VALUES ('DRIVER',?,?,?,?)",
        [fullName, email, String(req.body.phone || '').trim() || null, await bcrypt.hash(password, 12)]
      );
      await connection.execute(
        'INSERT INTO driver_profiles (user_id,driver_code) VALUES (?,?)',
        [user.insertId, 'DR-' + String(user.insertId).padStart(6, '0')]
      );
    });
    return res.status(201).json({ message: 'Compte chauffeur créé.' });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Cet email est déjà utilisé.' });
    throw error;
  }
});

router.post('/cities', async (req, res) => {
  const name = String(req.body.name || '').trim();
  if (name.length < 2) return res.status(400).json({ error: 'Nom de ville requis.' });
  try {
    const [result] = await pool.execute('INSERT INTO cities (name) VALUES (?)', [name]);
    return res.status(201).json({ id: result.insertId, name });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Cette ville existe déjà.' });
    throw error;
  }
});

router.post('/routes', async (req, res) => {
  const originId = Number(req.body.originCityId), destinationId = Number(req.body.destinationCityId);
  const fare = Number(req.body.baseFare), minutes = Number(req.body.durationMinutes);
  if (!originId || !destinationId || originId === destinationId || !Number.isFinite(fare) || fare < 0 ||
      !Number.isInteger(minutes) || minutes < 1)
    return res.status(400).json({ error: 'Villes, tarif et durée valide requis.' });
  try {
    const [result] = await pool.execute(
      'INSERT INTO routes (origin_city_id,destination_city_id,base_fare,planned_duration_minutes) VALUES (?,?,?,?)',
      [originId, destinationId, fare, minutes]
    );
    return res.status(201).json({ id: result.insertId });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Cette liaison existe déjà.' });
    throw error;
  }
});

router.post('/vehicles', async (req, res) => {
  const registration = String(req.body.registrationNumber || '').trim().toUpperCase();
  const type = req.body.vehicleType, capacity = Number(req.body.capacity);
  if (!registration || !['BUS', 'LOUAGE'].includes(type) || !Number.isInteger(capacity) || capacity < 1 || capacity > 80)
    return res.status(400).json({ error: 'Immatriculation, type BUS/LOUAGE et capacité valide requis.' });
  try {
    const id = await withTransaction(async (connection) => {
      const [created] = await connection.execute(
        'INSERT INTO vehicles (registration_number,vehicle_type,capacity) VALUES (?,?,?)',
        [registration, type, capacity]
      );
      const seats = Array.from({ length: capacity }, (_, index) => [
        created.insertId, String(index + 1).padStart(2, '0'), index === 0 ? 1 : 0
      ]);
      await connection.query('INSERT INTO vehicle_seats (vehicle_id,seat_number,is_accessible) VALUES ?', [seats]);
      return created.insertId;
    });
    return res.status(201).json({ id, message: 'Véhicule et sièges créés; le siège 01 est marqué accessible.' });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Cette immatriculation existe déjà.' });
    throw error;
  }
});

router.post('/trips', async (req, res) => {
  const routeId = Number(req.body.routeId), vehicleId = Number(req.body.vehicleId);
  const driverId = req.body.driverId ? Number(req.body.driverId) : null;
  const departure = String(req.body.departureAt || '');
  const duration = Number(req.body.durationMinutes || 120);
  if (!routeId || !vehicleId || !departure || Number.isNaN(Date.parse(departure)) ||
      !Number.isInteger(duration) || duration < 1)
    return res.status(400).json({ error: 'Liaison, véhicule, horaire et durée valides requis.' });
  try {
    const id = await withTransaction(async (connection) => {
      const [vehicles] = await connection.execute(
        "SELECT id FROM vehicles WHERE id=? AND vehicle_status='ACTIVE' FOR UPDATE", [vehicleId]
      );
      if (!vehicles.length) throw Object.assign(new Error('Véhicule indisponible.'), { status: 404 });
      if (driverId) {
        const [drivers] = await connection.execute(
          "SELECT user_id FROM driver_profiles WHERE user_id=? AND availability_status='AVAILABLE'", [driverId]
        );
        if (!drivers.length) throw Object.assign(new Error('Chauffeur introuvable ou indisponible.'), { status: 404 });
      }
      const [conflicts] = await connection.execute(
        'SELECT id FROM trips WHERE trip_status IN (?,?,?) ' +
        'AND (vehicle_id=? OR (? IS NOT NULL AND driver_user_id=?)) ' +
        'AND planned_departure_at < DATE_ADD(?, INTERVAL ? MINUTE) ' +
        'AND DATE_ADD(planned_departure_at, INTERVAL COALESCE(estimated_duration_minutes,120) MINUTE) > ? LIMIT 1',
        ['DRAFT', 'PUBLISHED', 'IN_PROGRESS', vehicleId, driverId, driverId, departure, duration, departure]
      );
      if (conflicts.length) throw Object.assign(new Error('Le véhicule ou le chauffeur a déjà un départ à cet horaire.'), { status: 409 });
      const [created] = await connection.execute(
        "INSERT INTO trips (route_id,vehicle_id,driver_user_id,planned_departure_at,estimated_duration_minutes," +
        "trip_status,created_by_admin_user_id,published_at) VALUES (?,?,?,?,?,'PUBLISHED',?,CURRENT_TIMESTAMP)",
        [routeId, vehicleId, driverId, departure.replace('T', ' ').slice(0, 19), duration, req.user.id]
      );
      await connection.execute(
        'INSERT INTO trip_seats (trip_id,vehicle_id,seat_id) SELECT ?,vehicle_id,id FROM vehicle_seats WHERE vehicle_id=?',
        [created.insertId, vehicleId]
      );
      return created.insertId;
    });
    return res.status(201).json({ id, message: 'Départ publié et inventaire des sièges créé.' });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.message });
    throw error;
  }
});


router.patch('/trips/:id', async (req, res) => {
  const routeId = Number(req.body.routeId), driverId = req.body.driverId ? Number(req.body.driverId) : null;
  const departure = String(req.body.departureAt || '');
  const duration = Number(req.body.durationMinutes);
  if (!Number.isInteger(routeId) || routeId < 1 || !departure || Number.isNaN(Date.parse(departure)) ||
      !Number.isInteger(duration) || duration < 1)
    return res.status(400).json({ error: 'Liaison, horaire et durée valides requis.' });
  try {
    await withTransaction(async (connection) => {
      const [rows] = await connection.execute(
        'SELECT id,vehicle_id AS vehicleId,trip_status AS status FROM trips WHERE id=? FOR UPDATE', [req.params.id]
      );
      const trip = rows[0];
      if (!trip) throw Object.assign(new Error('Départ introuvable.'), { status: 404 });
      if (!['DRAFT', 'PUBLISHED'].includes(trip.status))
        throw Object.assign(new Error('Seuls les départs planifiés peuvent être modifiés.'), { status: 409 });
      const [existingReservations] = await connection.execute('SELECT id FROM reservations WHERE trip_id=? LIMIT 1', [trip.id]);
      const [existingSales] = await connection.execute('SELECT id FROM walk_in_sales WHERE trip_id=? LIMIT 1', [trip.id]);
      if (existingReservations.length || existingSales.length) throw Object.assign(new Error('Ce départ possède déjà un historique de réservation ou de vente; sa modification est bloquée.'), { status: 409 });
      const [routes] = await connection.execute('SELECT id FROM routes WHERE id=? AND is_active=1', [routeId]);
      if (!routes.length) throw Object.assign(new Error('Liaison introuvable ou inactive.'), { status: 404 });
      if (driverId) {
        const [drivers] = await connection.execute(
          "SELECT user_id FROM driver_profiles WHERE user_id=? AND availability_status='AVAILABLE'", [driverId]
        );
        if (!drivers.length) throw Object.assign(new Error('Chauffeur introuvable ou indisponible.'), { status: 404 });
      }
      const normalizedDeparture = departure.replace('T', ' ').slice(0, 19);
      const [conflicts] = await connection.execute(
        'SELECT id FROM trips WHERE id<>? AND trip_status IN (?,?,?) ' +
        'AND (vehicle_id=? OR (? IS NOT NULL AND driver_user_id=?)) ' +
        'AND planned_departure_at < DATE_ADD(?, INTERVAL ? MINUTE) ' +
        'AND DATE_ADD(planned_departure_at, INTERVAL COALESCE(estimated_duration_minutes,120) MINUTE) > ? LIMIT 1',
        [trip.id, 'DRAFT', 'PUBLISHED', 'IN_PROGRESS', trip.vehicleId, driverId, driverId, normalizedDeparture, duration, normalizedDeparture]
      );
      if (conflicts.length) throw Object.assign(new Error('Le véhicule ou le chauffeur a déjà un départ à cet horaire.'), { status: 409 });
      await connection.execute(
        'UPDATE trips SET route_id=?,driver_user_id=?,planned_departure_at=?,estimated_duration_minutes=? WHERE id=?',
        [routeId, driverId, normalizedDeparture, duration, trip.id]
      );
    });
    return res.json({ message: 'Départ modifié.' });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.message });
    throw error;
  }
});

router.delete('/trips/:id', async (req, res) => {
  try {
    await withTransaction(async (connection) => {
      const [rows] = await connection.execute('SELECT id,trip_status AS status FROM trips WHERE id=? FOR UPDATE', [req.params.id]);
      const trip = rows[0];
      if (!trip) throw Object.assign(new Error('Départ introuvable.'), { status: 404 });
      if (!['DRAFT', 'PUBLISHED'].includes(trip.status))
        throw Object.assign(new Error('Ce départ ne peut plus être supprimé.'), { status: 409 });
      const [allocations] = await connection.execute('SELECT seat_id FROM seat_allocations WHERE trip_id=? LIMIT 1', [trip.id]);
      if (allocations.length) throw Object.assign(new Error('Impossible de supprimer ce départ : des sièges sont déjà réservés ou vendus.'), { status: 409 });
      await connection.execute("UPDATE trips SET trip_status='CANCELLED' WHERE id=?", [trip.id]);
    });
    return res.json({ message: 'Départ annulé et retiré des recherches. Son historique est conservé.' });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.message });
    throw error;
  }
});

router.get('/trips', async (_req, res) => {
  const [trips] = await pool.execute(
    'SELECT t.id,t.route_id AS routeId,t.driver_user_id AS driverId,t.estimated_duration_minutes AS durationMinutes,' +
    't.planned_departure_at AS departureAt,t.trip_status AS status,' +
    'o.name AS origin,d.name AS destination,v.registration_number AS vehicle,u.full_name AS driver ' +
    'FROM trips t JOIN routes r ON r.id=t.route_id JOIN cities o ON o.id=r.origin_city_id ' +
    'JOIN cities d ON d.id=r.destination_city_id JOIN vehicles v ON v.id=t.vehicle_id ' +
    'LEFT JOIN users u ON u.id=t.driver_user_id ORDER BY t.planned_departure_at DESC LIMIT 100'
  );
  return res.json({ trips });
});
export default router;
