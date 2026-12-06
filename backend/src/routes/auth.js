import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { pool, withTransaction } from '../db.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
function publicUser(row) {
  return { id: row.id, role: row.role, fullName: row.full_name, email: row.email, phone: row.phone };
}
router.post('/register', async (req, res) => {
  const fullName = String(req.body.fullName || '').trim();
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  const phone = String(req.body.phone || '').trim() || null;
  if (fullName.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8)
    return res.status(400).json({ error: 'Nom, email valide et mot de passe de 8 caractères minimum requis.' });
  try {
    const id = await withTransaction(async (connection) => {
      const [user] = await connection.execute(
        "INSERT INTO users (role, full_name, email, phone, password_hash) VALUES ('CLIENT', ?, ?, ?, ?)",
        [fullName, email, phone, await bcrypt.hash(password, 12)]
      );
      await connection.execute('INSERT INTO client_profiles (user_id, client_number) VALUES (?, ?)',
        [user.insertId, 'CL-' + String(user.insertId).padStart(6, '0')]);
      return user.insertId;
    });
    const [rows] = await pool.execute('SELECT * FROM users WHERE id = ?', [id]);
    return res.status(201).json({ user: publicUser(rows[0]) });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Cet email est déjà utilisé.' });
    throw error;
  }
});
router.post('/login', async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  const [rows] = await pool.execute(
    'SELECT id, role, full_name, email, phone, password_hash, account_status FROM users WHERE email = ?', [email]
  );
  const user = rows[0];
  if (!user || user.account_status !== 'ACTIVE' || !(await bcrypt.compare(password, user.password_hash)))
    return res.status(401).json({ error: 'Email ou mot de passe incorrect.' });
  const token = jwt.sign(
    { id: String(user.id), role: user.role, fullName: user.full_name, email: user.email },
    process.env.JWT_SECRET, { expiresIn: '12h' }
  );
  return res.json({ token, user: publicUser(user) });
});
router.get('/me', requireAuth, async (req, res) => {
  const [rows] = await pool.execute(
    'SELECT id, role, full_name, email, phone FROM users WHERE id = ? AND account_status = ?', [req.user.id, 'ACTIVE']
  );
  return rows[0] ? res.json({ user: publicUser(rows[0]) }) : res.status(404).json({ error: 'Compte introuvable.' });
});
export default router;
