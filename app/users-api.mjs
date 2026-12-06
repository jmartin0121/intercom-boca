const columns='id,project,block,unit,type,issue,owner,next,blocker,validation,priority,due,steps,source,version,updated_at';
const unitColumns='block,unit,findings,signage_ok,location_ok,location_detail,check_version,check_updated_at';
const evColumns='id,case_id,at,actor_name,what,note,version';
function checked(response){
 if(!response.error)return response.data;
 const err=response.error;
 if(err.code==='23505')throw Error('Ya existe un caso con ese hallazgo.');
 if(err.code==='23514'&&/motivo|desmarca/.test(err.message??''))throw Error(err.message);
 if(err.code==='23514'||err.code==='22008')throw Error('Revisa los datos y los requisitos de cierre.');
 if(err.code==='42501')throw Error('Tu usuario no tiene permiso para esta operación.');
 throw Error('No se pudo completar la operación. Verifica la conexión y vuelve a intentarlo.');
}
async function pages(query){
 const rows=[];
 for(let start=0;start<30000;start+=200){
  const batch=checked(await query().range(start,start+199))??[];
  rows.push(...batch);
  if(batch.length<200)return rows;
 }
 throw Error('Hay demasiados registros para esta vista.');
}
export function usersApi(s){
 return {
  membership:async uid=>checked(await s.from('intercom_members').select('role').eq('user_id',uid).maybeSingle()),
  cases:()=>pages(()=>s.from('intercom_cases').select(columns).order('id')),
  units:()=>pages(()=>s.from('intercom_units').select(unitColumns).order('block').order('unit')),
  events:async (id=null)=>checked(await (id?s.from('intercom_events').select(evColumns).eq('case_id',id):s.from('intercom_events').select(evColumns)).order('id',{ascending:false}).limit(id?100:400))??[],
  unitEvents:async(block,unit)=>checked(await s.from('intercom_unit_events').select('at,actor_name,signage_ok,location_ok,location_detail').eq('block',block).eq('unit',unit).order('id',{ascending:false}).limit(30))??[],
  saveUnit:async(block,unit,version,payload)=>{
   const r=checked(await s.from('intercom_units').update(payload).eq('block',block).eq('unit',unit).eq('check_version',version).select(unitColumns).maybeSingle());
   if(!r)throw Error('Otra persona actualizó la ficha o ya no tienes permiso. Vuelve a abrirla.');
   return r;
  },
  backup:async()=>checked(await s.rpc('intercom_backup')),
  save:async (id,version,payload)=>{
   let res;
   if(version===null)res=await s.from('intercom_cases').insert({id,...payload}).select('id,version').single();
   else {
    const {project,block,unit,...editable}=payload;
    res=await s.from('intercom_cases').update(editable).eq('id',id).eq('version',version).select('id,version').maybeSingle();
   }
   const row=checked(res);
   if(!row)throw Error('El caso cambió en otro dispositivo o ya no tienes permiso. Vuelve a abrirlo antes de guardar.');
   return row;
  }
 };
}
