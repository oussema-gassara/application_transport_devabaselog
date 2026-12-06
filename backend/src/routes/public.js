import { Router } from 'express';
import { pool } from '../db.js';

const router = Router();
router.get('/cities', async (_req, res) => {
  const [cities] = await pool.execute('SELECT id, name FROM cities WHERE is_active = 1 ORDER BY name');
  return res.json({ cities });
});
router.get('/routes', async (_req, res) => {
  const [routes] = await pool.execute(
    'SELECT r.id, r.base_fare AS baseFare, r.planned_duration_minutes AS durationMinutes, ' +
    'o.id AS originId, o.name AS origin, d.id AS destinationId, d.name AS destination ' +
    'FROM routes r JOIN cities o ON o.id=r.origin_city_id JOIN cities d ON d.id=r.destination_city_id ' +
    'WHERE r.is_active=1 AND o.is_active=1 AND d.is_active=1 ORDER BY o.name,d.name'
  );
  return res.json({ routes });
});
router.get('/trips', async (req, res) => {
  const { originId, destinationId, date, type } = req.query;
  if (!originId || !destinationId || !date || originId === destinationId ||
      !/^\d{4}-\d{2}-\d{2}$/.test(String(date)))
    return res.status(400).json({ error: 'Départ, destination et date valide sont requis.' });
  const [trips] = await pool.execute(
    'SELECT t.id,t.planned_departure_at AS departureAt,t.current_eta AS currentEta,t.trip_status AS status,' +
    'v.vehicle_type AS vehicleType,v.capacity,r.base_fare AS baseFare,r.planned_duration_minutes AS durationMinutes,' +
    'o.name AS origin,d.name AS destination,COUNT(ts.seat_id) AS totalSeats,' +
    'SUM(CASE WHEN sa.seat_id IS NULL THEN 1 ELSE 0 END) AS availableSeats ' +
    'FROM trips t JOIN routes r ON r.id=t.route_id JOIN cities o ON o.id=r.origin_city_id ' +
    'JOIN cities d ON d.id=r.destination_city_id JOIN vehicles v ON v.id=t.vehicle_id ' +
    'JOIN trip_seats ts ON ts.trip_id=t.id LEFT JOIN seat_allocations sa ON sa.trip_id=ts.trip_id AND sa.seat_id=ts.seat_id ' +
    'WHERE t.trip_status=? AND r.is_active=1 AND r.origin_city_id=? AND r.destination_city_id=? ' +
    'AND DATE(t.planned_departure_at) >= CURRENT_DATE() ' +
    'AND DATE(t.planned_departure_at) BETWEEN ? AND DATE_ADD(?, INTERVAL 2 DAY) ' +
    'AND (? IS NULL OR v.vehicle_type=?) GROUP BY t.id HAVING availableSeats>0 ORDER BY t.planned_departure_at',
    ['PUBLISHED', originId, destinationId, date, date, type || null, type || null]
  );
  return res.json({ trips });
});
router.get('/trips/:tripId/seats', async (req, res) => {
  const [seats] = await pool.execute(
    'SELECT ts.seat_id AS id,vs.seat_number AS seatNumber,vs.is_accessible AS isAccessible,' +
    'IF(sa.seat_id IS NULL,1,0) AS available FROM trip_seats ts JOIN vehicle_seats vs ON vs.id=ts.seat_id ' +
    'LEFT JOIN seat_allocations sa ON sa.trip_id=ts.trip_id AND sa.seat_id=ts.seat_id ' +
    'WHERE ts.trip_id=? ORDER BY vs.seat_number', [req.params.tripId]
  );
  if (!seats.length) return res.status(404).json({ error: 'Départ introuvable ou sans sièges.' });
  return res.json({ seats });
});
export default router;
