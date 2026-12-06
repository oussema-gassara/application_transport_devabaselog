import { useEffect, useState } from 'react';
import { api, setToken } from './api.js';
import Client from './Client.jsx';
import Driver from './Driver.jsx';
import Admin from './Admin.jsx';
import Logo from './Logo.jsx';

export default function App() {
  const [user, setUser] = useState(null), [checking, setChecking] = useState(true);
  useEffect(() => {
    if (!localStorage.getItem('transport-token')) { setChecking(false); return; }
    api('/auth/me').then((r) => setUser(r.user)).catch(() => setToken(null)).finally(() => setChecking(false));
  }, []);
  if (checking) return <main className="loading">Chargement…</main>;
  if (!user) return <Login onLogin={(r) => setUser(r.user)} />;
  const Space = user.role === 'CLIENT' ? Client : user.role === 'DRIVER' ? Driver : Admin;
  return <div className="shell">
    <header className="topbar"><a className="brand" href="#"><Logo /> <span>wassel</span></a><div className="user"><span>{user.fullName}</span><small>{user.role === 'CLIENT' ? 'Client' : user.role === 'DRIVER' ? 'Chauffeur' : 'Administrateur'}</small><button className="button quiet" onClick={() => { setToken(null); setUser(null); }}>Sortir</button></div></header>
    <main className="workspace"><Space user={user} /></main>
    <footer>wassel <span>·</span> Transport interurbain en Tunisie</footer>
  </div>;
}

function Login({ onLogin }) {
  const [register, setRegister] = useState(false), [form, setForm] = useState({ fullName:'', email:'', password:'', phone:'' });
  const [error, setError] = useState(''), [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault(); setError(''); setBusy(true);
    try {
      if (register) await api('/auth/register', { method:'POST', body:form });
      const result = await api('/auth/login', { method:'POST', body:{ email:form.email, password:form.password } });
      setToken(result.token); onLogin(result);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  return <main className="login-page"><section className="hero"><a className="brand inverse"><Logo inverse /> <span>wassel</span></a><p className="eyebrow">Transport interurbain · Tunisie</p><h1>Votre trajet,<br/><em>en toute simplicité.</em></h1><p>Réservez votre place, retrouvez votre billet QR et voyagez sereinement.</p><div className="hero-line">TUN <i/> toutes vos destinations</div></section>
    <section className="login-card"><p className="eyebrow">{register ? 'Espace passager' : 'Bienvenue'}</p><h2>{register ? 'Créer un compte' : 'Connexion'}</h2><p className="muted">{register ? 'L’inscription crée un compte client.' : 'Connectez-vous à votre espace.'}</p>{error && <p className="notice error">{error}</p>}
      <form className="stack" onSubmit={submit}>
        {register && <><label>Nom complet<input required value={form.fullName} onChange={(e)=>setForm({...form,fullName:e.target.value})}/></label><label>Téléphone <small>facultatif</small><input value={form.phone} onChange={(e)=>setForm({...form,phone:e.target.value})}/></label></>}
        <label>E-mail<input required type="email" value={form.email} onChange={(e)=>setForm({...form,email:e.target.value})}/></label>
        <label>Mot de passe<input required type="password" minLength="8" value={form.password} onChange={(e)=>setForm({...form,password:e.target.value})}/></label>
        <button className="button primary full" disabled={busy}>{busy?'Connexion…':register?'Créer mon compte':'Se connecter'} <span>→</span></button>
      </form><p className="switch">{register?'Déjà inscrit ?':'Vous êtes client ?'} <button onClick={()=>{setRegister(!register);setError('');}}>{register?'Se connecter':'Créer un compte'}</button></p>
      {register && <p className="form-hint">Les comptes chauffeur et administrateur sont créés par l’administrateur.</p>}
    </section></main>;
}
