const API = String(import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
if (!API) throw new Error('VITE_API_BASE_URL doit contenir l’adresse réseau de l’API.');

export function setToken(token) {
  if (token) localStorage.setItem('transport-token', token);
  else localStorage.removeItem('transport-token');
}
export async function api(path, options = {}) {
  const token = localStorage.getItem('transport-token');
  const response = await fetch(API + path, {
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...options.headers
    },
    body: options.body ? JSON.stringify(options.body) : undefined
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || 'La requête a échoué.');
  return payload;
}
