const MISS_ALERT_AT=3;
const missUnique=(...values)=>[...new Set(values.filter(Boolean))];
const missText=v=>String(v??'').trim();
const missName=v=>norm(v).normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const missFlight=v=>norm(v).replace(/\s+/g,'').replace(/^aa(?=\d)/,'').replace(/^0+(?=\d)/,'');
const missGate=v=>norm(v).replace(/^gate\s*/,'').replace(/\s+/g,'').toUpperCase();
const missConcourse=v=>missGate(v).match(/^[A-Z]+(?=\d)/)?.[0]||'';
const missAction=v=>{
  const k=missName(v);
  return {'pending follow up':'Pending / Follow Up','retraining requested':'Retraining Requested','verbal coaching':'Verbal Coaching'}[k]||missText(v);
};
function missRosterIndex(roster=employees){
  const index=new Map();
  for(const e of roster){
    const id=missText(e.id);if(!id)continue;
    for(const n of [e.name,empName(e),e.firstName+' '+e.lastName,e.lastName+' '+e.firstName]){
      const k=missName(n);if(!k)continue;if(!index.has(k))index.set(k,new Set());index.get(k).add(id);
    }
  }
  return index;
}
function historicalMisses(){return state.historicalDoorMisses||[]}
function flightMissRecord(f){return {source:'Door Intelligence',id:f.id,agentId:missText(f.agentId),agent:missText(f.agentName),date:f.date,flight:missText(f.flightNumber),gate:missText(f.gate),duration:missText(f.opening),action:missAction(f.action),reason:missText(f.reason),followUp:missText(f.followUp)}}
function archiveDoorMisses(flights){
  const rows=flights.filter(f=>f.lateOpening&&missText(f.agentId)).map(flightMissRecord);
  if(rows.length){state.archivedDoorMisses??={};for(const r of rows)state.archivedDoorMisses[r.id]=r}
}
function missIncident(r){return JSON.stringify([r.date,missFlight(r.flight),missGate(r.gate),r.agentId])}
function missRegister(){
  const live=new Map(Object.entries(state.archivedDoorMisses||{}));
  for(const f of allFlights()){
    live.delete(f.id);
    if(f.lateOpening&&missText(f.agentId))live.set(f.id,flightMissRecord(f));
  }
  const historical=historicalMisses(),overlap=new Map();
  for(const r of historical)if(r.agentId){const k=missIncident(r);if(!overlap.has(k))overlap.set(k,[]);overlap.get(k).push(r)}
  const liveGroups=new Map();
  for(const r of live.values()){const k=missIncident(r);if(!liveGroups.has(k))liveGroups.set(k,[]);liveGroups.get(k).push(r)}
  const consumed=new Set(),records=[];
  for(const [k,rows] of liveGroups){
    const h=overlap.get(k);
    if(h?.length===1&&rows.length===1&&rows[0].gate&&rows[0].flight){
      consumed.add(h[0].id);
      const r=rows[0];records.push({...r,source:'Historical + Door Intelligence',action:r.action||h[0].action,reason:r.reason||h[0].reason,followUp:r.followUp||h[0].followUp,historicalAction:h[0].action,actions:missUnique(r.action,h[0].action,...(h[0].actions||[])),followUps:missUnique(r.followUp,h[0].followUp,...(h[0].followUps||[]))});
    }else records.push(...rows);
  }
  records.push(...historical.filter(r=>!consumed.has(r.id)));
  const byAgent=new Map();for(const r of records)if(r.agentId){if(!byAgent.has(r.agentId))byAgent.set(r.agentId,[]);byAgent.get(r.agentId).push(r)}
  return {records,byAgent};
}
function historyDate(v,date1904){
  if(typeof v==='number'){const d=XLSX.SSF.parse_date_code(v,{date1904});return d?validHistoryDate(d.y,d.m,d.d):''}
  const s=missText(v),iso=s.match(/^(\d{4})-(\d\d?)-(\d\d?)$/),us=s.match(/^(\d\d?)\/(\d\d?)\/(\d{2}|\d{4})$/);
  return iso?validHistoryDate(+iso[1],+iso[2],+iso[3]):us?validHistoryDate(+us[3]+(us[3].length===2?2000:0),+us[1],+us[2]):'';
}
function validHistoryDate(y,m,d){
  const date=new Date(Date.UTC(y,m-1,d));
  return y>=1900&&date.getUTCFullYear()===y&&date.getUTCMonth()===m-1&&date.getUTCDate()===d?date.toISOString().slice(0,10):'';
}
function parseMissHistory(bytes){
  const book=XLSX.read(bytes,{type:'array'}),index=missRosterIndex(),rows=new Map();let invalid=0,found=false;
  for(const name of book.SheetNames){
    const grid=XLSX.utils.sheet_to_json(book.Sheets[name],{header:1,defval:'',blankrows:false});
    const at=grid.findIndex(a=>['date','agent','gate','flt number','corrective action'].every(k=>a.map(missName).includes(k)));
    if(at<0)continue;found=true;
    const headers=grid[at].map(missName);
    for(const cells of grid.slice(at+1)){
      const atKey=k=>cells[headers.indexOf(k)],get=k=>missText(atKey(k));
      const date=historyDate(atKey('date'),Boolean(book.Workbook?.WBProps?.date1904)),agent=get('agent'),flight=get('flt number'),gate=get('gate');
      if(!date||!agent||!flight){invalid++;continue}
      const matches=index.get(missName(agent)),agentId=matches?.size===1?[...matches][0]:'';
      const id=JSON.stringify([date,missFlight(flight),missGate(gate),missName(agent)]);
      const old=rows.get(id),action=missAction(get('corrective action')),followUp=get('details on follow up');
      rows.set(id,{actions:missUnique(action,...(old?.actions||[])),followUps:missUnique(followUp,...(old?.followUps||[])),id,source:'Historical',date,agent,agentId,flight,gate,duration:get('duration'),action:missAction(get('corrective action')),reason:get('reason'),followUp:get('details on follow up')});
    }
  }
  if(!found||!rows.size)throw Error('No historical records found. Use the exported workbook with Date, Agent, Gate, Flt Number, and Corrective Action headers.');
  return {rows:[...rows.values()],invalid};
}
function mergeMissHistory(rows,target=state){
  const existing=new Map((target.historicalDoorMisses||[]).map(r=>[r.id,r]));
  for(const r of rows){const old=existing.get(r.id);existing.set(r.id,{...r,agentId:old?.agentId||r.agentId,actions:missUnique(...(r.actions||[]),...(old?.actions||[]),old?.action),followUps:missUnique(...(r.followUps||[]),...(old?.followUps||[]),old?.followUp)})}
  target.historicalDoorMisses=[...existing.values()];
}
function remapDoorMissAgent(oldId,newId){
  if(!oldId||oldId===newId)return;
  for(const r of [...historicalMisses(),...Object.values(state.archivedDoorMisses||{})])if(r.agentId===oldId)r.agentId=newId;
}
function missRowsMarkup(rows){
  return rows.length?`<div class="table-wrap"><table class="table"><thead><tr><th>Date</th><th>Agent</th><th>Gate</th><th>Flight</th><th>Corrective action / follow-up</th><th>Source</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${esc(r.date)}</td><td>${esc(r.agent||'—')}</td><td>${esc(r.gate||'—')}</td><td>${esc(r.flight||'—')}</td><td>${esc((r.actions||[]).join(' / ')||r.action||'—')}${r.historicalAction&&r.historicalAction!==r.action?`<div class="hint">Historical: ${esc(r.historicalAction)}</div>`:''}${missUnique(...(r.followUps||[]),r.followUp).map(v=>`<div class="hint">${esc(v)}</div>`).join('')}</td><td>${esc(r.source)}</td></tr>`).join('')}</tbody></table></div>`:'<p class="hint">No incident details for this view.</p>';
}
function renderProfileMissHistory(employee){
  const node=$('employeeMissHistory');if(!node)return;
  const rows=missRegister().byAgent.get(missText(employee.id))||[];
  node.innerHTML=`<p><strong>${doorMissCount(employee,rows.length)} recorded misses</strong> · ${rows.length} linked incidents</p>${missRowsMarkup(rows.slice().sort((a,b)=>b.date.localeCompare(a.date)))}`;
}
function warnDoorMissAgent(employee){
  const count=doorMissCount(employee);
  if(count>=MISS_ALERT_AT)alert(`${empName(employee)} has ${count} recorded door misses. Review the Door Miss Tracker for incident details.`);
}
let pendingMissImport=null,missImportRequest=0,missImportBusy=false;
async function previewMissWorkbook(file){
  const request=++missImportRequest;
  pendingMissImport=null;
  const status=$('missImportStatus'),commit=$('missImportCommit');commit.disabled=true;
  if(!file)return;
  status.textContent='Reading workbook…';
  try{
    if(!Cloud.isAuthenticated()||!Cloud.isReady())throw Error('Sign in and wait for the roster to sync.');
    if(!/\.(xlsx|xls)$/i.test(file.name))throw Error('Choose an Excel workbook (.xlsx or .xls).');
    const result=await parseMissHistory(await file.arrayBuffer());
    if(request!==missImportRequest||status!==$('missImportStatus'))return;
    const linked=result.rows.filter(r=>r.agentId).length;
    pendingMissImport=result.rows;
    status.textContent=`${result.rows.length} unique incidents ready: ${linked} roster matches, ${result.rows.length-linked} need review. ${result.invalid} incomplete rows skipped.`;
    commit.disabled=false;
  }catch(e){if(request===missImportRequest)status.textContent=e.message}
}
async function importMissWorkbook(){
  if(!pendingMissImport||missImportBusy)return;
  const rows=pendingMissImport,main=document.querySelector('main');
  missImportBusy=true;main.inert=true;$('missImportCommit').disabled=true;
  try{
    await Cloud.saveImport(payload=>{
      const index=missRosterIndex(payload.employees);
      if(rows.some(row=>{
        const ids=index.get(missName(row.agent));
        return row.agentId!==(ids?.size===1?[...ids][0]:'');
      }))throw Error('The roster changed. Choose the workbook again to refresh employee matches.');
      mergeMissHistory(rows,payload.state);return payload;
    });
    pendingMissImport=null;
    $('missImportStatus').textContent=`${historicalMisses().length} historical incidents saved to the shared tracker. Review unmatched agents below.`;
    toast('Historical door misses confirmed by the server.');
  }catch(error){
    $('missImportStatus').textContent='Import not confirmed: '+error.message;
    $('missImportCommit').disabled=false;
  }finally{main.inert=false;missImportBusy=false}
}
