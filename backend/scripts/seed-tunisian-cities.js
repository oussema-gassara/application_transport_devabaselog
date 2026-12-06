import 'dotenv/config';
import { pool, withTransaction } from '../src/db.js';

const cities = [
  'Ariana', 'Béja', 'Ben Arous', 'Bizerte', 'Gabès', 'Gafsa',
  'Jendouba', 'Kairouan', 'Kasserine', 'Kébili', 'Le Kef', 'Mahdia',
  'Manouba', 'Médenine', 'Monastir', 'Nabeul', 'Sfax', 'Sidi Bouzid',
  'Siliana', 'Sousse', 'Tataouine', 'Tozeur', 'Tunis', 'Zaghouan',
  'Mateur', 'Menzel Bourguiba'
];

try {
  const inserted = await withTransaction(async (connection) => {
    let count = 0;
    for (const name of cities) {
      const [result] = await connection.execute('INSERT IGNORE INTO cities (name) VALUES (?)', [name]);
      count += result.affectedRows;
    }
    return count;
  });
  console.log(inserted + ' nouvelle(s) ville(s) ajoutée(s); ' + cities.length + ' ville(s) au total vérifiées.');
  console.log('Les villes sont disponibles pour créer des liaisons depuis le compte Admin.');
} catch (error) {
  console.error('Impossible d’ajouter les villes : ' + error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}