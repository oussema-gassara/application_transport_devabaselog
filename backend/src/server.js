import 'dotenv/config';
import app from './app.js';
import { pool } from './db.js';

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32 || process.env.JWT_SECRET.includes('remplacer')) {
  console.error('JWT_SECRET doit contenir au moins 32 caractères. Configure le fichier backend/.env.');
  process.exit(1);
}
const PORT = Number(process.env.PORT || 3000);
const HOST = String(process.env.APP_HOST || '').trim();
if (!HOST || HOST === '0.0.0.0' || HOST === 'localhost' || HOST.startsWith('127.')) {
  console.error('APP_HOST doit être une adresse IPv4 du réseau local, par exemple 192.168.1.10.');
  process.exit(1);
}
const server = app.listen(PORT, HOST, () => console.log('API démarrée sur http://' + HOST + ':' + PORT + '.'));
function shutdown() {
  server.close(async () => { await pool.end(); process.exit(0); });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
