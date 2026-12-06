import { Router } from 'express';
import { pool, withTransaction } from '../db.js';
import { requireAuth, allowRoles } from '../middleware/auth.js';
import { createTicket } from '../utils/tickets.js';

const router = Router();
router.use(requireAuth, allowRoles('CLIENT'));

router.get('/reservations', async (req, res) => {
  const [reservations] = await pool.execute(
    'SELECT r.id,r.trip_id AS tripId,r.seat_id AS seatId,vs.seat_number AS seatNumber,' +
    'r.payment_mode AS paymentMode,r.reservation_status AS status,r.attendance_status AS attendanceStatus,' +
    'r.fare_amount AS fareAmount,r.discount_amount AS discountAmount,r.final_amount AS finalAmount,' +
    't.planned_departure_at AS departureAt,t.trip_status AS tripStatus,o.name AS origin,d.name AS destination,' +
    'p.payment_status AS paymentStatus,tk.ticket_status AS ticketStatus ' +
    'FROM reservations r JOIN trips t ON t.id=r.trip_id JOIN routes rt ON rt.id=t.route_id ' +
    'JOIN cities o ON o.id=rt.origin_city_id JOIN cities d ON d.id=rt.destination_city_id ' +
    'JOIN vehicle_seats vs ON vs.id=r.seat_id LEFT JOIN payments p ON p.reservation_id=r.id ' +
    'LEFT JOIN tickets tk ON tk.reservation_id=r.id WHERE r.client_user_id=? ORDER BY r.created_at DESC',
    [req.user.id]
  );
  return res.json({ reservations });
});
router.get('/pmr-status', async (req, res) => {
  const [rows] = await pool.execute(
    'SELECT verification_status AS status,requested_at AS requestedAt,validated_at AS validatedAt,admin_note AS note ' +
    'FROM client_pmr_profiles WHERE client_user_id=?', [req.user.id]
  );
  return res.json({ pmr: rows[0] || { status: 'NOT_REQUESTED' } });
});
router.post('/pmr-request', async (req, res) => {
  await pool.execute(
    "INSERT INTO client_pmr_profiles (client_user_id,verification_status) VALUES (?,'PENDING') " +
    "ON DUPLICATE KEY UPDATE verification_status='PENDING',requested_at=CURRENT_TIMESTAMP," +
    'validated_by_admin_user_id=NULL,validated_at=NULL,admin_note=NULL', [req.user.id]
  );
  return res.status(201).json({ message: 'Demande PMR envoyée à l’administration.' });
});
router.post('/reservations', async (req, res) => {
  const tripId = Number(req.body.tripId), seatId = Number(req.body.seatId);
  const paymentMode = req.body.paymentMode || 'PAY_ON_SITE';
  if (!Number.isInteger(tripId) || !Number.isInteger(seatId))
    return res.status(400).json({ error: 'Départ et siège valides requis.' });
  if (!['PAY_ON_SITE', 'ONLINE'].includes(paymentMode))
    return res.status(400).json({ error: 'Mode de paiement invalide.' });
  if (paymentMode === 'ONLINE') {
    if (req.body.paymentSimulation !== true)
      return res.status(400).json({ error: 'Le paiement en ligne est simulé; confirme le paiement de démonstration.' });
    if (req.body.paymentOutcome === 'FAILED')
      return res.status(402).json({ error: 'Paiement simulé refusé. Aucune réservation n’a été créée.' });
    if (req.body.paymentOutcome !== 'SUCCESS')
      return res.status(400).json({ error: 'Résultat de simulation invalide.' });
  }
  try {
    const result = await withTransaction(async (connection) => {
      const [rows] = await connection.execute(
        'SELECT t.id,t.trip_status,v.capacity,r.base_fare FROM trips t ' +
        'JOIN vehicles v ON v.id=t.vehicle_id JOIN routes r ON r.id=t.route_id WHERE t.id=? FOR UPDATE',
        [tripId]
      );
      const trip = rows[0];
      if (!trip || trip.trip_status !== 'PUBLISHED')
        throw Object.assign(new Error('Ce départ n’est plus disponible.'), { status: 409 });
      const [seats] = await connection.execute(
        'SELECT seat_id FROM trip_seats WHERE trip_id=? AND seat_id=?', [tripId, seatId]
      );
      if (!seats.length) throw Object.assign(new Error('Ce siège n’appartient pas à ce départ.'), { status: 400 });
      const [allocated] = await connection.execute(
        'SELECT seat_id FROM seat_allocations WHERE trip_id=? AND seat_id=? FOR UPDATE', [tripId, seatId]
      );
      if (allocated.length) throw Object.assign(new Error('Ce siège vient d’être réservé.'), { status: 409 });
      if (paymentMode === 'PAY_ON_SITE') {
        const [count] = await connection.execute(
          "SELECT COUNT(*) AS total FROM reservations WHERE trip_id=? AND payment_mode='PAY_ON_SITE' " +
          "AND reservation_status IN ('PENDING','CONFIRMED')", [tripId]
        );
        const limit = Math.floor(Number(trip.capacity) * 0.25);
        if (Number(count[0].total) >= limit)
          throw Object.assign(new Error('Le quota des réservations préalables avec paiement sur place (25 %) est atteint.'), { status: 409 });
      }
      const [pmr] = await connection.execute(
        "SELECT verification_status FROM client_pmr_profiles WHERE client_user_id=? AND verification_status='APPROVED'",
        [req.user.id]
      );
      const rate = pmr.length ? 0.06 : 0;
      const fare = Number(trip.base_fare), discount = Math.round(fare * rate * 100) / 100;
      const amount = Math.round((fare - discount) * 100) / 100;
      const [reservation] = await connection.execute(
        "INSERT INTO reservations (client_user_id,trip_id,seat_id,payment_mode,reservation_status," +
        "fare_amount,discount_rate,discount_amount,final_amount) VALUES (?,?,?,?,'CONFIRMED',?,?,?,?)",
        [req.user.id, tripId, seatId, paymentMode, fare, rate, discount, amount]
      );
      if (paymentMode === 'ONLINE') {
        await connection.execute(
          "INSERT INTO payments (reservation_id,payment_method,payment_status,amount,paid_at) " +
          "VALUES (?,'ONLINE','PAID',?,CURRENT_TIMESTAMP)",
          [reservation.insertId, amount]
        );
      } else {
        await connection.execute(
          "INSERT INTO payments (reservation_id,payment_method,payment_status,amount) VALUES (?,'CASH','PENDING',?)",
          [reservation.insertId, amount]
        );
      }
      const ticket = await createTicket(connection, 'reservation_id', reservation.insertId);
      await connection.execute(
        'INSERT INTO seat_allocations (trip_id,seat_id,reservation_id) VALUES (?,?,?)',
        [tripId, seatId, reservation.insertId]
      );
      return {
        reservationId: reservation.insertId, ticket, paymentMode,
        paymentStatus: paymentMode === 'ONLINE' ? 'PAID' : 'PENDING'
      };
    });
    return res.status(201).json({
      message: result.paymentMode === 'ONLINE'
        ? 'Paiement en ligne simulé réussi. Réservation confirmée; aucun débit réel.'
        : 'Réservation enregistrée. Le paiement sera confirmé à l’embarquement.',
      reservationId: result.reservationId, paymentMode: result.paymentMode,
      paymentStatus: result.paymentStatus, ticket: result.ticket
    });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.message });
    if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Ce siège vient d’être réservé.' });
    throw error;
  }
});

router.patch('/reservations/:id', async (req, res) => {
  const seatId = Number(req.body.seatId);
  if (!Number.isInteger(seatId) || seatId < 1)
    return res.status(400).json({ error: 'Choisis un siège valide.' });
  try {
    await withTransaction(async (connection) => {
      const [rows] = await connection.execute(
        'SELECT r.id,r.trip_id AS tripId,r.seat_id AS currentSeatId,r.reservation_status AS status,' +
        'r.attendance_status AS attendanceStatus,t.trip_status AS tripStatus,t.planned_departure_at AS departureAt ' +
        'FROM reservations r JOIN trips t ON t.id=r.trip_id ' +
        'WHERE r.id=? AND r.client_user_id=? FOR UPDATE', [req.params.id, req.user.id]
      );
      const reservation = rows[0];
      if (!reservation) throw Object.assign(new Error('Réservation introuvable.'), { status: 404 });
      if (reservation.status !== 'CONFIRMED' || reservation.attendanceStatus !== 'PENDING' ||
          reservation.tripStatus !== 'PUBLISHED' || new Date(reservation.departureAt) <= new Date())
        throw Object.assign(new Error('Cette réservation ne peut plus être modifiée.'), { status: 409 });
      const [validSeat] = await connection.execute(
        'SELECT seat_id FROM trip_seats WHERE trip_id=? AND seat_id=?', [reservation.tripId, seatId]
      );
      if (!validSeat.length) throw Object.assign(new Error('Ce siège ne fait pas partie de ce départ.'), { status: 400 });
      if (seatId === Number(reservation.currentSeatId)) return;
      const [allocated] = await connection.execute(
        'SELECT seat_id FROM seat_allocations WHERE trip_id=? AND seat_id=? FOR UPDATE', [reservation.tripId, seatId]
      );
      if (allocated.length) throw Object.assign(new Error('Ce siège est déjà réservé.'), { status: 409 });
      await connection.execute(
        'DELETE FROM seat_allocations WHERE trip_id=? AND seat_id=? AND reservation_id=?',
        [reservation.tripId, reservation.currentSeatId, reservation.id]
      );
      await connection.execute(
        'UPDATE reservations SET seat_id=? WHERE id=?', [seatId, reservation.id]
      );
      await connection.execute(
        'INSERT INTO seat_allocations (trip_id,seat_id,reservation_id) VALUES (?,?,?)',
        [reservation.tripId, seatId, reservation.id]
      );
    });
    return res.json({ message: 'Votre siège a été modifié.' });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.message });
    if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Ce siège vient d’être attribué.' });
    throw error;
  }
});

router.post('/reservations/:id/cancel', async (req, res) => {
  try {
    await withTransaction(async (connection) => {
      const [rows] = await connection.execute(
        'SELECT r.id,r.trip_id AS tripId,r.seat_id AS seatId,r.reservation_status AS status,' +
        'r.attendance_status AS attendanceStatus,t.trip_status AS tripStatus,t.planned_departure_at AS departureAt ' +
        'FROM reservations r JOIN trips t ON t.id=r.trip_id ' +
        'WHERE r.id=? AND r.client_user_id=? FOR UPDATE', [req.params.id, req.user.id]
      );
      const reservation = rows[0];
      if (!reservation) throw Object.assign(new Error('Réservation introuvable.'), { status: 404 });
      if (reservation.status !== 'CONFIRMED' || reservation.attendanceStatus !== 'PENDING' ||
          reservation.tripStatus !== 'PUBLISHED' || new Date(reservation.departureAt) <= new Date())
        throw Object.assign(new Error('Cette réservation ne peut plus être annulée.'), { status: 409 });
      await connection.execute(
        "UPDATE reservations SET reservation_status='CANCELLED' WHERE id=?", [reservation.id]
      );
      await connection.execute(
        "UPDATE tickets SET ticket_status='VOID' WHERE reservation_id=? AND ticket_status='VALID'", [reservation.id]
      );
      await connection.execute(
        "UPDATE payments SET refunded_at=IF(payment_status='PAID',CURRENT_TIMESTAMP,refunded_at)," +
        "payment_status=IF(payment_status='PAID','REFUNDED','FAILED') WHERE reservation_id=? AND payment_status IN ('PAID','PENDING')",
        [reservation.id]
      );
      await connection.execute(
        'DELETE FROM seat_allocations WHERE trip_id=? AND seat_id=? AND reservation_id=?',
        [reservation.tripId, reservation.seatId, reservation.id]
      );
    });
    return res.json({ message: 'Réservation annulée. Le siège est de nouveau disponible. Les paiements de démonstration ne déclenchent aucun remboursement bancaire.' });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.message });
    throw error;
  }
});

router.get('/reservations/:id/tracking', async (req, res) => {
  const [rows] = await pool.execute(
    'SELECT r.id,t.id AS tripId,t.trip_status AS tripStatus,t.planned_departure_at AS departureAt,' +
    'o.name AS origin,d.name AS destination,v.registration_number AS vehicle,' +
    'g.latitude,g.longitude,g.accuracy_meters AS accuracyMeters,g.recorded_at AS recordedAt ' +
    'FROM reservations r JOIN trips t ON t.id=r.trip_id JOIN routes rt ON rt.id=t.route_id ' +
    'JOIN cities o ON o.id=rt.origin_city_id JOIN cities d ON d.id=rt.destination_city_id ' +
    'JOIN vehicles v ON v.id=t.vehicle_id LEFT JOIN gps_locations g ON g.id=(' +
    'SELECT gl.id FROM gps_locations gl WHERE gl.trip_id=t.id ORDER BY gl.recorded_at DESC,gl.id DESC LIMIT 1) ' +
    'WHERE r.id=? AND r.client_user_id=? AND r.reservation_status=\'CONFIRMED\'',
    [req.params.id, req.user.id]
  );
  if (!rows.length) return res.status(404).json({ error: 'Réservation active introuvable.' });
  const tracking = rows[0];
  if (tracking.tripStatus !== 'IN_PROGRESS')
    return res.status(409).json({ error: 'Le suivi sera disponible lorsque le chauffeur démarrera le trajet.' });
  return res.json({ tracking });
});

router.post('/reservations/:id/qr', async (req, res) => {
  const [rows] = await pool.execute(
    "SELECT tk.id,tk.ticket_status,r.payment_mode AS paymentMode,p.payment_status AS paymentStatus " +
    "FROM tickets tk JOIN reservations r ON r.id=tk.reservation_id " +
    "LEFT JOIN payments p ON p.reservation_id=r.id WHERE r.id=? AND r.client_user_id=?",
    [req.params.id, req.user.id]
  );
  if (!rows.length) return res.status(404).json({ error: 'Billet introuvable.' });
  if (rows[0].ticket_status !== 'VALID')
    return res.status(409).json({ error: 'Ce billet a déjà été utilisé ou annulé.' });
  const { randomBytes, createHash } = await import('node:crypto');
  const QRCode = (await import('qrcode')).default;
  const token = randomBytes(32).toString('base64url');
  const hash = createHash('sha256').update(token).digest('hex');
  await pool.execute('UPDATE tickets SET qr_token_hash=? WHERE id=?', [hash, rows[0].id]);
  return res.json({
    ticket: {
      id: rows[0].id, token, paymentMode: rows[0].paymentMode, paymentStatus: rows[0].paymentStatus,
      qrDataUrl: await QRCode.toDataURL(token, { margin: 1, width: 220 })
    }
  });
});
export default router;
