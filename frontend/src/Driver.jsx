import { useEffect, useRef, useState } from 'react';
import { api } from './api.js';

const fmt=(v)=>v?new Date(v).toLocaleString('fr-TN',{dateStyle:'medium',timeStyle:'short'}):'—';
const money=(v)=>Number(v||0).toFixed(2)+' TND';

export default function Driver() {
  const [trips,setTrips]=useState([]),[id,setId]=useState(''),[seats,setSeats]=useState([]),[reservations,setReservations]=useState([]);
  const [token,setToken]=useState(''),[scan,setScan]=useState(null),[passenger,setPassenger]=useState(''),[seat,setSeat]=useState('');
  const [message,setMessage]=useState(''),[error,setError]=useState(''),[gpsActive,setGpsActive]=useState(false);
  const gpsWatchRef=useRef(null),gpsLastSentRef=useRef(0);
  const trip=trips.find(t=>String(t.id)===String(id));
  async function refresh(){const r=await api('/driver/trips');setTrips(r.trips);if(!id&&r.trips.length)setId(String(r.trips[0].id));}
  async function refreshTrip(key=id){
    if(!key)return;
    const [s,r]=await Promise.all([api('/trips/'+key+'/seats'),api('/driver/trips/'+key+'/reservations')]);
    setSeats(s.seats.filter(x=>x.available));setReservations(r.reservations);
  }
  useEffect(()=>{refresh().catch(e=>setError(e.message));},[]);
  useEffect(()=>{refreshTrip().catch(e=>setError(e.message));},[id]);
  useEffect(()=>()=>{if(gpsWatchRef.current!==null)navigator.geolocation?.clearWatch(gpsWatchRef.current);},[]);
  useEffect(()=>{if(gpsWatchRef.current!==null){navigator.geolocation?.clearWatch(gpsWatchRef.current);gpsWatchRef.current=null;setGpsActive(false);}},[id]);
  async function action(path,body){
    setError('');setMessage('');
    try{const r=await api(path,{method:'POST',body});setMessage(r.message||'Action enregistrée.');if(path.endsWith('/finish'))stopGps();await refresh();await refreshTrip();return r;}
    catch(e){setError(e.message);return null;}
  }
  async function verify(e){
    e.preventDefault();setError('');setScan(null);
    try{setScan(await api('/driver/boarding/scan',{method:'POST',body:{token:token.trim()}}));}
    catch(e){setError(e.message);}
  }
  async function confirm(){
    const result=await action('/driver/boarding/confirm',{token:token.trim(),cashReceived:scan.paymentRequired});
    if(result){setToken('');setScan(null);await refreshTrip();}
  }
  async function createSale(){
    setError('');setMessage('');
    try{
      const r=await api('/driver/trips/'+id+'/sales',{method:'POST',body:{seatId:Number(seat),passengerName:passenger}});
      setScan({ticket:r.ticket,saleId:r.saleId,passenger:passenger||'Passager',amount:trip.baseFare});setMessage(r.message);
      setSeat('');setPassenger('');await refreshTrip();
    }catch(e){setError(e.message);}
  }
  function stopGps(){
    if(gpsWatchRef.current!==null){navigator.geolocation?.clearWatch(gpsWatchRef.current);gpsWatchRef.current=null;}
    setGpsActive(false);
  }
  function startGps(){
    if(!navigator.geolocation)return setError('Géolocalisation non disponible.');
    if(!window.isSecureContext)return setError('La géolocalisation du navigateur exige HTTPS ou localhost. Utilisez une connexion sécurisée sur le réseau local.');
    if(gpsWatchRef.current!==null)return;
    setError('');setMessage('Suivi GPS activé. Autorisez la géolocalisation si le navigateur le demande.');
    gpsLastSentRef.current=0;
    gpsWatchRef.current=navigator.geolocation.watchPosition(async p=>{
      if(Date.now()-gpsLastSentRef.current<5000)return;
      gpsLastSentRef.current=Date.now();
      try{await api('/driver/trips/'+id+'/gps',{method:'POST',body:{latitude:p.coords.latitude,longitude:p.coords.longitude,accuracyMeters:p.coords.accuracy}});setMessage('Position GPS actualisée à '+new Date().toLocaleTimeString('fr-TN')+'.');}
      catch(e){setError(e.message);}
    },()=>{setError('Position indisponible. Autorisez la géolocalisation et vérifiez que la page est ouverte en HTTPS.');stopGps();},{enableHighAccuracy:true,maximumAge:5000,timeout:15000});
    setGpsActive(true);
  }
  return <div>
    <div className="heading"><div><p className="eyebrow">Espace chauffeur</p><h1>Vos départs</h1><p className="muted">Vérifiez les billets et gérez l’embarquement.</p></div><span className="role-tag">CHAUFFEUR</span></div>
    {error&&<p className="notice error">{error}</p>}{message&&<p className="notice">{message}</p>}
    <section className="panel driver-bar"><label>Départ affecté<select value={id} onChange={e=>{setId(e.target.value);setScan(null);}}><option value="">Choisir</option>{trips.map(t=><option key={t.id} value={t.id}>{t.origin} → {t.destination} · {fmt(t.departureAt)} · {t.status}</option>)}</select></label>
      {trip&&<div className="button-row"><span className="badge">Embarquement : {trip.boardingStatus}</span>
        {trip.status==='PUBLISHED'&&trip.boardingStatus!=='OPEN'&&<button className="button primary" onClick={()=>action('/driver/trips/'+id+'/boarding',{action:'OPEN'})}>Ouvrir l’embarquement</button>}
        {trip.boardingStatus==='OPEN'&&<button className="button outline" onClick={()=>action('/driver/trips/'+id+'/boarding',{action:'CLOSED'})}>Fermer</button>}
        {trip.status==='PUBLISHED'&&trip.boardingStatus==='CLOSED'&&<button className="button outline" onClick={()=>action('/driver/trips/'+id+'/start',{})}>Démarrer</button>}
        {trip.status==='IN_PROGRESS'&&<><button className={gpsActive?'button outline':'button primary'} onClick={gpsActive?stopGps:startGps}>{gpsActive?'Arrêter le suivi GPS':'Activer le suivi GPS'}</button><button className="button primary" onClick={()=>action('/driver/trips/'+id+'/finish',{})}>Terminer le trajet</button></>}
      </div>}
    </section>
    {trip&&<div className="grid">
      <section className="panel"><p className="eyebrow">Contrôle d’accès</p><h2>Vérifier le QR</h2><p className="muted">Scannez le code avec un lecteur ou collez le jeton.</p><form className="inline" onSubmit={verify}><input required placeholder="Jeton QR" value={token} onChange={e=>setToken(e.target.value)}/><button className="button primary">Vérifier</button></form>
        {scan?.ticketId&&<div className="scan-card"><b>{scan.passenger||'Passager'}</b><span>Place {scan.seatNumber} · {money(scan.amount)}</span><span className={'status '+(scan.paymentRequired?'wait':'good')}>{scan.paymentRequired?'Espèces à encaisser':'Paiement confirmé'}</span><button className="button primary full" onClick={confirm}>{scan.paymentRequired?'Confirmer paiement et embarquement':'Confirmer l’embarquement'}</button></div>}
      </section>
      <section className="panel"><p className="eyebrow">Vente directe</p><h2>Passager sans réservation</h2><p className="muted">Aucun plafond de 25 % : attribuez une place encore libre.</p><label>Siège<select value={seat} onChange={e=>setSeat(e.target.value)}><option value="">Choisir une place</option>{seats.map(s=><option key={s.id} value={s.id}>{s.seatNumber}{s.isAccessible?' · accessible':''}</option>)}</select></label><label>Nom du passager <small>facultatif</small><input value={passenger} onChange={e=>setPassenger(e.target.value)}/></label><button className="button primary" disabled={!seat||trip.boardingStatus!=='OPEN'} onClick={createSale}>Encaisser et créer billet · {money(trip.baseFare)}</button>
        {scan?.ticket?.qrDataUrl&&<div className="qr-panel"><img src={scan.ticket.qrDataUrl} alt="QR billet direct"/><span>Billet direct #{scan.saleId||'créé'}</span></div>}
      </section>
      <section className="panel wide"><div className="panel-head"><div><p className="eyebrow">Réservations</p><h2>Liste des passagers</h2></div><span className="badge">{reservations.length} billet(s)</span></div>{!reservations.length?<p className="muted">Aucune réservation sur ce départ.</p>:<div className="table-wrap"><table><thead><tr><th>Siège</th><th>Client</th><th>Montant</th><th>Paiement</th><th>Embarquement</th></tr></thead><tbody>{reservations.map(r=><tr key={r.id}><td>{r.seatNumber}</td><td>{r.client}<small>{r.phone}</small></td><td>{money(r.amount)}</td><td>{r.paymentStatus==='PAID'?'Payé':'À encaisser'}</td><td>{r.attendanceStatus}</td></tr>)}</tbody></table></div>}</section>
    </div>}
  </div>;
}
