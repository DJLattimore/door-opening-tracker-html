// Daily aggregate snapshots preserve gate totals without retaining flight records.
function gateSnapshot(flights){
  const gates=new Map();
  for(const source of flights||[]){
    const flight=calculate(source),gate=String(flight.gate||'').trim().toUpperCase()||'Unassigned';
    if(!gates.has(gate))gates.set(gate,{total:0,measured:0,misses:0});
    const counts=gates.get(gate);counts.total++;
    if(flight.metricMet!==null)counts.measured++;
    if(flight.lateOpening)counts.misses++;
  }
  return Object.fromEntries(gates);
}
function syncGateHistory(){
  let changed=false;
  if(!state.gateHistory||typeof state.gateHistory!=='object'){state.gateHistory={};changed=true}
  for(const [date,day] of Object.entries(state.days||{})){
    const snapshot=gateSnapshot(day.flights);
    if(JSON.stringify(state.gateHistory[date])!==JSON.stringify(snapshot)){state.gateHistory[date]=snapshot;changed=true}
  }
  return changed;
}
function gatePerformanceRows(){
  const totals=new Map(),today=iso(new Date());
  for(const [date,gates] of Object.entries(state.gateHistory||{})){
    if(date>today)continue;
    for(const [gate,counts] of Object.entries(gates)){
      if(!totals.has(gate))totals.set(gate,{gate,total:0,measured:0,misses:0,missedDays:0});
      const row=totals.get(gate);
      row.total+=counts.total;row.measured+=counts.measured;row.misses+=counts.misses;
      if(counts.misses>0)row.missedDays++;
    }
  }
  return [...totals.values()].sort((a,b)=>b.misses-a.misses||b.missedDays-a.missedDays||a.gate.localeCompare(b.gate,undefined,{numeric:true}));
}
function renderGatePerformance(){
  const rows=gatePerformanceRows(),dates=Object.keys(state.gateHistory||{}).filter(d=>d<=iso(new Date())).sort();
  const repeated=rows.filter(r=>r.misses>=2&&r.gate!=='Unassigned').length;
  $('gatePerformance').innerHTML=`<div class="section-heading"><div><span class="eyebrow">DOOR INTELLIGENCE</span><h2>Gate Performance</h2><p>Misses by arrival gate, ranked by total misses.</p></div></div><div class="grid metrics"><div class="metric"><span>Total misses</span><strong>${rows.reduce((n,r)=>n+r.misses,0)}</strong></div><div class="metric"><span>Gates with 2+ misses</span><strong>${repeated}</strong></div><div class="metric"><span>Measured flights</span><strong>${rows.reduce((n,r)=>n+r.measured,0)}</strong></div><div class="metric"><span>Report days counted</span><strong>${dates.length}</strong></div></div><div class="card"><p class="hint">${dates.length?'Coverage: '+esc(pretty(dates[0]))+' through '+esc(pretty(dates[dates.length-1]))+'. ':''}Totals cover reports available when this feature is first opened and subsequent uploads, not previously deleted reports. Automatic 30-day cleanup keeps these counts. Manually deleting a report also removes its counts. Re-uploading a date replaces that date’s counts instead of adding duplicates. Unknown aircraft/times are excluded from the miss-rate denominator.</p>${rows.length?`<div class="table-wrap"><table class="table"><thead><tr><th>Gate</th><th>Misses to date</th><th>Days with misses</th><th>Total flights</th><th>Measured flights</th><th>Miss rate</th></tr></thead><tbody>${rows.map(r=>`<tr><td><b>${esc(r.gate)}</b></td><td><span class="pill ${r.misses>=2?'no':r.misses?'warn':'good'}">${r.misses}</span></td><td>${r.missedDays}</td><td>${r.total}</td><td>${r.measured}</td><td>${r.measured?(r.misses/r.measured*100).toFixed(1)+'%':'N/A'}</td></tr>`).join('')}</tbody></table></div>`:'<div class="empty">Upload a report to start tracking gate performance.</div>'}</div>`;
}
function doorMissCount(employee,linked=missRegister().byAgent.get(missText(employee.id))?.length||0){
  const manual=Number(employee.doorMissCount);
  return Math.max(linked,Number.isInteger(manual)&&manual>=1&&manual<=10?manual:0);
}
function doorMissSummaryMarkup(){
  const {byAgent}=missRegister(),counts=employees.map(e=>doorMissCount(e,byAgent.get(missText(e.id))?.length||0));
  return `<div class="card"><div class="card-head"><div><h2>Door Miss Tracker</h2><p>Historical and assigned Door Intelligence incidents.</p></div><button class="btn light" onclick="switchArea('employees','doorMisses')">Review employees</button></div><div class="pills"><span class="pill">${counts.filter(n=>n>0).length} employees with recorded misses</span><span class="pill">${counts.filter(n=>n>=2).length} employees with 2+ misses</span></div></div>`;
}
let missFilter={repeat:'all',concourse:'',action:''};
function renderDoorMisses(){
  const {records,byAgent}=missRegister(),{repeat,concourse,action}=missFilter;
  const concourses=[...new Set(records.map(r=>missConcourse(r.gate)).filter(Boolean))].sort();
  const actions=[...new Set(records.flatMap(r=>[r.action,r.historicalAction,...(r.actions||[])]).filter(Boolean))].sort();
  const incidents=records.filter(r=>(!concourse||missConcourse(r.gate)===concourse)&&(!action||r.action===action||r.historicalAction===action||(r.actions||[]).includes(action)));
  const filteredCounts=new Map();
  for(const r of incidents)if(r.agentId)filteredCounts.set(r.agentId,(filteredCounts.get(r.agentId)||0)+1);
  const list=employees.map(e=>({e,count:doorMissCount(e,byAgent.get(missText(e.id))?.length||0),visible:filteredCounts.get(missText(e.id))||0})).filter(x=>x.count>0&&(repeat==='all'||x.count>=Number(repeat))&&(!(concourse||action)||x.visible>0)).sort((a,b)=>b.count-a.count||empName(a.e).localeCompare(empName(b.e)));
  const rosterIds=new Set(employees.map(e=>missText(e.id)));
  const unmatched=historicalMisses().filter(r=>!rosterIds.has(r.agentId));
  const groups=new Map();
  for(const r of unmatched){const key=missName(r.agent);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r)}
  const opt=(list,value)=>list.map(s=>`<option value="${esc(s)}" ${s===value?'selected':''}>${esc(s)}</option>`).join('');
  $('doorMisses').innerHTML=`<div class="section-heading"><div><span class="eyebrow">EMPLOYEE MANAGEMENT</span><h2>Door Miss Tracker</h2></div></div>
  <div class="card"><h3>Import historical records</h3><div class="filters"><label for="missWorkbook">Excel workbook</label><input id="missWorkbook" type="file" accept=".xlsx,.xls"><button class="btn primary" id="missImportCommit" disabled>Save import</button></div><p id="missImportStatus" role="status">${historicalMisses().length} historical incidents saved.</p>
  ${unmatched.length?`<details><summary>${unmatched.length} historical incidents need an employee match</summary><p class="hint">Verify the source name, dates and gates before linking these records to a roster profile.</p><div class="filters"><label for="missUnmatched">Workbook agent</label><select id="missUnmatched"><option value="">Choose a workbook agent</option>${[...groups].sort(([a],[b])=>a.localeCompare(b)).map(([k,rows])=>`<option value="${esc(k)}">${esc(rows[0].agent)} (${rows.length})</option>`).join('')}</select><label for="missEmployee">Roster profile</label><select id="missEmployee"><option value="">Choose an employee</option>${employees.slice().sort((a,b)=>empName(a).localeCompare(empName(b))).map(e=>`<option value="${esc(e.id)}">${esc(empName(e))} (${esc(e.id)})</option>`).join('')}</select><button class="btn light" id="missLinkAgent">Link records</button></div><div id="missUnmatchedPreview"></div></details>`:''}</div>
  <div class="card"><div class="filters"><label for="doorRepeatFilter">Employee counts</label><select id="doorRepeatFilter"><option value="all">All recorded counts</option><option value="2" ${repeat==='2'?'selected':''}>2+ misses</option><option value="3" ${repeat==='3'?'selected':''}>3+ misses</option></select><label for="missConcourseFilter">Concourse</label><select id="missConcourseFilter"><option value="">All concourses</option>${opt(concourses,concourse)}</select><label for="missActionFilter">Corrective action</label><select id="missActionFilter"><option value="">All actions</option>${opt(actions,action)}</select></div>
  <p class="hint">Totals use linked incidents or the legacy manual count, whichever is higher. Unmatched historical incidents are visible but don’t count toward a profile until linked.</p>
  ${list.length?`<div class="table-wrap"><table class="table"><thead><tr><th>Employee</th><th>CSM</th><th>Total misses</th><th>Matching incidents</th><th></th></tr></thead><tbody>${list.map(({e,count,visible})=>`<tr><td>${esc(empName(e))}</td><td>${esc(e.csm||'—')}</td><td>${count}</td><td>${visible}</td><td><button class="btn light" data-miss-employee="${esc(e.id)}">View profile</button></td></tr>`).join('')}</tbody></table></div>`:'<p>No employees match the filters.</p>'}</div>
  <div class="card"><h3>Incident records</h3>${missRowsMarkup(incidents.filter(r=>repeat==='all'||list.some(x=>missText(x.e.id)===r.agentId)).sort((a,b)=>b.date.localeCompare(a.date)))}</div>`;
  $('missWorkbook').onchange=e=>previewMissWorkbook(e.target.files[0]);
  $('missImportCommit').onclick=importMissWorkbook;
  for(const [id,key] of [['doorRepeatFilter','repeat'],['missConcourseFilter','concourse'],['missActionFilter','action']])$(id).onchange=e=>{missFilter[key]=e.target.value;renderDoorMisses()};
  $('doorMisses').onclick=e=>{const button=e.target.closest('[data-miss-employee]');if(button)editEmployee(button.dataset.missEmployee)};
  if(unmatched.length){
    $('missUnmatched').onchange=e=>{$('missUnmatchedPreview').innerHTML=missRowsMarkup(groups.get(e.target.value)||[])};
    $('missLinkAgent').onclick=async ()=>{
      if(!Cloud.isAuthenticated()){toast('Sign in before linking employee history.');return}
      const rows=groups.get($('missUnmatched').value),id=$('missEmployee').value,e=employees.find(e=>missText(e.id)===id);
      if(!rows?.length||!e){toast('Choose a workbook agent and a roster profile.');return}
      if(!confirm(`Link ${rows.length} historical incidents for ${rows[0].agent} to ${empName(e)}?`))return;
      const main=document.querySelector('main');main.inert=true;
      try{
        const expected=new Map(rows.map(r=>[r.id,r.agentId]));
        await Cloud.saveImport(payload=>{
          if(!payload.employees.some(person=>missText(person.id)===id))throw Error('That roster profile is no longer available.');
          const latest=(payload.state.historicalDoorMisses||[]).filter(r=>expected.has(r.id));
          if(latest.length!==expected.size||latest.some(r=>r.agentId!==expected.get(r.id)))throw Error('Those incidents changed. Review the latest records before linking.');
          for(const r of latest)r.agentId=id;
          return payload;
        });
        toast('Employee match saved to the shared tracker.');
      }catch(error){toast('Employee match not confirmed: '+error.message)}
      finally{main.inert=false}
    };
  }
}
function importArrival(row){
  const fields=[['Actual arrival',['Actual Arrival Time','Actual Arrival','Actual Arr. Time','Actual Arr.','ATA','Arr. Actual']],['ETA / Actual',['ETA/Actual','ETA/Actual Time','ETA / Actual','ETA/Actual Arrival']],['Arrival',['Arrival Time','Arr. Time','Arr Time','Arrival']],['Estimated arrival',['Estimated Arrival Time','Estimated Arrival','ETA']],['Scheduled arrival',['Sch Arr. Time','Sch Arr Time','Sch. Arr.','Sch Arr.','Scheduled Arrival Time','Scheduled Arrival','STA']]];
  const headerNorm=value=>norm(value).replace(/[^a-z0-9]/g,'');
  for(const [kind,aliases] of fields){
    for(const alias of aliases){
      const key=Object.keys(row).find(k=>headerNorm(k)===headerNorm(alias));
      if(key&&String(row[key]??'').trim())return{arrivalTime:String(row[key]).trim(),arrivalSource:kind};
    }
  }
  return{arrivalTime:'',arrivalSource:''};
}
function arrivalMarkup(flight){return flight.arrivalTime?`${esc(flight.arrivalTime)}<div class="hint">${esc(flight.arrivalSource||'Arrival')}</div>`:'—'}
