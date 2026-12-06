import { createHash, randomBytes } from 'node:crypto';
import QRCode from 'qrcode';

export async function createTicket(connection, sourceColumn, sourceId) {
  const token = randomBytes(32).toString('base64url');
  const hash = createHash('sha256').update(token).digest('hex');
  const [result] = await connection.execute(
    'INSERT INTO tickets (' + sourceColumn + ', qr_token_hash) VALUES (?, ?)', [sourceId, hash]
  );
  return { id: result.insertId, token, qrDataUrl: await QRCode.toDataURL(token, { errorCorrectionLevel: 'M', margin: 1, width: 220 }) };
}
export function hashQrToken(token) { return createHash('sha256').update(token).digest('hex'); }
