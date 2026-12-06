import { useEffect, useState } from 'react';
import { api } from './api.js';

const fmt=(v)=>v?new Date(v).toLocaleString('fr-TN',{dateStyle:'medium',timeStyle:'short'}):'—';
const money=(v)=>Number(v||0).toFixed(2)+' TND';
const localDateTime=(v)=>{const d=new Date(v);return Number.isNaN(d.getTime())?'':new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);};

export default function Admin() {
  const [data,setData]=useState({summary:null,pmr:[],cities:[],routes:[],vehicles:[],drivers:[],trips:[]});
  const [error,setError]=useState(''),[message,setMessage]=useState(''),[key,setKey]=useState(0);
  const [editingVehicle,setEditingVehicle]=useState(null),[editingTrip,setEditingTrip]=useState(null);
  async function load(){
    const [summary,p,c,r,v,d,t]=await Promise.all([
      api('/admin/overview'),api('/admin/pmr-requests'),api('/cities'),api('/routes'),
      api('/admin/vehicles'),api('/admin/drivers'),api('/admin/trips')
    ]);
    setData({summary,pmr:p.requests,cities:c.cities,routes:r.routes,vehicles:v.vehicles,drivers:d.drivers,trips:t.trips});
  }
  useEffect(()=>{load().catch(e=>setError(e.message));},[key]);
  async function submit(event,path,convert){
    event.preventDefault();const form=event.currentTarget;const fields=Object.fromEntries(new FormData(form).entries());
    setError('');setMessage('');
    try{const r=await api(path,{method:'POST',body:convert?convert(fields):fields});setMessage(r.message||'Élément enregistré.');form.reset();setKey(x=>x+1);}
    catch(e){setError(e.message);}
  }
  async function saveVehicle(event){
    event.preventDefault();setError('');setMessage('');
    try{const r=await api('/admin/vehicles/'+editingVehicle.id,{method:'PATCH',body:{registrationNumber:editingVehicle.registrationNumber,vehicleType:editingVehicle.vehicleType,capacity:Number(editingVehicle.capacity)}});setMessage(r.message);setEditingVehicle(null);setKey(x=>x+1);}
    catch(e){setError(e.message);}
  }
  async function deactivateVehicle(id){
    if(!window.confirm('Désactiver ce véhicule ? Il ne sera plus proposé pour les nouveaux départs.'))return;
    setError('');setMessage('');
    try{const r=await api('/admin/vehicles/'+id,{method:'DELETE'});setMessage(r.message);setKey(x=>x+1);}
    catch(e){setError(e.message);}
  }
  async function saveTrip(event){
    event.preventDefault();setError('');setMessage('');
    try{const r=await api('/admin/trips/'+editingTrip.id,{method:'PATCH',body:{routeId:Number(editingTrip.routeId),driverId:editingTrip.driverId?Number(editingTrip.driverId):null,departureAt:editingTrip.departureAt,durationMinutes:Number(editingTrip.durationMinutes)}});setMessage(r.message);setEditingTrip(null);setKey(x=>x+1);}
    catch(e){setError(e.message);}
  }
  async function cancelTrip(id){
    if(!window.confirm('Annuler ce départ ? Il sera retiré des recherches et conservé dans l’historique.'))return;
    setError('');setMessage('');
    try{const r=await api('/admin/trips/'+id,{method:'DELETE'});setMessage(r.message);setKey(x=>x+1);}
    catch(e){setError(e.message);}
  }
  async function decide(id,status){
    setError('');setMessage('');
    try{await api('/admin/pmr-requests/'+id,{method:'PATCH',body:{status}});setMessage('Demande PMR traitée.');setKey(x=>x+1);}
    catch(e){setError(e.message);}
  }
  const s=data.summary;
  return <div>
    <div className="heading"><div><p className="eyebrow">Administration</p><h1>Tableau de bord</h1><p className="muted">Configurez l’offre de transport et suivez les demandes clients.</p></div><span className="role-tag">ADMIN</span></div>
    {error&&<p className="notice error">{error}</p>}{message&&<p className="notice">{message}</p>}
    <div className="metrics">{[['Clients',s?.clients],['Chauffeurs',s?.drivers],['Départs publiés',s?.trips],['Réservations',s?.reservations]].map(([label,value])=><div className="metric" key={label}><span>{label}</span><b>{value??'—'}</b></div>)}</div>
    <div className="grid admin-grid">
      <section className="panel"><p className="eyebrow">Équipe</p><h2>Créer un chauffeur</h2><form className="stack compact" onSubmit={e=>submit(e,'/admin/drivers')}><label>Nom complet<input name="fullName" required/></label><label>E-mail<input name="email" type="email" required/></label><label>Téléphone<input name="phone"/></label><label>Mot de passe initial<input name="password" type="password" minLength="8" required/></label><button className="button primary">Créer le compte</button></form></section>
      <section className="panel"><p className="eyebrow">Réseau</p><h2>Créer une ville</h2><form className="inline" onSubmit={e=>submit(e,'/admin/cities')}><input name="name" minLength="2" placeholder="Ex. Tunis" required/><button className="button primary">Ajouter</button></form>
        <h3 className="subheading">Liaison directe</h3><form className="stack compact" onSubmit={e=>submit(e,'/admin/routes',f=>({originCityId:Number(f.originCityId),destinationCityId:Number(f.destinationCityId),baseFare:Number(f.baseFare),durationMinutes:Number(f.durationMinutes)}))}>
          <div className="two"><label>Départ<select name="originCityId" required><option value="">Ville</option>{data.cities.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><label>Destination<select name="destinationCityId" required><option value="">Ville</option>{data.cities.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label></div>
          <div className="two"><label>Tarif (TND)<input name="baseFare" type="number" min="0" step="0.1" required/></label><label>Durée (min)<input name="durationMinutes" type="number" min="1" required/></label></div><button className="button outline">Créer la liaison</button></form>
      </section>
      <section className="panel"><p className="eyebrow">Parc</p><h2>Créer un véhicule</h2><form className="stack compact" onSubmit={e=>submit(e,'/admin/vehicles',f=>({registrationNumber:f.registrationNumber,vehicleType:f.vehicleType,capacity:Number(f.capacity)}))}><label>Immatriculation<input name="registrationNumber" required/></label><div className="two"><label>Type<select name="vehicleType"><option value="BUS">Bus</option><option value="LOUAGE">Louage</option></select></label><label>Places<input name="capacity" type="number" min="1" max="80" required/></label></div><button className="button primary">Créer véhicule et sièges</button></form><p className="form-hint">Le siège 01 est marqué accessible par défaut.</p></section>
      <section className="panel wide"><div className="panel-head"><div><p className="eyebrow">Parc automobile</p><h2>Véhicules enregistrés</h2></div><span className="badge">{data.vehicles.length} actif(s)</span></div>
        {!data.vehicles.length?<p className="muted">Aucun véhicule actif.</p>:<div className="table-wrap"><table><thead><tr><th>Immatriculation</th><th>Type</th><th>Places</th><th>Actions</th></tr></thead><tbody>{data.vehicles.map(v=><tr key={v.id}><td>{v.registrationNumber}</td><td>{v.vehicleType}</td><td>{v.capacity}</td><td><div className="button-row"><button className="button quiet small" onClick={()=>setEditingVehicle({...v})}>Modifier</button><button className="button outline small" onClick={()=>deactivateVehicle(v.id)}>Désactiver</button></div></td></tr>)}</tbody></table></div>}
        {editingVehicle&&<form className="stack compact edit-form" onSubmit={saveVehicle}><h3>Modifier le véhicule #{editingVehicle.id}</h3><div className="two"><label>Immatriculation<input required value={editingVehicle.registrationNumber} onChange={e=>setEditingVehicle({...editingVehicle,registrationNumber:e.target.value})}/></label><label>Type<select value={editingVehicle.vehicleType} onChange={e=>setEditingVehicle({...editingVehicle,vehicleType:e.target.value})}><option value="BUS">Bus</option><option value="LOUAGE">Louage</option></select></label></div><label>Capacité<input type="number" min="1" max="80" required value={editingVehicle.capacity} onChange={e=>setEditingVehicle({...editingVehicle,capacity:e.target.value})}/></label><p className="form-hint">La capacité ne peut être modifiée que si le véhicule n’a encore aucun départ enregistré.</p><div className="button-row"><button className="button primary">Enregistrer</button><button type="button" className="button outline" onClick={()=>setEditingVehicle(null)}>Annuler</button></div></form>}
      </section>
      <section className="panel"><p className="eyebrow">Planification</p><h2>Publier un départ</h2><form className="stack compact" onSubmit={e=>submit(e,'/admin/trips',f=>({routeId:Number(f.routeId),vehicleId:Number(f.vehicleId),driverId:f.driverId?Number(f.driverId):null,departureAt:f.departureAt,durationMinutes:Number(f.durationMinutes)}))}>
        <label>Liaison<select name="routeId" required><option value="">Choisir</option>{data.routes.map(r=><option key={r.id} value={r.id}>{r.origin} → {r.destination} · {money(r.baseFare)}</option>)}</select></label>
        <div className="two"><label>Véhicule<select name="vehicleId" required><option value="">Choisir</option>{data.vehicles.map(v=><option key={v.id} value={v.id}>{v.registrationNumber} · {v.vehicleType} · {v.capacity} places</option>)}</select></label><label>Chauffeur<select name="driverId"><option value="">Non affecté</option>{data.drivers.map(d=><option key={d.id} value={d.id}>{d.fullName}</option>)}</select></label></div>
        <div className="two"><label>Date et heure<input name="departureAt" type="datetime-local" required/></label><label>Durée (min)<input name="durationMinutes" type="number" min="1" defaultValue="120" required/></label></div>
        <button className="button primary" disabled={!data.routes.length||!data.vehicles.length}>Publier le départ</button></form></section>
      <section className="panel wide"><div className="panel-head"><div><p className="eyebrow">Validation PMR</p><h2>Demandes reçues</h2></div><span className="badge">{data.pmr.filter(x=>x.status==='PENDING').length} en attente</span></div>
        {!data.pmr.length?<p className="muted">Aucune demande PMR.</p>:<div className="rows">{data.pmr.map(p=><div className="row" key={p.clientId}><div><b>{p.client}</b><small>{p.email} · {p.status}</small></div>{p.status==='PENDING'&&<div className="button-row"><button className="button primary small" onClick={()=>decide(p.clientId,'APPROVED')}>Valider</button><button className="button outline small" onClick={()=>decide(p.clientId,'REJECTED')}>Refuser</button></div>}</div>)}</div>}
      </section>
      <section className="panel wide"><div className="panel-head"><div><p className="eyebrow">Planning commun</p><h2>Départs récents</h2></div><span className="badge">{data.trips.length} départ(s)</span></div>
        {!data.trips.length?<p className="muted">Créez des villes, une liaison et un véhicule avant le premier départ.</p>:<div className="table-wrap"><table><thead><tr><th>Trajet</th><th>Départ</th><th>Véhicule</th><th>Chauffeur</th><th>Statut</th><th>Actions</th></tr></thead><tbody>{data.trips.map(t=><tr key={t.id}><td>{t.origin} → {t.destination}</td><td>{fmt(t.departureAt)}</td><td>{t.vehicle}</td><td>{t.driver||'Non affecté'}</td><td>{t.status}</td><td><div className="button-row">{['DRAFT','PUBLISHED'].includes(t.status)&&<><button className="button quiet small" onClick={()=>setEditingTrip({id:t.id,routeId:String(t.routeId),driverId:t.driverId?String(t.driverId):'',departureAt:localDateTime(t.departureAt),durationMinutes:t.durationMinutes||120})}>Modifier</button><button className="button outline small" onClick={()=>cancelTrip(t.id)}>Annuler / supprimer</button></>}</div></td></tr>)}</tbody></table></div>}
        {editingTrip&&<form className="stack compact edit-form" onSubmit={saveTrip}><h3>Modifier le départ #{editingTrip.id}</h3><label>Liaison<select required value={editingTrip.routeId} onChange={e=>setEditingTrip({...editingTrip,routeId:e.target.value})}>{data.routes.map(r=><option key={r.id} value={r.id}>{r.origin} → {r.destination}</option>)}</select></label><div className="two"><label>Chauffeur<select value={editingTrip.driverId} onChange={e=>setEditingTrip({...editingTrip,driverId:e.target.value})}><option value="">Non affecté</option>{data.drivers.map(d=><option key={d.id} value={d.id}>{d.fullName}</option>)}</select></label><label>Départ<input type="datetime-local" required value={editingTrip.departureAt} onChange={e=>setEditingTrip({...editingTrip,departureAt:e.target.value})}/></label></div><label>Durée (minutes)<input type="number" min="1" required value={editingTrip.durationMinutes} onChange={e=>setEditingTrip({...editingTrip,durationMinutes:e.target.value})}/></label><p className="form-hint">Un départ avec des sièges déjà réservés ou vendus ne peut pas être modifié ni annulé depuis cette interface.</p><div className="button-row"><button className="button primary">Enregistrer</button><button type="button" className="button outline" onClick={()=>setEditingTrip(null)}>Fermer</button></div></form>}
      </section>
    </div>
  </div>;
}
