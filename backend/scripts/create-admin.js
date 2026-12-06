import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { pool, withTransaction } from '../src/db.js';

const name = String(process.env.ADMIN_NAME || '').trim();
const email = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
const password = String(process.env.ADMIN_PASSWORD || '');
if (!name || !email.includes('@') || password.length < 12 || password.includes('remplacer')) {
  console.error('Renseigne ADMIN_NAME, ADMIN_EMAIL et un ADMIN_PASSWORD de 12 caractères minimum dans backend/.env.');
  process.exit(1);
}
try {
  await withTransaction(async (connection) => {
    const [existing] = await connection.execute('SELECT id,role FROM users WHERE email=?', [email]);
    if (existing.length) {
      if (existing[0].role !== 'ADMIN') throw new Error('Cette adresse est déjà associée à un autre rôle.');
      console.log('Ce compte administrateur existe déjà.');
      return;
    }
    const [created] = await connection.execute(
      "INSERT INTO users (role,full_name,email,password_hash) VALUES ('ADMIN',?,?,?)",
      [name, email, await bcrypt.hash(password, 12)]
    );
    await connection.execute(
      'INSERT INTO admin_profiles (user_id,admin_code) VALUES (?,?)',
      [created.insertId, 'AD-' + String(created.insertId).padStart(6, '0')]
    );
  });
  console.log('Compte administrateur prêt pour ' + email + '.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
