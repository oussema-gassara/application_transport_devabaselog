import { useEffect, useState } from 'react';
import { api } from './api.js';

const money = (v) => Number(v || 0).toFixed(2) + ' TND';
const fmt = (v) => v ? new Date(v).toLocaleString('fr-TN', { dateStyle:'medium', timeStyle:'short' }) : '—';
const today = () => new Date().toLocaleDateString('en-CA');
const osmEmbedUrl = (lat, lon) => { const d = 0.012; const bbox = [lon-d, lat-d, lon+d, lat+d].join('%2C'); return `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${lat}%2C${lon}`; };

export default function Client({ user }) {
  const [tab,setTab]=useState('search'), [cities,setCities]=useState([]), [from,setFrom]=useState(''), [to,setTo]=useState('');
  const [date,setDate]=useState(today()), [trips,setTrips]=useState([]), [trip,setTrip]=useState(null), [seats,setSeats]=useState([]);
  const [seat,setSeat]=useState(''), [reservations,setReservations]=useState([]), [pmr,setPmr]=useState(null), [ticket,setTicket]=useState(null);
  const [paymentMode,setPaymentMode]=useState('PAY_ON_SITE');
  const [card,setCard]=useState({holder:'',number:'',expiry:'',cvv:''});
  const [message,setMessage]=useState(''), [error,setError]=useState('');
  const [editingBooking,setEditingBooking]=useState(null), [bookingSeats,setBookingSeats]=useState([]);
  const [trackingId,setTrackingId]=useState(''), [trackingInfo,setTrackingInfo]=useState(null), [trackingError,setTrackingError]=useState('');
  async function refresh() {
    const [h,p]=await Promise.all([api('/client/reservations'),api('/client/pmr-status')]);
    setReservations(h.reservations); setPmr(p.pmr);
  }
  useEffect(()=>{Promise.all([api('/cities'),refresh()]).then(([c])=>setCities(c.cities)).catch(e=>setError(e.message));},[]);
  useEffect(()=>{
    if(!trackingId)return;
    let active=true;
    const load=async()=>{try{const r=await api('/client/reservations/'+trackingId+'/tracking');if(active){setTrackingInfo(r.tracking);setTrackingError('');}}catch(e){if(active)setTrackingError(e.message);}};
    load();const timer=setInterval(load,10000);
    return()=>{active=false;clearInterval(timer);};
  },[trackingId]);
  async function search(e) {
    e.preventDefault(); setError('');setMessage('');setTrip(null);setSeats([]);
    try {
      const q=new URLSearchParams({originId:from,destinationId:to,date});
      const r=await api('/trips?'+q.toString());setTrips(r.trips);
      if(!r.trips.length)setMessage('Aucun départ disponible pour ces critères.');
    } catch(e){setError(e.message);}
  }
  async function choose(t) {
    setTrip(t);setSeat('');setTicket(null);setError('');
    try{setSeats((await api('/trips/'+t.id+'/seats')).seats);}catch(e){setError(e.message);}
  }
  async function book() {
    setError('');setMessage('');
    let paymentOutcome;
    if(paymentMode==='ONLINE'){
      const digits=card.number.replace(/\D/g,'');
      if(card.holder.trim().length<2)return setError('Saisis le nom du titulaire.');
      if(!/^\d{16}$/.test(digits))return setError('Le numéro de démonstration doit contenir 16 chiffres.');
      const expiry=card.expiry.trim().match(/^(0[1-9]|1[0-2])\/(\d{2})$/);
      if(!expiry)return setError('Saisis une expiration au format MM/AA.');
      const expiryMonth=(2000+Number(expiry[2]))*12+Number(expiry[1])-1;
      const currentMonth=new Date().getFullYear()*12+new Date().getMonth();
      if(expiryMonth<currentMonth)return setError('Cette carte de démonstration est expirée.');
      if(!/^\d{3}$/.test(card.cvv))return setError('Le CVV de démonstration doit contenir 3 chiffres.');
      if(digits==='1111111111111111')paymentOutcome='SUCCESS';
      else if(digits==='2222222222222222')paymentOutcome='FAILED';
      else return setError('Carte inconnue. Utilise l’un des deux numéros fictifs indiqués.');
      setCard({holder:'',number:'',expiry:'',cvv:''});
    }
    try {
      const r=await api('/client/reservations',{method:'POST',body:{
        tripId:trip.id,seatId:Number(seat),paymentMode,
        ...(paymentMode==='ONLINE'?{paymentSimulation:true,paymentOutcome}:{})
      }});
      setTicket({...r.ticket,paymentMode:r.paymentMode,paymentStatus:r.paymentStatus});
      setMessage(r.message);setSeats((await api('/trips/'+trip.id+'/seats')).seats);await refresh();
    }catch(e){setError(e.message);}
  }
  async function requestPmr() {
    setError('');setMessage('');
    try{const r=await api('/client/pmr-request',{method:'POST',body:{}});setMessage(r.message);await refresh();}
    catch(e){setError(e.message);}
  }
  async function showQr(id) {
    setError('');
    try { const result = await api('/client/reservations/' + id + '/qr', { method:'POST', body:{} }); setTicket(result.ticket); }
    catch (e) { setError(e.message); }
  }
  async function startEditBooking(r) {
    setError('');setMessage('');
    try { const result=await api('/trips/'+r.tripId+'/seats');setBookingSeats(result.seats.filter(x=>x.available||String(x.id)===String(r.seatId)));setEditingBooking({id:r.id,seatId:String(r.seatId)}); }
    catch(e){setError(e.message);}
  }
  async function saveBookingEdit() {
    if(!editingBooking)return;setError('');setMessage('');
    try { const r=await api('/client/reservations/'+editingBooking.id,{method:'PATCH',body:{seatId:Number(editingBooking.seatId)}});setMessage(r.message);setEditingBooking(null);await refresh(); }
    catch(e){setError(e.message);}
  }
  async function cancelBooking(id) {
    if(!window.confirm('Annuler définitivement cette réservation ? Le siège sera libéré.'))return;
    setError('');setMessage('');
    try { const r=await api('/client/reservations/'+id+'/cancel',{method:'POST',body:{}});setMessage(r.message);if(String(trackingId)===String(id)){setTrackingId('');setTrackingInfo(null);}await refresh(); }
    catch(e){setError(e.message);}
  }
  function showTracking(id) { setTrackingId(String(id));setTrackingInfo(null);setTrackingError(''); }
  return <div>
    <div className="heading"><div><p className="eyebrow">Espace client</p><h1>Bonjour, {user.fullName.split(' ')[0]} <span className="spark">✳</span></h1><p className="muted">Préparez votre prochain trajet.</p></div><span className="role-tag">CLIENT</span></div>
    <nav className="tabs"><button className={tab==='search'?'active':''} onClick={()=>setTab('search')}>⌕ Réserver</button><button className={tab==='bookings'?'active':''} onClick={()=>setTab('bookings')}>▤ Mes billets</button><button className={tab==='account'?'active':''} onClick={()=>setTab('account')}>◉ Profil</button></nav>
    {error&&<p className="notice error">{error}</p>}{message&&<p className="notice">{message}</p>}
    {tab==='search'&&<div className="grid">
      <section className="panel"><p className="eyebrow">Nouveau voyage</p><h2>Rechercher un trajet</h2><form className="stack" onSubmit={search}>
        <label>Ville de départ<select required value={from} onChange={e=>setFrom(e.target.value)}><option value="">Choisir</option>{cities.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <label>Destination<select required value={to} onChange={e=>setTo(e.target.value)}><option value="">Choisir</option>{cities.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <label>Date<input type="date" min={today()} required value={date} onChange={e=>setDate(e.target.value)}/></label>
        <small className="form-hint">Départs aujourd’hui et jusqu’à J+2.</small><button className="button primary">Chercher les départs <span>→</span></button>
      </form></section>
      <section className="panel"><div className="panel-head"><div><p className="eyebrow">Départs disponibles</p><h2>{trips.length?trips.length+' trajet(s)':'Résultats'}</h2></div><span className="badge">Bus & louage</span></div>
        {!trips.length?<div className="empty">Choisissez vos villes et la date pour consulter les places libres.</div>:
          trips.map(t=><article className="trip" key={t.id}><div><strong>{t.origin} <span className="arrow">→</span> {t.destination}</strong><small>{fmt(t.departureAt)} · {t.vehicleType==='BUS'?'Bus':'Louage'} · {t.availableSeats} places</small></div><div className="trip-side"><b>{money(t.baseFare)}</b><button className="button outline small" onClick={()=>choose(t)}>Choisir</button></div></article>)}
      </section>
      {trip&&<section className="panel wide"><div className="panel-head"><div><p className="eyebrow">Places disponibles</p><h2>{trip.origin} <span className="arrow">→</span> {trip.destination}</h2></div><span className="badge">{money(trip.baseFare)}</span></div>
        <p className="muted">{paymentMode==='PAY_ON_SITE'
          ? 'Paiement au chauffeur à l’embarquement. Les réservations préalables avec paiement sur place sont limitées à 25 % de la capacité.'
          : 'Paiement en ligne de démonstration : aucun débit réel et aucune donnée bancaire ne sont demandés.'}</p>
        <div className="seats">{seats.map(s=><button key={s.id} disabled={!s.available} className={'seat '+(!s.available?'taken ':'')+(seat===String(s.id)?'selected':'')} onClick={()=>setSeat(String(s.id))}>{s.isAccessible?'♿ ':''}{s.seatNumber}</button>)}</div>
        <p className="form-hint">♿ place accessible · Réduction PMR de 6 % après validation par l’administration.</p>
        <label>Mode de paiement
          <select value={paymentMode} onChange={e=>{setPaymentMode(e.target.value);setCard({holder:'',number:'',expiry:'',cvv:''});}}>
            <option value="PAY_ON_SITE">Réserver et payer au chauffeur</option>
            <option value="ONLINE">Paiement en ligne (simulation)</option>
          </select>
        </label>
        {paymentMode==='ONLINE'&&<div className="stack compact">
          <p className="form-hint">Simulation uniquement : aucune vraie carte n’est utilisée ni envoyée au serveur.</p>
          <label>Nom du titulaire<input autoComplete="off" value={card.holder} onChange={e=>setCard({...card,holder:e.target.value})}/></label>
          <label>Numéro de carte fictif
            <input autoComplete="off" inputMode="numeric" maxLength={19} placeholder="1111 1111 1111 1111"
              value={card.number} onChange={e=>setCard({...card,number:e.target.value.replace(/\D/g,'').slice(0,16).replace(/(\d{4})(?=\d)/g,'$1 ')})}/>
          </label>
          <div className="two">
            <label>Expiration (MM/AA)<input autoComplete="off" inputMode="numeric" maxLength={5} placeholder="12/30" value={card.expiry} onChange={e=>setCard({...card,expiry:e.target.value})}/></label>
            <label>CVV<input autoComplete="off" type="password" inputMode="numeric" maxLength={3} placeholder="123" value={card.cvv} onChange={e=>setCard({...card,cvv:e.target.value.replace(/\D/g,'').slice(0,3)})}/></label>
          </div>
          <p className="form-hint">Acceptation : 1111 1111 1111 1111 · Refus : 2222 2222 2222 2222 · expiration future et CVV 123.</p>
        </div>}
        <button className="button primary" disabled={!seat} onClick={book}>
          {paymentMode==='ONLINE'?'Simuler le paiement et réserver':'Confirmer ma réservation'}
        </button>
      </section>}
      {ticket&&<section className="panel wide qr-panel"><div><p className="eyebrow">Réservation confirmée</p><h2>Votre billet QR</h2><p className="muted">{ticket.paymentMode==='ONLINE'?'Paiement simulé confirmé; aucun paiement ne sera demandé au chauffeur.':'Présentez ce code au chauffeur et payez en espèces à l’embarquement.'}</p><code>{ticket.token}</code></div><img src={ticket.qrDataUrl} alt="QR du billet"/></section>}
    </div>}
    {tab==='bookings'&&<section className="panel"><p className="eyebrow">Historique</p><h2>Mes réservations</h2>{!reservations.length?<div className="empty">Aucun billet pour le moment.</div>:<div className="table-wrap"><table><thead><tr><th>Trajet</th><th>Départ</th><th>Siège</th><th>Montant</th><th>Paiement</th><th>État</th><th>Actions</th></tr></thead><tbody>{reservations.map(r=>{const manageable=r.status==='CONFIRMED'&&r.tripStatus==='PUBLISHED'&&r.attendanceStatus==='PENDING'&&new Date(r.departureAt)>new Date();return <tr key={r.id}><td>{r.origin} → {r.destination}</td><td>{fmt(r.departureAt)}</td><td>{r.seatNumber}</td><td>{money(r.finalAmount)}</td><td>{r.paymentStatus==='PAID'?'Payé':r.paymentStatus==='REFUNDED'?'Remboursé':r.paymentStatus==='FAILED'?'Annulé':'À encaisser'}</td><td>{r.attendanceStatus==='BOARDED'?'Embarqué':r.status}</td><td><div className="button-row">{r.ticketStatus==='VALID'&&<button className="button outline small" onClick={()=>showQr(r.id)}>Afficher QR</button>}{manageable&&<><button className="button quiet small" onClick={()=>startEditBooking(r)}>Changer siège</button><button className="button outline small" onClick={()=>cancelBooking(r.id)}>Annuler</button></>}{r.status==='CONFIRMED'&&r.tripStatus==='IN_PROGRESS'&&<button className="button primary small" onClick={()=>showTracking(r.id)}>Suivre</button>}</div></td></tr>})}</tbody></table></div>}{editingBooking&&<div className="scan-card"><b>Modifier le siège de la réservation #{editingBooking.id}</b><label>Nouveau siège<select value={editingBooking.seatId} onChange={e=>setEditingBooking({...editingBooking,seatId:e.target.value})}>{bookingSeats.map(x=><option key={x.id} value={x.id}>{x.seatNumber}{x.isAccessible?' · accessible':''}{!x.available?' · siège actuel':''}</option>)}</select></label><div className="button-row"><button className="button primary" onClick={saveBookingEdit}>Enregistrer</button><button className="button outline" onClick={()=>setEditingBooking(null)}>Fermer</button></div></div>}{trackingId&&<div className="tracking-panel"><div className="panel-head"><div><p className="eyebrow">Suivi GPS en direct</p><h3>{trackingInfo?`${trackingInfo.origin} → ${trackingInfo.destination}`:'Chargement du trajet…'}</h3></div><button className="button outline small" onClick={()=>{setTrackingId('');setTrackingInfo(null);}}>Fermer</button></div>{trackingError&&<p className="notice error">{trackingError}</p>}{trackingInfo&&<>{trackingInfo.latitude!=null&&trackingInfo.longitude!=null?<><p className="form-hint">Véhicule {trackingInfo.vehicle} · dernière position : {fmt(trackingInfo.recordedAt)} · actualisation toutes les 10 secondes</p><iframe className="tracking-map" title="Position GPS du véhicule" src={osmEmbedUrl(Number(trackingInfo.latitude),Number(trackingInfo.longitude))} loading="lazy"/><p><a href={`https://www.openstreetmap.org/?mlat=${trackingInfo.latitude}&mlon=${trackingInfo.longitude}#map=15/${trackingInfo.latitude}/${trackingInfo.longitude}`} target="_blank" rel="noreferrer">Ouvrir la position sur OpenStreetMap</a></p></>:<p className="muted">Le trajet a démarré, mais le chauffeur n’a pas encore envoyé de position GPS.</p>}</>}</div>}{ticket&&<div className="qr-panel"><div><b>Billet QR</b><p className="form-hint">{ticket.paymentMode==='ONLINE'?'Paiement simulé confirmé; aucun règlement au chauffeur.':'L’ancien code QR est remplacé lorsque vous en affichez un nouveau.'}</p><code>{ticket.token}</code></div><img src={ticket.qrDataUrl} alt="QR du billet"/></div>}</section>}
    {tab==='account'&&<div className="grid"><section className="panel"><p className="eyebrow">Compte</p><h2>{user.fullName}</h2><p>{user.email}</p><p className="muted">{user.phone||'Aucun téléphone'}</p></section><section className="panel"><p className="eyebrow">Accessibilité</p><h2>Profil PMR</h2><p className="muted">Une réduction de 6 % est appliquée après vérification administrative.</p><span className={'status '+(pmr?.status==='APPROVED'?'good':pmr?.status==='PENDING'?'wait':'')}>{pmr?.status==='APPROVED'?'Validé':pmr?.status==='PENDING'?'En attente':pmr?.status==='REJECTED'?'Refusé':'Aucune demande'}</span><button className="button outline" disabled={pmr?.status==='APPROVED'||pmr?.status==='PENDING'} onClick={requestPmr}>{pmr?.status==='REJECTED'?'Renvoyer la demande':'Demander la vérification PMR'}</button></section></div>}
  </div>;
}
