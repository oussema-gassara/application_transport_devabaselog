import { Router } from 'express';
import { pool, withTransaction } from '../db.js';
import { requireAuth, allowRoles } from '../middleware/auth.js';
import { createTicket, hashQrToken } from '../utils/tickets.js';

const router = Router();
router.use(requireAuth, allowRoles('DRIVER'));

async function assignedTrip(connection, tripId, driverId, lock = false) {
  const [rows] = await connection.execute(
    'SELECT t.id,t.trip_status AS tripStatus,t.boarding_status AS boardingStatus,t.vehicle_id,' +
    't.planned_departure_at AS departureAt,r.base_fare AS baseFare,v.capacity ' +
    'FROM trips t JOIN routes r ON r.id=t.route_id JOIN vehicles v ON v.id=t.vehicle_id ' +
    'WHERE t.id=? AND t.driver_user_id=?' + (lock ? ' FOR UPDATE' : ''),
    [tripId, driverId]
  );
  return rows[0];
}

router.get('/trips', async (req, res) => {
  const [trips] = await pool.execute(
    'SELECT t.id,t.planned_departure_at AS departureAt,t.trip_status AS status,' +
    't.boarding_status AS boardingStatus,o.name AS origin,d.name AS destination,' +
    'v.registration_number AS vehicle,r.base_fare AS baseFare ' +
    'FROM trips t JOIN routes r ON r.id=t.route_id JOIN cities o ON o.id=r.origin_city_id ' +
    'JOIN cities d ON d.id=r.destination_city_id JOIN vehicles v ON v.id=t.vehicle_id ' +
    'WHERE t.driver_user_id=? ORDER BY t.planned_departure_at DESC', [req.user.id]
  );
  return res.json({ trips });
});
router.get('/trips/:tripId/reservations', async (req, res) => {
  const [owned] = await pool.execute('SELECT id FROM trips WHERE id=? AND driver_user_id=?', [req.params.tripId, req.user.id]);
  if (!owned.length) return res.status(404).json({ error: 'Départ non affecté à ce chauffeur.' });
  const [reservations] = await pool.execute(
    'SELECT r.id,r.seat_id AS seatId,vs.seat_number AS seatNumber,u.full_name AS client,u.phone,' +
    'r.reservation_status AS status,r.final_amount AS amount,p.payment_status AS paymentStatus,' +
    'r.attendance_status AS attendanceStatus FROM reservations r JOIN users u ON u.id=r.client_user_id ' +
    'JOIN vehicle_seats vs ON vs.id=r.seat_id LEFT JOIN payments p ON p.reservation_id=r.id ' +
    'WHERE r.trip_id=? ORDER BY vs.seat_number', [req.params.tripId]
  );
  return res.json({ reservations });
});
router.post('/trips/:tripId/boarding', async (req, res) => {
  const action = req.body.action;
  if (!['OPEN', 'CLOSED'].includes(action))
    return res.status(400).json({ error: 'Action attendue : OPEN ou CLOSED.' });
  try {
    const status = await withTransaction(async (connection) => {
      const trip = await assignedTrip(connection, req.params.tripId, req.user.id, true);
      if (!trip) throw Object.assign(new Error('Départ non affecté à ce chauffeur.'), { status: 404 });
      if (action === 'OPEN' && trip.tripStatus !== 'PUBLISHED')
        throw Object.assign(new Error('Seul un départ publié peut ouvrir l’embarquement.'), { status: 409 });
      if (action === 'CLOSED' && trip.boardingStatus !== 'OPEN')
        throw Object.assign(new Error('L’embarquement n’est pas ouvert.'), { status: 409 });
      await connection.execute('UPDATE trips SET boarding_status=? WHERE id=?', [action, trip.id]);
      return action;
    });
    return res.json({ boardingStatus: status });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.message });
    throw error;
  }
});
router.post('/trips/:tripId/sales', async (req, res) => {
  const seatId = Number(req.body.seatId);
  if (!Number.isInteger(seatId)) return res.status(400).json({ error: 'Siège requis.' });
  try {
    const sale = await withTransaction(async (connection) => {
      const trip = await assignedTrip(connection, req.params.tripId, req.user.id, true);
      if (!trip) throw Object.assign(new Error('Départ non affecté à ce chauffeur.'), { status: 404 });
      if (trip.tripStatus !== 'PUBLISHED' || trip.boardingStatus !== 'OPEN')
        throw Object.assign(new Error('La vente directe est disponible pendant l’embarquement ouvert.'), { status: 409 });
      const [seat] = await connection.execute(
        'SELECT seat_id FROM trip_seats WHERE trip_id=? AND seat_id=?', [trip.id, seatId]
      );
      if (!seat.length) throw Object.assign(new Error('Siège invalide.'), { status: 400 });
      const [allocated] = await connection.execute(
        'SELECT seat_id FROM seat_allocations WHERE trip_id=? AND seat_id=? FOR UPDATE', [trip.id, seatId]
      );
      if (allocated.length) throw Object.assign(new Error('Ce siège est déjà attribué.'), { status: 409 });
      const price = Number(trip.baseFare);
      const [created] = await connection.execute(
        "INSERT INTO walk_in_sales (trip_id,seat_id,driver_user_id,passenger_name,passenger_phone,payment_method,sale_status,amount) " +
        "VALUES (?,?,?,NULLIF(?,''),NULLIF(?,''),'CASH','COMPLETED',?)",
        [trip.id, seatId, req.user.id, String(req.body.passengerName || '').trim(),
          String(req.body.passengerPhone || '').trim(), price]
      );
      await connection.execute(
        'INSERT INTO seat_allocations (trip_id,seat_id,walk_in_sale_id) VALUES (?,?,?)',
        [trip.id, seatId, created.insertId]
      );
      await connection.execute(
        "INSERT INTO payments (walk_in_sale_id,payment_method,payment_status,amount,paid_at) VALUES (?,'CASH','PAID',?,CURRENT_TIMESTAMP)",
        [created.insertId, price]
      );
      return { saleId: created.insertId, ticket: await createTicket(connection, 'walk_in_sale_id', created.insertId) };
    });
    return res.status(201).json({ message: 'Vente enregistrée et siège attribué.', ...sale });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.message });
    if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Ce siège est déjà attribué.' });
    throw error;
  }
});
router.post('/boarding/scan', async (req, res) => {
  const token = String(req.body.token || '').trim();
  if (!token) return res.status(400).json({ error: 'QR Code requis.' });
  const [rows] = await pool.execute(
    'SELECT tk.id AS ticketId,tk.ticket_status AS ticketStatus,t.id AS tripId,' +
    't.boarding_status AS boardingStatus,t.driver_user_id AS driverId,vs.seat_number AS seatNumber,' +
    'COALESCE(r.reservation_status,ws.sale_status) AS sourceStatus,' +
    'COALESCE(p.payment_status,wp.payment_status) AS paymentStatus,' +
    'COALESCE(r.final_amount,ws.amount) AS amount,COALESCE(u.full_name,ws.passenger_name,\"Vente directe\") AS passenger ' +
    'FROM tickets tk LEFT JOIN reservations r ON r.id=tk.reservation_id LEFT JOIN walk_in_sales ws ON ws.id=tk.walk_in_sale_id ' +
    'JOIN trips t ON t.id=COALESCE(r.trip_id,ws.trip_id) ' +
    'JOIN vehicle_seats vs ON vs.id=COALESCE(r.seat_id,ws.seat_id) ' +
    'LEFT JOIN payments p ON p.reservation_id=r.id LEFT JOIN payments wp ON wp.walk_in_sale_id=ws.id ' +
    'LEFT JOIN users u ON u.id=r.client_user_id WHERE tk.qr_token_hash=?', [hashQrToken(token)]
  );
  const ticket = rows[0];
  if (!ticket) return res.status(404).json({ error: 'QR Code inconnu.' });
  if (String(ticket.driverId) !== String(req.user.id))
    return res.status(403).json({ error: 'Ce billet appartient à un départ affecté à un autre chauffeur.' });
  if (ticket.ticketStatus !== 'VALID') return res.status(409).json({ error: 'Ce billet a déjà été utilisé ou annulé.' });
  if (ticket.boardingStatus !== 'OPEN') return res.status(409).json({ error: 'L’embarquement de ce départ n’est pas ouvert.' });
  if (['CANCELLED', 'REFUNDED'].includes(ticket.sourceStatus))
    return res.status(409).json({ error: 'La réservation ou la vente est annulée.' });
  return res.json({
    ticketId: ticket.ticketId, tripId: ticket.tripId, seatNumber: ticket.seatNumber,
    passenger: ticket.passenger, amount: ticket.amount, paymentStatus: ticket.paymentStatus,
    paymentRequired: ticket.paymentStatus !== 'PAID',
    message: ticket.paymentStatus === 'PAID' ? 'Billet valide, prêt à embarquer.' : 'Encaisser le montant affiché avant de confirmer.'
  });
});
router.post('/boarding/confirm', async (req, res) => {
  const token = String(req.body.token || '').trim();
  if (!token) return res.status(400).json({ error: 'QR Code requis.' });
  try {
    const boarded = await withTransaction(async (connection) => {
      const [rows] = await connection.execute(
        'SELECT tk.id AS ticketId,tk.ticket_status AS ticketStatus,r.id AS reservationId,' +
        'r.reservation_status AS reservationStatus,ws.id AS saleId,ws.sale_status AS saleStatus,' +
        't.id AS tripId,t.driver_user_id AS driverId,t.boarding_status AS boardingStatus,' +
        'p.id AS paymentId,p.payment_status AS paymentStatus ' +
        'FROM tickets tk LEFT JOIN reservations r ON r.id=tk.reservation_id LEFT JOIN walk_in_sales ws ON ws.id=tk.walk_in_sale_id ' +
        'JOIN trips t ON t.id=COALESCE(r.trip_id,ws.trip_id) ' +
        'LEFT JOIN payments p ON p.reservation_id=r.id OR p.walk_in_sale_id=ws.id ' +
        'WHERE tk.qr_token_hash=? FOR UPDATE', [hashQrToken(token)]
      );
      const ticket = rows[0];
      if (!ticket) throw Object.assign(new Error('QR Code inconnu.'), { status: 404 });
      if (String(ticket.driverId) !== String(req.user.id))
        throw Object.assign(new Error('Départ non affecté à ce chauffeur.'), { status: 403 });
      if (ticket.ticketStatus !== 'VALID') throw Object.assign(new Error('Billet déjà utilisé ou annulé.'), { status: 409 });
      if (ticket.boardingStatus !== 'OPEN') throw Object.assign(new Error('Embarquement fermé.'), { status: 409 });
      if (ticket.reservationStatus === 'CANCELLED' || ticket.saleStatus === 'CANCELLED')
        throw Object.assign(new Error('Billet annulé.'), { status: 409 });
      if (ticket.reservationId && ticket.paymentStatus !== 'PAID' && req.body.cashReceived !== true)
        throw Object.assign(new Error('Confirme la réception des espèces avant l’embarquement.'), { status: 409 });
      if (ticket.reservationId && ticket.paymentStatus !== 'PAID') {
        await connection.execute(
          "UPDATE payments SET payment_status='PAID',payment_method='CASH',paid_at=CURRENT_TIMESTAMP WHERE id=?",
          [ticket.paymentId]
        );
      }
      await connection.execute(
        'INSERT INTO boarding_records (ticket_id,driver_user_id,cash_confirmed) VALUES (?,?,?)',
        [ticket.ticketId, req.user.id, ticket.reservationId && ticket.paymentStatus !== 'PAID' ? 1 : 0]
      );
      await connection.execute("UPDATE tickets SET ticket_status='BOARDED' WHERE id=?", [ticket.ticketId]);
      if (ticket.reservationId)
        await connection.execute("UPDATE reservations SET attendance_status='BOARDED' WHERE id=?", [ticket.reservationId]);
      return { ticketId: ticket.ticketId, message: 'Embarquement confirmé.' };
    });
    return res.json(boarded);
  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.message });
    if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Billet déjà embarqué.' });
    throw error;
  }
});
router.post('/trips/:tripId/start', async (req, res) => {
  const [result] = await pool.execute(
    "UPDATE trips SET trip_status='IN_PROGRESS',actual_departure_at=COALESCE(actual_departure_at,CURRENT_TIMESTAMP) " +
    "WHERE id=? AND driver_user_id=? AND trip_status='PUBLISHED' AND boarding_status='CLOSED'",
    [req.params.tripId, req.user.id]
  );
  if (!result.affectedRows) return res.status(409).json({ error: 'Ferme l’embarquement avant de démarrer le départ.' });
  return res.json({ message: 'Trajet démarré.' });
});
router.post('/trips/:tripId/finish', async (req, res) => {
  const [result] = await pool.execute(
    "UPDATE trips SET trip_status='COMPLETED',actual_arrival_at=CURRENT_TIMESTAMP," +
    'actual_duration_minutes=TIMESTAMPDIFF(MINUTE,actual_departure_at,CURRENT_TIMESTAMP) ' +
    "WHERE id=? AND driver_user_id=? AND trip_status='IN_PROGRESS'",
    [req.params.tripId, req.user.id]
  );
  if (!result.affectedRows) return res.status(409).json({ error: 'Ce trajet ne peut pas être clôturé.' });
  return res.json({ message: 'Trajet terminé.' });
});
router.post('/trips/:tripId/gps', async (req, res) => {
  const latitude = Number(req.body.latitude), longitude = Number(req.body.longitude);
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
      !Number.isFinite(longitude) || longitude < -180 || longitude > 180)
    return res.status(400).json({ error: 'Coordonnées GPS invalides.' });
  const [trips] = await pool.execute(
    "SELECT id FROM trips WHERE id=? AND driver_user_id=? AND trip_status='IN_PROGRESS'",
    [req.params.tripId, req.user.id]
  );
  if (!trips.length) return res.status(409).json({ error: 'Le GPS est accepté uniquement pendant un trajet actif.' });
  const accuracy = Number(req.body.accuracyMeters);
  await pool.execute(
    'INSERT INTO gps_locations (trip_id,latitude,longitude,accuracy_meters) VALUES (?,?,?,?)',
    [req.params.tripId, latitude, longitude, Number.isFinite(accuracy) && accuracy >= 0 ? accuracy : null]
  );
  return res.status(201).json({ message: 'Position GPS enregistrée.' });
});
export default router;
