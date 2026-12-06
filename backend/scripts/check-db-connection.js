import 'dotenv/config';
import mysql from 'mysql2/promise';

let connection;

try {
  connection = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME
  });

  await connection.query('SELECT 1');
  console.log('CONNEXION MYSQL OK');
} catch (error) {
  console.log('CODE:', error.code || 'INCONNU');
  console.log('MESSAGE:', error.message || 'Erreur sans message.');
  process.exitCode = 1;
} finally {
  await connection?.end();
}
