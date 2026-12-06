import express from 'express';
import cors from 'cors';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { pool } from './db.js';
import authRoutes from './routes/auth.js';
import publicRoutes from './routes/public.js';
import clientRoutes from './routes/client.js';
import driverRoutes from './routes/driver.js';
import adminRoutes from './routes/admin.js';

const app = express();
const configuredOrigins = (process.env.CORS_ORIGIN || '').split(',').map((origin) => origin.trim()).filter(Boolean);
if (!configuredOrigins.length) {
  throw new Error('CORS_ORIGIN doit contenir l’adresse réseau du frontend.');
}
const allowedOrigins = new Set(configuredOrigins);
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.has(origin)) return callback(null, true);
    return callback(null, false);
  }
}));
app.use(express.json({ limit: '1mb' }));
app.get('/api/health', async (_req, res) => {
  try { await pool.query('SELECT 1'); return res.json({ status: 'ok', database: 'connected', timestamp: new Date().toISOString() }); }
  catch { return res.status(503).json({ status: 'degraded', database: 'unavailable' }); }
});
app.use('/api/auth', authRoutes);
app.use('/api', publicRoutes);
app.use('/api/client', clientRoutes);
app.use('/api/driver', driverRoutes);
app.use('/api/admin', adminRoutes);
const publicDirectory = fileURLToPath(new URL('../public/', import.meta.url));
if (existsSync(publicDirectory)) {
  app.use(express.static(publicDirectory));
  app.use((req, res, next) => {
    if (req.method === 'GET' && !req.path.startsWith('/api/'))
      return res.sendFile(fileURLToPath(new URL('../public/index.html', import.meta.url)));
    return next();
  });
}
app.use((req, res) => res.status(404).json({ error: 'Ressource introuvable.' }));
app.use((error, _req, res, _next) => {
  console.error(error);
  const status = error.status || (error.code === 'ER_DUP_ENTRY' ? 409 : 500);
  return res.status(status).json({ error: status === 500 ? 'Erreur interne du serveur.' : error.message });
});
export default app;
