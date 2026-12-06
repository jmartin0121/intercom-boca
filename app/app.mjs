import {setupInstall} from './install.mjs';
import { createClient } from '@supabase/supabase-js';
import { usersApi } from './users-api.mjs';
const url=CONFIG_URL, keyPublic=CONFIG_KEY;
const configured=/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(url)&&/^sb_publishable_[A-Za-z0-9_-]+$/.test(keyPublic);
const supa=configured?createClient(url,keyPublic,{auth:{persistSession:true,storageKey:'intercom-app-session'}}):null;
const api=supa?usersApi(supa):null;
const $=id=>document.getElementById(id), flow=['Diagnóstico confirmado','Corrección ejecutada','Prueba funcional satisfactoria','Cierre verificado'];
const PROJECT='Intercom';
let SOURCE=[];
const stepLabels=type=>type==='Sin respuesta'?['Contacto o visita coordinada','Apartamento inspeccionado','Resultado comprobado en sitio','Cierre verificado']:type==='Sin diagnóstico'?['Revisión coordinada','Diagnóstico registrado','Resultado comprobado en sitio','Cierre verificado']:flow;
const states=['Pendiente','En proceso','Por verificar','Bloqueado','Cerrado'];
const fields={project:100,block:65,unit:80,type:90,issue:1200,owner:100,next:180,blocker:180,validation:500};
const priorities=['Normal','Alta','Crítica'];
const text=(v,n=500)=>String(v??'').trim().slice(0,n), clean=v=>text(v,1200).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ');
const escCSV=v=>'"'+String(v??'').replace(/^[\s\u0000-\u001f]*[=+@-]/,"'$&").replace(/"/g,'""')+'"';
const rowCSV=a=>a.map(escCSV).join(';');
const required=['project','block','unit','type','issue'], dateOK=s=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const validStamp=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\dT/.test(s)&&Number.isFinite(Date.parse(s));
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Santo_Domingo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const dateTime=v=>new Intl.DateTimeFormat('es-DO',{dateStyle:'short',timeStyle:'short',timeZone:'America/Santo_Domingo'}).format(new Date(v));
const fmt=n=>new Intl.NumberFormat('es-DO').format(n), now=()=>new Date().toISOString();
let caseView="all";
let records=[], editId=null, editRevision=null, activeRole=null, shown=18, channel=null, refreshTimer, generation=0, request=0;
const canEdit=()=>activeRole==='admin'||activeRole==='tecnico';
const connection=(v)=>{$('connection').textContent=v};
function sanitize(x){
 if(!x||typeof x!=='object')return null;
 const r=Object.fromEntries(Object.entries(fields).map(([k,n])=>[k,text(x[k],n)]));
 if(!required.every(k=>r[k]))return null;
 r.id=/^[a-zA-Z0-9_-]{8,80}$/.test(x.id??'')?x.id:crypto.randomUUID();
 r.due=dateOK(x.due)?x.due:'';
 r.priority=priorities.includes(x.priority)?x.priority:'Normal';
 r.steps=flow.map((_,i)=>x.steps?.[i]===true);
 if(!r.steps.slice(0,-1).every(Boolean)||!r.validation||r.blocker)r.steps[3]=false;
 r.log=Array.isArray(x.log)?x.log.filter(y=>y&&validStamp(y.at)).slice(-500).map(y=>({at:y.at,what:text(y.what,230),note:text(y.note,600)})):[];
 r.source=x.source==='Word: levantamiento de intercom, Etapa 1'?x.source:'';
 r.updated=validStamp(x.updated_at)?x.updated_at:validStamp(x.updated)?x.updated:now();
 r.version=x.version??1;
 return r;
}
const key=r=>[r.project,r.block,r.unit,r.type,r.issue].map(clean).join('\u001f');
const progress=r=>r.steps.filter(Boolean).length;
const percent=rs=>{if(!rs.length)return null;const n=rs.reduce((a,r)=>a+progress(r),0), total=rs.length*flow.length;return n===total?100:Math.min(99.9,Math.round(1000*n/total)/10)};
const state=r=>r.steps[3]?'Cerrado':r.blocker?'Bloqueado':r.steps.slice(0,-1).every(Boolean)?'Por verificar':progress(r)?'En proceso':'Pendiente';
const overdue=(r,d=today())=>Boolean(r.due&&r.due<d&&state(r)!=='Cerrado');
function el(tag,content,cls){const n=document.createElement(tag);if(cls)n.className=cls;if(content!=null)n.textContent=content;return n}
function feedback(message,isError=false){$('feedback').textContent=message;$('feedback').className=isError?'error':''}
function options(id,values){const n=$(id), prev=n.value;n.replaceChildren(new Option('Todos',''),...[...new Set(values)].sort((a,b)=>a.localeCompare(b,'es',{numeric:true})).map(x=>new Option(x,x)));if(values.includes(prev))n.value=prev}
function meter(p){const m=el('div',null,'meter');m.setAttribute('role','progressbar');m.setAttribute('aria-valuenow',String(p));m.setAttribute('aria-label','Avance porcentual');const b=el('div');b.style.width=p+'%';m.append(b);return m}
function logs(node,values,showPlace){node.replaceChildren();if(!values.length){node.append(el('li','Sin actividad registrada.','empty'));return}
 for(const v of values){const li=el('li');li.append(el('strong',v.what),el('small',dateTime(v.at)+(showPlace?' · '+v.place:'')));if(v.note)li.append(el('p',v.note));node.append(li)}
}
const viewControls=[['viewAll','all','Todos los casos'],['viewResolved','resolved','Resueltos'],['viewCorrect','correct','Correctos de origen'],['viewUnits','units','Apartamentos']];
const statusLabel=x=>x==='Cerrado'?'Resuelto':x;
const isCorrect=([,,findings])=>findings.length===1&&findings[0][0]==='Correcto';
const unitLabel=(row)=>[row[3]?.signage_ok?'Señalización correcta':'Señalización pendiente',row[3]?.location_ok?'Ubicación verificada':'Ubicación pendiente'].join(' · ');
const lookupUnit=(b,u)=>SOURCE.find(x=>x[0]===b&&x[1]===u);
function render(){
 options('projectFilter',[...records.map(r=>r.project),...(SOURCE.length?[PROJECT]:[])]);
 const p=$('projectFilter').value;
 options('blockFilter',[...records.filter(r=>!p||r.project===p).map(r=>r.block),...((!p||p===PROJECT)?SOURCE.map(([block])=>block):[])]);
 const b=$('blockFilter').value,s=$('stateFilter').value,q=clean($('search').value);
 const origins=(!p||p===PROJECT)?SOURCE.filter(([bl,u,fs])=>(!b||bl===b)&&(!q||clean([PROJECT,bl,u,...fs.flat()].join(' ')).includes(q))):[];
 const sourceCounts=[['Apartamentos listados',origins.length],['Correctos en el Word',0],['Solo sin respuesta',0],['Con falla reportada',0],['Sin diagnóstico',0]];
 for(const [bl,u,fs] of origins){const ts=fs.map(x=>x[0]);const j=ts.length===1&&ts[0]==='Correcto'?1:ts.length===1&&ts[0]==='Sin respuesta'?2:ts.length===1&&ts[0]==='Sin diagnóstico'?4:3;sourceCounts[j][1]++}
 $('sourceStats').replaceChildren(...sourceCounts.map(([k,v])=>{const d=el('div');d.append(el('small',k),el('strong',fmt(v)));return d}));
 $('sourceUnits').replaceChildren(...origins.map(([x,y,z])=>el('p',x+' / '+y+' · '+z.map(a=>a[0]).join(' + '))));
 const vis=records.filter(r=>(!p||p===r.project)&&(!b||b===r.block)&&(!s||s===state(r))&&(!q||clean([r.project,r.block,r.unit,r.issue,r.type,r.owner,r.next].join(' ')).includes(q)));
 const correct=origins.filter(isCorrect);
 const complete=origins.filter(([, , , a])=>a?.signage_ok&&a?.location_ok).length;
 $('unitOverview').textContent='Verificación de apartamentos: '+fmt(complete)+' de '+fmt(origins.length)+' con ambos hitos completos.';
 const selectedCase=records.find(r=>r.id===editId);
 if($('caseDialog').open&&selectedCase)syncCaseUnit(selectedCase);
 const tc=new Map();for(const r of vis)if(state(r)!=='Cerrado')tc.set(r.type,(tc.get(r.type)??0)+1);
 $('typesCounts').replaceChildren(...[...tc.entries()].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],'es')).map(([t,n])=>{const v=el('button',t+': '+n);v.onclick=()=>{caseView='all';$('search').value=t;shown=18;render()};return v}));
 if(!tc.size)$('typesCounts').append(el('small','Sin casos abiertos en esta vista.'));
 const cut=today(), closed=vis.filter(r=>state(r)==='Cerrado').length, blocked=vis.filter(r=>state(r)==='Bloqueado').length, late=vis.filter(r=>overdue(r,cut)).length;
 const stats=[['Avance por hitos',vis.length?percent(vis)+'%':'—'],['Casos visibles',fmt(vis.length)],['Casos resueltos',fmt(closed)],['Bloqueados',fmt(blocked)],['Vencidos',fmt(late)]];
 $('stats').replaceChildren(...stats.map(([k,n],i)=>{const d=el('div',null,'stat'+((i===3||i===4)&&n!=='0'?' alert':''));d.append(el('small',k),el('strong',n));return d}));
 $('breakdown').replaceChildren(...states.map(x=>{const button=el('button',statusLabel(x)+': '+fmt(vis.filter(r=>state(r)===x).length));button.onclick=()=>{caseView='all';shown=18;$('stateFilter').value=s===x?'':x;render()};button.setAttribute('aria-pressed',String(s===x));return button}));
 const g=new Map();for(const r of vis){const k=JSON.stringify([r.project,r.block]);if(!g.has(k))g.set(k,[]);g.get(k).push(r)}
 $('blocks').replaceChildren();if(!g.size)$('blocks').append(el('p','Aún no hay bloques en esta vista.','empty'));
 for(const rs of [...g.values()].sort((a,b)=>(a[0].project+a[0].block).localeCompare(b[0].project+b[0].block,'es',{numeric:true}))){const r=rs[0],n=percent(rs), done=rs.filter(x=>state(x)==='Cerrado').length, d=el('div',null,'block'), btn=el('button',r.block+' · '+r.project+' ('+done+'/'+rs.length+' resueltos)');
 btn.onclick=()=>{$('projectFilter').value=r.project;render();$('blockFilter').value=r.block;render()};d.append(btn,meter(n),el('b',n+'%'));$('blocks').append(d)}
 logs($('activity'),vis.flatMap(r=>r.log.map(x=>({...x,place:r.block+' / '+r.unit}))).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at)).slice(0,4),true);
 const counts={all:vis.length,resolved:closed,correct:correct.length,units:origins.length};
 for(const [id,key,label] of viewControls){const button=$(id);button.textContent=label+' ('+fmt(counts[key])+')';button.setAttribute('aria-pressed',String(caseView===key))}
 const listing=$('caseList');listing.replaceChildren();
 if(caseView==='correct'||caseView==='units'){
  const listedUnits=caseView==='correct'?correct:origins;
  $('viewNote').textContent=caseView==='correct'?'Apartamentos sin falla en el levantamiento original. No cuentan como reparaciones resueltas, pero sí requieren verificar señalización y ubicación.':'Fichas del levantamiento, incluidas las que figuraban correctas. Cada apartamento tiene sus propios hitos.';
  $('count').textContent=fmt(listedUnits.length)+' apartamentos';
  $('more').hidden=listedUnits.length<=shown;
  $('more').textContent='Mostrar más apartamentos';
  if(!listedUnits.length)listing.append(el('p','No hay apartamentos que coincidan con los filtros.','empty'));
  for(const row of listedUnits.slice(0,shown)){
   const [b,u]=row, card=el('article',null,'case source-row'), info=el('div'), actions=el('div',null,'unit-actions');
   info.append(el('strong',b+' / '+u),el('small',unitLabel(row)));
   if(isCorrect(row))actions.append(el('span','Correcto de origen','tag'));
   const button=el('button','Ver hitos');button.type='button';button.setAttribute('aria-label','Ver hitos de '+b+' '+u);button.onclick=()=>openUnit(row);
   actions.append(button);card.append(info,actions);listing.append(card);
  }
  return;
 }
 const listed=caseView==='resolved'?vis.filter(r=>state(r)==='Cerrado'):vis;
 $('viewNote').textContent=caseView==='resolved'?'Casos con cierre verificado. Puedes abrirlos para ver la validación y el historial.':'El listado conserva los casos abiertos y los resueltos.';
 $('count').textContent=fmt(listed.length)+' de '+fmt(records.length)+' casos';
 $('more').textContent='Mostrar más casos';
 if(!listed.length)listing.append(el('p',caseView==='resolved'?'No hay casos con cierre verificado que coincidan con los filtros.':records.length?'Ningún caso coincide con los filtros.':'No hay casos cargados en esta cuenta.','empty'));
 const sorted=listed.slice().sort((a,b)=>Number(state(a)==='Cerrado')-Number(state(b)==='Cerrado')||Number(overdue(b,cut))-Number(overdue(a,cut))||priorities.indexOf(b.priority)-priorities.indexOf(a.priority)||Date.parse(b.updated)-Date.parse(a.updated));
 $('more').hidden=sorted.length<=shown;
 for(const r of sorted.slice(0,shown)){
 const d=el('article',null,'case'), a=el('div'), c=el('div'), e=el('div'), st=state(r), n=percent([r]);
 a.append(el('strong',r.block+' / '+r.unit+' · '+r.type),el('small',r.project),el('p',r.issue));
 c.append(el('small',r.owner||'Sin asignar'),el('small',(r.blocker?'Bloqueo: '+r.blocker:r.next?'Siguiente: '+r.next:'Sin próxima acción')+(r.due?' · '+r.due:'')));
 e.append(el('span',statusLabel(st),'tag '+(st==='Bloqueado'||overdue(r,cut)?'warn':st==='Pendiente'?'dim':'')),meter(n),el('small',String(n)+'% · '+progress(r)+'/'+flow.length+' hitos'+(overdue(r,cut)?' · Vencido':'')));
 const btn=el('button','Ver caso');btn.setAttribute('aria-label','Ver caso '+r.block+' '+r.unit+' '+r.type);btn.onclick=()=>openCase(r);d.append(a,c,e,btn);$('caseList').append(d)
 }
}
$('more').onclick=()=>{shown+=18;render()};
for(const [id,key] of viewControls)$(id).onclick=()=>{caseView=key;shown=18;$('stateFilter').value='';render()};
for(const id of ['search','projectFilter','blockFilter','stateFilter'])$(id).addEventListener(id==='search'?'input':'change',()=>{if(id==='projectFilter')$('blockFilter').value='';if(id==='stateFilter')caseView='all';shown=18;render()});
$('reset').onclick=()=>{caseView='all';shown=18;for(const id of ['search','projectFilter','blockFilter','stateFilter'])$(id).value='';render()};
const form=$('caseForm');
const controls=flow.map((k,i)=>{const l=el('label',null,'check'),cb=el('input');cb.type='checkbox';cb.dataset.index=i;l.append(cb,el('span',k));$('checklist').append(l);cb.onchange=caseSummary;return cb});
for(const k of ['validation','blocker','type'])form.elements[k].addEventListener('input',caseSummary);
function caseSummary(){
 stepLabels(form.elements.type.value).forEach((l,i)=>controls[i].nextSibling.textContent=l);
 const closeOK=controls.slice(0,-1).every(n=>n.checked)&&text(form.elements.validation.value)&&!text(form.elements.blocker.value);
 if(!closeOK)controls[3].checked=false;controls[3].disabled=!closeOK;
 controls.slice(0,3).forEach(x=>x.disabled=!canEdit());if(!canEdit())controls[3].disabled=true;
 const n=controls.filter(x=>x.checked).length;
 $('caseProgress').textContent=n+'/'+flow.length+' hitos · '+Math.round(n*100/flow.length)+'%';
}
async function openCase(r){
 editId=r?.id??null;editRevision=r?.version??null;form.reset();$('caseError').textContent='';
 $('caseHeading').textContent=r?'Seguimiento del caso':'Nuevo caso';
 for(const k of Object.keys(fields))form.elements[k].value=r?.[k]??({project:$('projectFilter').value,block:$('blockFilter').value}[k]??'');
 form.elements.project.value=PROJECT;
 for(const k of Object.keys(fields))form.elements[k].readOnly=!canEdit()||k==='project'||Boolean(r&&['block','unit'].includes(k));
 for(const k of ['due','priority','note'])form.elements[k].disabled=!canEdit();
 form.querySelector('button[type=submit]').hidden=!canEdit();
 form.elements.due.value=r?.due??'';form.elements.priority.value=r?.priority??'Normal';
 controls.forEach((x,i)=>{x.checked=Boolean(r?.steps[i])});caseSummary();
 logs($('timeline'),(r?.log??[]).slice(-30).reverse(),false);$('timelineTitle').hidden=!r;$('timeline').hidden=!r;
 syncCaseUnit(r);$('caseDialog').showModal();
 if(r)try{const events=await api.events(r.id);if(editId===r.id&&$('caseDialog').open)logs($('timeline'),events.map(x=>({at:x.at,what:x.what+' · '+x.actor_name,note:x.note})),false)}catch{
 if(editId===r.id&&$('caseDialog').open)$('timeline').append(el('li','No se pudo recuperar el historial completo.'));}
}
function syncCaseUnit(r){
 const row=r&&lookupUnit(r.block,r.unit);
 $('caseUnitStatus').textContent=row?unitLabel(row):'Esta ficha no está vinculada a un apartamento del levantamiento.';
 $('caseUnitButton').disabled=!row;
 $('caseUnitButton').onclick=row?()=>openUnit(row):null;
}
let unitEditing=null;
const unitForm=$('unitForm');
const unitUi=()=>{const e=unitForm.elements;$('unitProgress').textContent=(Number(e.signage_ok.checked)+Number(e.location_ok.checked))+'/2 hitos';e.location_detail.required=e.location_ok.checked&&canEdit();};
for(const k of ['signage_ok','location_ok'])unitForm.elements[k].onchange=unitUi;
$('closeUnit').onclick=()=>$('unitDialog').close();
async function openUnit(row){
 const [b,u,,a]=row,e=unitForm.elements;
 if(!a)return;
 unitEditing=a;
 $('unitHeading').textContent='Hitos del apartamento '+b+' / '+u;
 $('unitError').textContent='';$('unitTimeline').replaceChildren(el('li','Cargando historial…','empty'));
 e.signage_ok.checked=a.signage_ok;e.location_ok.checked=a.location_ok;e.location_detail.value=a.location_detail??'';
 e.signage_ok.disabled=!canEdit();e.location_ok.disabled=!canEdit();e.location_detail.readOnly=!canEdit();
 unitForm.querySelector('button[type=submit]').hidden=!canEdit();unitUi();$('unitDialog').showModal();
 try{const events=await api.unitEvents(b,u);if(unitEditing===a&&$('unitDialog').open)logs($('unitTimeline'),events.map(x=>({at:x.at,what:'Verificación por '+x.actor_name,note:unitLabel([,,,x])+(x.location_detail?' · '+x.location_detail:'')})),false)}
 catch{if(unitEditing===a&&$('unitDialog').open) $('unitTimeline').replaceChildren(el('li','No se pudo recuperar el historial.','empty'))}
}
unitForm.onsubmit=async event=>{
 event.preventDefault();if(!unitEditing||!canEdit())return;
 const a=unitEditing,e=unitForm.elements,btn=unitForm.querySelector('button[type=submit]');btn.disabled=true;$('unitError').textContent='';
 try{
  const payload={signage_ok:e.signage_ok.checked,location_ok:e.location_ok.checked,location_detail:text(e.location_detail.value,300)};
  if(payload.location_ok&&!payload.location_detail)throw Error('Indica la ubicación para marcarla como verificada.');
  if(Object.keys(payload).every(k=>payload[k]===a[k])){$('unitDialog').close();return}
  const saved=await api.saveUnit(a.block,a.unit,a.check_version,payload);
  SOURCE=SOURCE.map(x=>x[0]===saved.block&&x[1]===saved.unit?[saved.block,saved.unit,saved.findings,saved]:x);
  $('unitDialog').close();render();feedback('Hitos del apartamento guardados.');
  refresh().catch(()=>connection('Datos sin confirmar'));
 }catch(err){$('unitError').textContent=err.message}
 finally{btn.disabled=false}
};
$('new').onclick=()=>openCase(null);$('closeCase').onclick=()=>$('caseDialog').close();
form.onsubmit=async e=>{
 e.preventDefault();if(!canEdit())return;$('caseError').textContent='';
 const submit=form.querySelector('button[type=submit]');submit.disabled=true;
 try{
 const raw=Object.fromEntries(new FormData(form)), old=records.find(r=>r.id===editId);
 const r=sanitize({...raw,project:PROJECT,id:old?.id,steps:controls.map(x=>x.checked),source:old?.source});
 if(!r)throw Error('Completa los campos obligatorios con texto.');
 if(records.some(x=>x.id!==r.id&&key(x)===key(r)))throw Error('Ya existe un caso con este proyecto, bloque, unidad, tipo y hallazgo.');
 const delta=stepLabels(r.type).flatMap((l,i)=>Boolean(old?.steps[i])!==r.steps[i]?[l+(r.steps[i]?': completado':': reabierto')]:[]);
 const meta=[...Object.keys(fields),'due','priority'].some(k=>old?.[k]!==r[k]);
 const note=text(raw.note,600);
 if(old&&old.steps[3]&&!r.steps[3]&&!note)throw Error('Anota el motivo para reabrir un caso cerrado.');
 if(old&&!delta.length&&!meta&&!note){$('caseDialog').close();return}
 if(old&&old.version!==editRevision)throw Error('Otra persona actualizó este caso. Ciérralo y vuelve a abrirlo antes de guardar.');
 if(!old&&activeRole!=='admin')throw Error('Solo administración puede crear casos.');
 const payload=Object.fromEntries([...Object.keys(fields),'due','priority','steps'].map(k=>[k,r[k]]));
 payload.change_note=note;payload.due=r.due||null;
 await api.save(r.id,editRevision,payload);
 $('caseDialog').close();feedback('Caso guardado.');
 try{await refresh()}catch{feedback('El caso se guardó, pero el tablero no pudo actualizarse. Reintenta cuando vuelva la conexión.',true)}
 }catch(err){$('caseError').textContent=err.message}finally{submit.disabled=false}
};
const schema=[['Proyecto','project'],['Bloque','block'],['Apartamento','unit'],['Tipo','type'],['Hallazgo','issue'],['Responsable','owner'],['Fecha objetivo','due'],['Prioridad','priority'],['Próxima acción','next'],['Bloqueo','blocker']];
function download(filename,txt,mime){const blob=new Blob([txt],{type:mime}),u=URL.createObjectURL(blob),a=el('a');a.href=u;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),500)}
$('files').onclick=()=>{$('importInfo').textContent='';$('filesDialog').showModal()};
$('closeFiles').onclick=()=>$('filesDialog').close();
$('exportCsv').onclick=()=>{
 const headers=[...schema.map(([x])=>x),'Estado','Avance (%)','Actualizado','Fuente'];
 const rows=records.map(r=>[...schema.map(([,k])=>r[k]),statusLabel(state(r)),percent([r]),r.updated,r.source]);
 download('Casos_Intercom_'+today()+'.csv','\uFEFF'+[headers,...rows].map(rowCSV).join('\r\n'),'text/csv;charset=utf-8');
};
$('backup').onclick=async()=>{
 const button=$('backup');button.disabled=true;
 try{const snapshot=await api.backup();
 download('Respaldo_Intercom_'+today()+'.json',JSON.stringify(snapshot,null,2),'application/json');
 $('importInfo').textContent='Respaldo listo. Guárdalo donde solo tú o los autorizados puedan verlo.';
 }catch{$('importInfo').textContent='No se pudo completar el respaldo.'}
 finally{button.disabled=false}
};
async function refresh(){
 const mine=++request, g=generation;
 const [rawCases,rawUnits,events]=await Promise.all([api.cases(),api.units(),api.events()]);
 if(mine!==request||g!==generation||!activeRole)return;
 const grouped=new Map();
 for(const x of events.slice().reverse()){
  if(!grouped.has(x.case_id))grouped.set(x.case_id,[]);
  grouped.get(x.case_id).push({at:x.at,what:x.what+' · '+x.actor_name,note:x.note});
 }
 SOURCE=rawUnits.map(x=>[x.block,x.unit,x.findings,x]);
 records=rawCases.map(x=>sanitize({...x,log:grouped.get(x.id)??[]})).filter(Boolean);
 render();
}
function setSignedOut(){
 generation++;activeRole=null;caseView='all';shown=18;clearTimeout(refreshTimer);if(channel){supa.removeChannel(channel);channel=null}
 records=[];SOURCE=[];render();$('desk').hidden=true;$('entry').hidden=false;
 for(const d of ['unitDialog','caseDialog','filesDialog'])if($(d).open)$(d).close();
 connection('Sin sesión');
}
async function openSession(session){
 setSignedOut();if(!session)return;
 const mine=generation;
 connection('Verificando acceso');
 try{
 const member=await api.membership(session.user.id);
 if(mine!==generation)return;
 if(!member){$('loginError').textContent='Esta cuenta no tiene acceso autorizado al tablero.';await supa.auth.signOut();return}
 activeRole=member.role;
 $('new').hidden=activeRole!=='admin';$('files').hidden=activeRole!=='admin';
 $('loginError').textContent='';await refresh();
 if(mine!==generation)return;
 $('desk').hidden=false;$('entry').hidden=true;
 const onUpdate=()=>{clearTimeout(refreshTimer);refreshTimer=setTimeout(()=>refresh().catch(()=>connection('Datos sin confirmar')),150)};
 channel=supa.channel('intercom-notifications').on('postgres_changes',{event:'INSERT',schema:'public',table:'intercom_events'},onUpdate)
 .on('postgres_changes',{event:'INSERT',schema:'public',table:'intercom_unit_events'},onUpdate).subscribe(s=>{
  if(mine!==generation)return;
  if(s==='SUBSCRIBED'){connection('En vivo');refresh().catch(()=>connection('Datos sin confirmar'))}
  if(s==='CHANNEL_ERROR'||s==='TIMED_OUT'||s==='CLOSED')connection('Reconectando');
 });
 }catch{if(mine===generation){setSignedOut();$('loginError').textContent='No se pudieron cargar los datos. Verifica la conexión e intenta entrar de nuevo.'}}
}
$('loginForm').onsubmit=async e=>{
 e.preventDefault();if(!supa)return;
 const form=e.currentTarget, bt=form.querySelector('button'), data=new FormData(form);bt.disabled=true;$('loginError').textContent='Verificando acceso…';
 try{const r=await supa.auth.signInWithPassword({email:text(data.get('email')),password:String(data.get('password')??'')});
 if(r.error)throw Error();form.reset()}
 catch{$('loginError').textContent='No se pudo iniciar sesión. Verifica el correo, la contraseña y la conexión.'}
 finally{bt.disabled=false}
};
$('leave').onclick=async()=>{setSignedOut();const r=await supa.auth.signOut({scope:'local'});if(r.error)$('loginError').textContent='No se pudo cerrar la sesión correctamente. Cierra la pestaña.'};
window.addEventListener('offline',()=>{if(activeRole)connection('Sin conexión')});
window.addEventListener('online',()=>{if(activeRole)refresh().catch(()=>connection('Datos sin confirmar'))});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&activeRole)refresh().catch(()=>connection('Datos sin confirmar'))});
if(supa){
 supa.auth.onAuthStateChange((event,session)=>{
  if(event==='INITIAL_SESSION'||event==='SIGNED_IN'&&!activeRole)setTimeout(()=>openSession(session),0);
  if(event==='SIGNED_OUT')setTimeout(setSignedOut,0);
 });
}else{
 $('loginForm').querySelector('button').disabled=true;
 $('loginError').textContent='Falta configurar un proyecto Supabase independiente para este tablero.';
}

setupInstall();
