import jwt from 'jsonwebtoken';

export function requireAuth(req, res, next) {
  const authorization = req.headers.authorization || '';
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Authentification requise.' });
  try { req.user = jwt.verify(token, process.env.JWT_SECRET); return next(); }
  catch { return res.status(401).json({ error: 'Session invalide ou expirée.' }); }
}
export function allowRoles(...roles) {
  return (req, res, next) => req.user && roles.includes(req.user.role)
    ? next() : res.status(403).json({ error: 'Accès interdit pour ce rôle.' });
}
