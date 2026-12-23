const STATE_KEY='ord_door_ops_v3',OLD_KEY='ord_door_ops_v2',EMP_KEY='ord_customer_care_fall_2026_v3',DAY=864e5;
let state={days:{}},employees=[],pendingFile=null,calendarDate=new Date(),selectedDate=iso(new Date()),flightTab='all',activeArea='main',employeeSearchMode='all',probationarySeed=[];
const PROBATIONARY_SEED_MIGRATION='probationary-new-hires-2026-11-v1';
const $=id=>document.getElementById(id),norm=v=>String(v??'').trim().toLowerCase(),uid=()=>crypto.randomUUID?.()||`${Date.now()}-${Math.random()}`;
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#039;');
const CSM_FULL_NAMES={Bernice:'Bernice Ciezobka',Michelle:'Michelle Keefe',Luis:'Luis Salgado',Prince:'Prince Oswal',Kevin:'Kevin Paulson',Kym:'Kym Robinson',Sara:'Sara Veljanovski',Connie:'Connie Saner',Duygu:'Duygu Onur-Ortac',David:'Dave Lewin',Dave:'Dave Lewin',Kole:'Kole Kasper',Josh:'Josh Juhl',Kruti:'Kruti Soni',Daisha:'Daisha Mollinedo',Duane:'Duane Lattimore',Helen:'Helen Smithson',Yadi:'Yadi Lopez',Morgan:'Morgan Hussey',Patryk:'Patryk Sienko',Alyse:'Alyse Clayton',Erika:'Erika Ocampo',Andres:'Andres Fagundez',Chris:'Chris Rockamore'};
function fullCsmName(value){const name=String(value||'').trim();if(!name)return name;return CSM_FULL_NAMES[name]||CSM_FULL_NAMES[name.split(/\s+/)[0]]||name}
function migrateCsmNames(){let changed=false;employees=employees.map(e=>{const csm=currentRosterCsm(e.csm);if(csm===e.csm)return e;changed=true;return{...e,csm}});Object.values(state.days||{}).forEach(day=>(day.flights||[]).forEach(f=>{const csm=fullCsmName(f.csm);if(csm!==f.csm){f.csm=csm;changed=true}}));return migrateEmployeeEnhancements()||changed}
function iso(d){d=new Date(d);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`}
function pretty(s){return new Date(`${s}T12:00:00`).toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric',year:'numeric'})}
function empName(e){return `${e.lastName||''}${e.firstName?`, ${e.firstName}`:''}`.replace(/^, /,'')||e.name||'Unnamed employee'}
function timeSeconds(v){const s=String(v??'').trim();if(!s)return null;if(/^\d+:\d{1,2}$/.test(s)){const[m,x]=s.split(':').map(Number);return m*60+x}const n=Number(s);return Number.isFinite(n)?Math.round(n*60):null}
function bodyType(equip){const c=String(equip||'').toUpperCase().replace(/[^A-Z0-9]/g,'');if(/777|787|789/.test(c))return{type:'WB',target:210,text:'03:30'};if(/319|320|321|738/.test(c))return{type:'NB',target:150,text:'02:30'};return{type:'Unknown',target:null,text:'N/A'}}
function calculate(f){const a=bodyType(f.equip),s=timeSeconds(f.opening);return{...f,aircraftType:a.type,target:a.text,openingSeconds:s,metricMet:a.target===null||s===null?null:s<=a.target,lateOpening:a.target!==null&&s!==null&&s>a.target}}
const docs=()=>({agentId:'',agentName:'',csm:'',shift:'',reason:'',action:'',followUp:'',positioning:''});
function applyTrackerData(data){
  const copy=JSON.parse(JSON.stringify(data));
  state={days:{},...copy.state,reportTrash:copy.trash||{},reportExpiryEnabled:copy.expiryEnabled===true};
  if(Array.isArray(copy.employees))employees=copy.employees;
  const changed=migrateCsmNames();
  syncGateHistory();
  localStorage.setItem(STATE_KEY,JSON.stringify(state));
  localStorage.setItem(EMP_KEY,JSON.stringify(employees));
  renderAll();
  return changed;
}
async function boot(){
  try{employees=JSON.parse(localStorage.getItem(EMP_KEY)||'null')||await fetch('data/employees.json').then(r=>r.json())}catch{employees=[]}
  try{probationarySeed=await fetch('data/probationary_new_hires.json').then(r=>r.json())}catch{probationarySeed=[]}
  try{state={days:{},...JSON.parse(localStorage.getItem(STATE_KEY)||'{}')}}catch{}
  bind();renderAll();
  if(!await Cloud.init({getData:()=>({state,employees}),applyData:applyTrackerData}))return;
  try{
    const remote=await Cloud.load();
    const changed=applyTrackerData(remote);
    const seeded=mergeProbationarySeed();
    if(changed||seeded||!Array.isArray(remote.employees))await Cloud.save({state,employees});
  }catch(error){console.error(error);Cloud.setStatus('Sync unavailable — check report safety setup','error');toast('Shared data could not sync. Your local export is still available.')}
}
function migrate(){try{const old=JSON.parse(localStorage.getItem(OLD_KEY)||'{}');if(!old.days)return;state.days=old.days;Object.values(state.days).forEach(d=>d.flights=(d.flights||[]).map(f=>{const r=(old.records||[]).find(x=>x.flightId===f.id)||{};return calculate({...docs(),...f,...r,flightNumber:f.flightNumber||r.flight||'',opening:f.opening||r.duration||''})}))}catch{}}
function saveState(){syncGateHistory();localStorage.setItem(STATE_KEY,JSON.stringify(state));Cloud.queueSave(()=>({state,employees}))}function saveEmployees(){localStorage.setItem(EMP_KEY,JSON.stringify(employees));Cloud.queueSave(()=>({state,employees}))}
function bind(){$('sectionTabs').onclick=e=>{const b=e.target.closest('.tab');if(!b)return;if(b.dataset.action==='addEmployee')newEmployee();else if(b.dataset.view)switchView(b.dataset.view)};$('areaSelect').onchange=e=>switchArea(e.target.value);document.addEventListener('click',e=>{const c=e.target.closest('[data-close]');if(c)hide(c.dataset.close)});bindReportDrop();NewHires.bind();document.addEventListener("visibilitychange",syncWelcomePlayback);$('uploadForm').onsubmit=importReport;$('recordForm').onsubmit=saveFlight;$('agentSearch').oninput=searchAgents;$('recordEquip').oninput=preview;$('recordDuration').oninput=preview;$('employeeForm').onsubmit=saveEmployee;$('deleteEmployeeBtn').onclick=deleteEmployee;window.onclick=e=>{if(e.target.classList.contains('modal'))hide(e.target.id)}}
function switchArea(area,target){activeArea=area;$('areaSelect').value=area;const config={surprise:{ribbon:'SURPRISE & DELIGHT',tabs:[['sdOverview','Overview'],['sdTravelers','Travelers'],['sdMissed','Missed Connections'],['sdUpload','Upload List']]},main:{ribbon:'OPERATIONS OVERVIEW',tabs:[['welcome','Welcome'],['mainDashboard','Combined Summary']]},flights:{ribbon:'DOOR INTELLIGENCE',tabs:[['dashboard','Overview'],['calendar','Calendar'],['flightWorkspace','Flights'],['gatePerformance','Gate Performance']]},employees:{ribbon:'EMPLOYEE MANAGEMENT',tabs:[['employeeSummary','Summary'],['employees','Employees'],['groups','CSM Groups'],['newHires','New Hires'],['doorMisses','Door Misses']]}}[area]||null;if(!config)return;$('sectionRibbon').textContent=config.ribbon;$('sectionTabs').innerHTML=config.tabs.map(([view,label])=>`<button class="tab" data-view="${view}">${label}</button>`).join('')+(area==='employees'?'<button class="tab add-tab" data-action="addEmployee">+ Add Employee</button>':'');switchView(target||config.tabs[0][0])}
function switchView(v){document.querySelectorAll('.view').forEach(x=>x.classList.toggle('active',x.id===v));document.querySelectorAll('.tab').forEach(x=>x.classList.toggle('active',x.dataset.view===v));if(v.startsWith('sd'))SD.render();if(v==='gatePerformance')renderGatePerformance();if(v==='doorMisses')renderDoorMisses();if(v==='welcome')renderWelcome();if(v==='mainDashboard')renderCombinedSummary();if(v==='dashboard')renderDashboard();if(v==='calendar')renderCalendar();if(v==='flightWorkspace')renderFlights();if(v==='employeeSummary')renderEmployeeSummary();if(v==='employees')renderEmployees();if(v==='groups')renderGroups();if(v==='newHires')NewHires.render();syncWelcomePlayback()}
function chooseReport(files){
  if(!files?.length)return;
  if(files.length!==1){toast('Choose one report at a time.');return}
  const file=files[0];
  if(!/\.(csv|xlsx|xls)$/i.test(file.name)){toast('Choose a CSV or Excel report.');return}
  if($('uploadModal').classList.contains('show'))return;
  pendingFile=file;
  $('reportDate').value=iso(new Date());
  resetReportPreview();
  $('reportDate').onchange=resetReportPreview;
  show('uploadModal');
}
function bindReportDrop(){
  $('reportFile').onchange=e=>{chooseReport(e.target.files);e.target.value=''};
  $('dashboard').addEventListener('click',e=>{if(e.target.closest('#reportDropZone'))$('reportFile').click()});
  document.addEventListener('dragover',e=>{
    if(!Array.from(e.dataTransfer?.types||[]).includes('Files'))return;
    e.preventDefault();
    const zone=e.target.closest?.('#reportDropZone');
    $('reportDropZone')?.classList.toggle('drag-over',Boolean(zone));
    e.dataTransfer.dropEffect=zone?'copy':'none';
  });
  document.addEventListener('dragleave',e=>{
    const zone=e.target.closest?.('#reportDropZone');
    if(zone&&!zone.contains(e.relatedTarget))zone.classList.remove('drag-over');
  });
  document.addEventListener('drop',e=>{
    if(!e.dataTransfer?.files?.length)return;
    e.preventDefault();
    $('reportDropZone')?.classList.remove('drag-over');
    if(e.target.closest?.('#reportDropZone'))chooseReport(e.dataTransfer.files);
  });
}
function show(id){$(id).classList.add('show')}function hide(id){$(id).classList.remove('show');if(id==='uploadModal'){$('reportFile').value='';pendingFile=null;resetReportPreview()}}function toast(s){const t=$('toast');t.textContent=s;t.classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>t.classList.remove('show'),2500)}
function readSheet(file){return new Promise((ok,bad)=>{if(file.name.toLowerCase().endsWith('.csv'))Papa.parse(file,{header:true,skipEmptyLines:'greedy',transformHeader:h=>h.trim(),complete:r=>ok(r.data),error:bad});else{const fr=new FileReader();fr.onload=()=>{try{const wb=XLSX.read(fr.result,{type:'array',cellDates:true}),ws=wb.Sheets[wb.SheetNames[0]];ok(XLSX.utils.sheet_to_json(ws,{defval:'',raw:false}))}catch(e){bad(e)}};fr.onerror=()=>bad(fr.error);fr.readAsArrayBuffer(file)}})}
function pick(r,...names){for(const n of names){const k=Object.keys(r).find(x=>norm(x)===norm(n));if(k&&String(r[k]??'').trim())return String(r[k]).trim()}return''}
function normalizeFlight(r,i,date){const flight=pick(r,'Arr. Flt.','Arr Flt.','Arrival Flight','Dep. Flt.','Dep Flt.','Flight Number'),opening=pick(r,'Door Opening (Mins.)','Door Opening','Door Open (Mins.)');if(!flight||!opening)return null;return calculate({...importArrival(r),id:`${date}-${i}-${uid()}`,date,flightNumber:flight,gate:pick(r,'ETA/Actual Gate','Sch Arr. Gate','Sch Arr Gate','ETD/Actual Gate','Sch Dep. Gate','Sch Dep Gate'),equip:pick(r,'Equip.','Equip','Equipment'),opening,status:pick(r,'Arr. Status','Arr Status','Dep. Status','Arr/Dep Status'),...docs()})}
function mergeReportFlights(previous,incoming){
  const key=f=>norm(f.flightNumber).replace(/\s+/g,'').replace(/^aa(?=\d)/,'').replace(/^0+(?=\d)/,'');
  const group=flights=>{const map=new Map();for(const f of flights){const k=key(f);if(!map.has(k))map.set(k,[]);map.get(k).push(f)}return map};
  const old=group(previous),fresh=group(incoming),updates=new Map(),added=[],used=new Set();
  for(const f of incoming){
    const k=key(f),candidates=(old.get(k)||[]).filter(x=>!used.has(x));
    const exact=candidates.filter(x=>norm(x.gate)===norm(f.gate)&&norm(x.arrivalTime)===norm(f.arrivalTime));
    const match=exact.length===1?exact[0]:candidates.length===1&&fresh.get(k).length===1&&old.get(k).length===1?candidates[0]:null;
    if(!match){added.push(f);continue}
    used.add(match);
    const merged={...match};
    for(const field of ['flightNumber','gate','equip','opening','status','arrivalTime','arrivalSource']){
      if(f[field]&&(field!=='arrivalSource'||f.arrivalTime)&&(!['arrivalTime','arrivalSource'].includes(field)||match.arrivalSource!=='Manual entry'))merged[field]=f[field];
    }
    updates.set(match,calculate(merged));
  }
  return {flights:[...previous.map(f=>updates.get(f)||f),...added],added:added.length,updated:updates.size};
}
function hasSavedAgent(f){return Boolean(norm(f.agentId)||norm(f.agentName))}
let reportPreview=null,importBusy=false;
function resetReportPreview(){
  reportPreview=null;
  $('reportImportPreview').textContent='';
  $('reportImportSubmit').textContent='Preview import';
}
function reportDates(rows){
  const keys=['date','reportdate','flightdate','arrivaldate','arrdate','scharrdate','scheduledarrivaldate','opdate','operatingdate'];
  return [...new Set(rows.flatMap(row=>Object.entries(row).flatMap(([key,value])=>{
    if(!keys.includes(norm(key).replace(/[^a-z]/g,'')))return [];
    const date=historyDate(value,false);
    return date?[date]:[];
  })))].sort();
}
async function importReport(e){
  e.preventDefault();
  if(importBusy)return;
  if(!Cloud.isReady()){toast('Wait for the shared tracker to finish syncing.');return}
  const date=$('reportDate').value,file=pendingFile,status=$('reportImportPreview'),button=$('reportImportSubmit');
  if(!file||!date)return;
  importBusy=button.disabled=true;
  try{
    if(state.reportTrash?.[date])throw Error('This date is in Trash. Restore it before importing.');
    const day=state.days[date],before=JSON.stringify(day||null);
    if(!reportPreview||reportPreview.date!==date||reportPreview.file!==file||reportPreview.before!==before){
      const rows=await readSheet(file);
      if(pendingFile!==file||$('reportDate').value!==date)return;
      const flights=rows.map((r,i)=>normalizeFlight(r,i,date)).filter(Boolean);
      if(!flights.length)throw Error('No rows with a flight number and door-opening time were found.');
      const merged=mergeReportFlights(day?.flights||[],flights),dates=reportDates(rows);
      const mismatch=dates.length&&dates.some(d=>d!==date);
      const warning=mismatch?' Warning: the file contains report dates '+dates.join(', ')+', not just '+date+'. Change the selected date or confirm only if intentional.':'';
      reportPreview={date,file,before,merged};
      status.textContent=`${merged.added} added, ${merged.updated} updated, ${(day?.flights.length||0)-merged.updated} existing flights left unchanged. ${merged.flights.length} total.${warning||(!dates.length?' No recognizable report date in this file.':'')}`;
      button.textContent='Confirm import';
      return;
    }
    const {merged}=reportPreview;
    const report={...day,date,fileName:file.name,uploadedAt:new Date().toISOString(),keep:day?.keep===true,flights:merged.flights};
    await Cloud.reportAction(date,'upsert',{report,gates:gateSnapshot(report.flights),expectedDay:before});
    selectedDate=date;calendarDate=new Date(date+'T12:00:00');hide('uploadModal');renderAll();
    toast('Import saved to server.');
  }catch(error){resetReportPreview();status.textContent='Import not confirmed: '+error.message}
  finally{importBusy=button.disabled=false}
}
const allFlights=()=>Object.values(state.days).flatMap(d=>d.flights||[]);
function renderAll(){SD.render();renderGatePerformance();renderDoorMisses();renderWelcome();NewHires.render();renderCombinedSummary();renderDashboard();renderCalendar();renderFlights();renderEmployeeSummary();renderEmployees();renderGroups();if($('csmDirectory'))$('csmDirectory').innerHTML=teamCounts().map(x=>`<option value="${esc(x.csm)}"></option>`).join('')}
function teamCounts(){const counts=new Map();for(const e of employees){const key=currentRosterCsm(e.csm);if(key)counts.set(key,(counts.get(key)||0)+1)}return [...new Set(['OPEN',...Object.values(CSM_FULL_NAMES),...counts.keys()])].filter(csm=>!retiredCsm(csm)).map(csm=>({csm,count:counts.get(csm)||0})).sort((a,b)=>b.count-a.count||a.csm.localeCompare(b.csm))}
let welcomeInView=false;
function syncWelcomePlayback(){
  const video=$('ordTakeoff'),visible=Cloud.isAuthenticated()&&$('welcome').classList.contains('active')&&!document.hidden;
  if(!video)return;
  if(!visible)video.pause();
  else if(!welcomeInView&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches){video.muted=true;video.play().catch(()=>{})}
  welcomeInView=visible;
}
function renderWelcome(){
  if(!$('ordTakeoff')){
    $('welcome').innerHTML=`<section class="welcome-panel"><div class="welcome-copy"><span class="eyebrow">ORD CSM CUSTOMER CARE</span><h2>Welcome to the team</h2><p>We’re glad you’re here.</p></div><video id="ordTakeoff" class="welcome-video welcome-takeoff" src="assets/ord-takeoff-loop.mp4" aria-label="Looping Overture takeoff video" controls loop muted playsinline preload="none"></video></section>`;
  }
  syncWelcomePlayback();
}
function mergeProbationarySeed(){
  if(!probationarySeed.length||!Array.isArray(state.migrations))state.migrations=Array.isArray(state.migrations)?state.migrations:[];
  if(!probationarySeed.length||state.migrations.includes(PROBATIONARY_SEED_MIGRATION))return false;
  const ids=new Set(employees.map(e=>String(e.id)));
  const additions=probationarySeed.filter(e=>!ids.has(String(e.id)));
  employees.push(...additions);
  state.migrations=[...state.migrations,PROBATIONARY_SEED_MIGRATION];
  return true;
}
function renderCombinedSummary(){const flights=allFlights(),measured=flights.filter(f=>f.metricMet!==null),late=flights.filter(f=>f.lateOpening),dates=Object.keys(state.days).sort().reverse(),teams=teamCounts(),qualified=employees.filter(e=>norm(e.cscQualified)==='yes').length;$('mainDashboard').innerHTML=`<div class="section-heading"><div><span class="eyebrow">MAIN DASHBOARD</span><h2>Operations at a glance</h2><p>A combined summary of flight performance and employee coverage.</p></div><div class="section-actions"><button class="btn light" onclick="switchArea('employees')">Manage employees</button><button class="btn primary" onclick="switchArea('flights')">Open Door Intelligence</button></div></div><div class="grid metrics"><div class="metric"><span>Employee profiles</span><strong>${employees.length}</strong><div class="hint">Across ${teams.length} CSM groups</div></div><div class="metric"><span>CSC qualified</span><strong>${qualified}</strong><div class="hint">Current employee roster</div></div><div class="metric"><span>Flights retained</span><strong>${flights.length}</strong><div class="hint">From ${dates.length} report days</div></div><div class="metric"><span>Late door openings</span><strong>${late.length}</strong><div class="hint">${measured.length?Math.round(late.length/measured.length*100):0}% of measured flights</div></div></div><div class="grid summary-grid"><div class="card"><h2 class="section-title">Recent flight activity</h2><p class="section-subtitle">The latest uploaded report days.</p><div class="quick-list">${dates.length?dates.slice(0,5).map(d=>`<div class="quick-row"><div><b>${pretty(d)}</b><span>${esc(state.days[d].fileName)}</span></div><div><strong>${state.days[d].flights.length}</strong><span> flights · ${state.days[d].flights.filter(f=>f.lateOpening).length} late</span></div></div>`).join(''):'<div class="empty">No flight reports uploaded yet.</div>'}</div></div><div class="card"><h2 class="section-title">Employee coverage</h2><p class="section-subtitle">Largest current CSM groups.</p><div class="quick-list">${teams.slice(0,6).map(t=>`<div class="quick-row"><div><b>${esc(t.csm)}</b><span>CSM group</span></div><strong>${t.count}</strong></div>`).join('')||'<div class="empty">No employee profiles available.</div>'}</div></div></div>`;$('mainDashboard').innerHTML+=SD.summary()}
function renderDashboard(){const f=allFlights(),m=f.filter(x=>x.metricMet!==null),met=m.filter(x=>x.metricMet).length,late=f.filter(x=>x.lateOpening).length,dates=Object.keys(state.days).sort().reverse();$('dashboard').innerHTML=`<div class="section-heading"><div><span class="eyebrow">DOOR INTELLIGENCE</span><h2>Flight overview</h2><p>30-day door-opening performance, with optional permanent report days.</p></div><div class="section-actions"><button class="btn light" onclick="exportData()">Export data</button><label class="btn primary file-btn" for="reportFile">Upload report</label></div></div><button type="button" id="reportDropZone" class="report-drop"><strong>Drop a report here or browse files</strong><span>CSV, XLSX, or XLS · one report at a time</span></button><div class="grid metrics"><div class="metric"><span>Retained flight days</span><strong>${dates.length}</strong></div><div class="metric"><span>Flights</span><strong>${f.length}</strong></div><div class="metric"><span>Opening compliance</span><strong>${m.length?Math.round(met/m.length*100):0}%</strong></div><div class="metric"><span>Late door openings</span><strong>${late}</strong></div></div><div class="card"><div class="card-head"><div><h2>Uploaded reports</h2><p>${state.reportExpiryEnabled?'Unkept reports move to Trash after 30 days.':'Automatic expiry is paused.'}</p></div></div>${dates.length?`<div class="table-wrap"><table class="table"><thead><tr><th>Date</th><th>File</th><th>Flights</th><th>Late</th><th>Retention</th><th></th></tr></thead><tbody>${dates.map(d=>`<tr><td><b>${pretty(d)}</b></td><td>${esc(state.days[d].fileName)}</td><td>${state.days[d].flights.length}</td><td><span class="pill ${state.days[d].flights.some(x=>x.lateOpening)?'no':'yes'}">${state.days[d].flights.filter(x=>x.lateOpening).length}</span></td><td><span class="pill ${state.days[d].keep?'good':'info'}">${state.days[d].keep?'Kept':'30 days'}</span></td><td><div class="row-actions"><button class="btn light" onclick="openFlights('${d}')">View</button><button class="btn light" onclick="toggleKeepDay('${d}')">${state.days[d].keep?'Stop keeping':'Keep'}</button><button class="btn danger" onclick="deleteReportDay('${d}')">Move to Trash</button></div></td></tr>`).join('')}</tbody></table></div>`:'<div class="empty">Upload a CSV or Excel report to begin.</div>'}</div>${reportTrashMarkup()}`}
function renderCalendar(){const y=calendarDate.getFullYear(),m=calendarDate.getMonth(),start=new Date(y,m,1-new Date(y,m,1).getDay()),today=iso(new Date()),cells=[];for(let i=0;i<42;i++){const d=new Date(start);d.setDate(start.getDate()+i);const key=iso(d),day=state.days[key],late=day?.flights.filter(x=>x.lateOpening).length||0;cells.push(`<div class="day ${d.getMonth()!==m?'muted':''} ${key===today?'today':''} ${key===selectedDate?'selected':''}" onclick="selectDay('${key}')"><span class="day-num">${d.getDate()}</span>${day?`<div class="day-event">${day.flights.length} flights</div>`:''}${late?`<div class="day-event late">${late} late</div>`:''}${day?.keep?'<div class="day-event keep">Kept</div>':''}</div>`)}const day=state.days[selectedDate];$('calendar').innerHTML=`<div class="calendar-layout"><div class="card calendar-card"><div class="calendar-head"><div class="calendar-title">${calendarDate.toLocaleDateString(undefined,{month:'long'})} · ${y}</div><div class="calendar-controls"><button onclick="moveMonth(-1)">‹</button><button onclick="goToday()">Today</button><button onclick="moveMonth(1)">›</button></div></div><div class="weekdays">${['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(x=>`<div>${x}</div>`).join('')}</div><div class="calendar-grid">${cells.join('')}</div></div><aside class="card day-panel"><h3>${pretty(selectedDate)}</h3><div class="date-label">Selected day</div>${day?`<div class="summary-item"><b>${day.flights.length} flights</b><span>${esc(day.fileName)}</span></div><div class="summary-item"><b>${day.flights.filter(x=>x.lateOpening).length} late door openings</b><span>NB over 02:30; 777/787 WB over 03:30</span></div><div class="summary-item"><b>${day.keep?'Keep saved to server':'Automatic cleanup'}</b><span>${day.keep?'This report is exempt from the 30-day limit.':'Unkept reports move to Trash after 30 days when expiry is enabled.'}</span></div><div class="day-actions"><button class="btn secondary" onclick="openFlights('${selectedDate}')">View flights</button><button class="btn light" onclick="toggleKeepDay('${selectedDate}')">${day.keep?'Stop keeping':'Keep report'}</button><button class="btn danger" onclick="deleteReportDay('${selectedDate}')">Move to Trash</button></div>`:'<div class="empty">No uploaded report for this date.</div>'}</aside></div>`}
function selectDay(d){selectedDate=d;renderCalendar()}function moveMonth(n){calendarDate=new Date(calendarDate.getFullYear(),calendarDate.getMonth()+n,1);renderCalendar()}function goToday(){calendarDate=new Date();selectedDate=iso(new Date());renderCalendar()}function openFlights(d){selectedDate=d;flightTab='all';switchView('flightWorkspace')}
async function toggleKeepDay(date){
  const day=state.days[date];if(!day)return;
  try{const data=await Cloud.reportAction(date,day.keep?'keep_off':'keep_on');toast(data.state.days[date]?.keep?'Keep saved to server.':'Keep removed on server.')}
  catch(error){toast('Keep not confirmed: '+error.message)}
}
async function deleteReportDay(date){
  if(!state.days[date]||!confirm(`Move the ${pretty(date)} report to Trash? It can be restored for 30 days.`))return;
  try{await Cloud.reportAction(date,'trash');toast('Report moved to Trash.')}
  catch(error){toast('Trash move not confirmed: '+error.message)}
}
async function restoreReportDay(date){
  try{await Cloud.reportAction(date,'restore');toast('Report restored and marked Keep.')}
  catch(error){toast('Restore not confirmed: '+error.message)}
}
function reportTrashMarkup(){
  const rows=Object.entries(state.reportTrash||{}).sort(([a],[b])=>b.localeCompare(a));
  return `<div class="card"><h2>Report Trash</h2><p>Restore a report within 30 days of removal.</p>
    ${rows.length?rows.map(([d,r])=>`<div class="summary-item"><b>${esc(d)} · ${esc(r.fileName||'Report')}</b><span>${r.count} flights · ${r.reason==='expired'?'Expired':'Moved manually'}</span><button class="btn light" type="button" onclick="restoreReportDay('${d}')">Restore report</button></div>`).join(''):'<p class="hint">No reports in Trash.</p>'}</div>`;
}
let flightConcourse='';
function renderFlights(){const day=state.days[selectedDate];if(!day){$('flightWorkspace').innerHTML='<div class="empty">Choose a date with an uploaded report from the Calendar.</div>';return}const all=day.flights,late=all.filter(x=>x.lateOpening),concourses=[...new Set(all.map(f=>missConcourse(f.gate)).filter(Boolean))].sort(),visible=flightTab==='late'?late:all,list=concourses.includes(flightConcourse)?visible.filter(f=>missConcourse(f.gate)===flightConcourse):visible;$('flightWorkspace').innerHTML=`<div class="workspace-head"><div><span class="eyebrow">${pretty(selectedDate)}</span><h2>Flight workspace</h2><p>${esc(day.fileName)} · ${all.length} flights</p></div><button class="btn primary" onclick="newFlight('${selectedDate}')">Add flight</button></div><div class="subtabs"><button class="subtab ${flightTab==='all'?'active':''}" onclick="setFlightTab('all')">All Flights <span>${all.length}</span></button><button class="subtab ${flightTab==='late'?'active':''}" onclick="setFlightTab('late')">Late Door Openings <span>${late.length}</span></button></div><div class="card"><div class="filters"><label for="flightConcourse">Concourse</label><select id="flightConcourse"><option value="">All concourses</option>${concourses.map(c=>`<option ${c===flightConcourse?'selected':''}>${esc(c)}</option>`).join('')}</select></div>${list.length?`<div class="table-wrap"><table class="table"><thead><tr><th>Flight</th><th>Arrival time</th><th>Gate</th><th>Equip.</th><th>Type</th><th>Door opening</th><th>Target</th><th>Result</th><th>Agent</th><th>Zone CSM</th><th></th></tr></thead><tbody>${list.map(f=>`<tr><td><b>${esc(f.flightNumber)}</b></td><td>${arrivalMarkup(f)}</td><td>${esc(f.gate||'—')}</td><td>${esc(f.equip||'—')}</td><td>${esc(f.aircraftType)}</td><td>${esc(f.opening)}</td><td>${esc(f.target)}</td><td><span class="pill ${f.lateOpening?(hasSavedAgent(f)?'late-documented':'no'):f.metricMet===true?'yes':'info'}">${f.lateOpening?(hasSavedAgent(f)?'LATE · AGENT SAVED':'LATE'):f.metricMet===true?'MET':'N/A'}</span></td><td>${esc(f.agentName||'Unassigned')}</td><td>${esc(f.zoneCsm||'—')}</td><td><button class="btn light" onclick="editFlight('${f.id}')">Edit</button></td></tr>`).join('')}</tbody></table></div>`:'<div class="empty">No flights in this tab.</div>'}</div>`;$('flightConcourse').onchange=e=>{flightConcourse=e.target.value;renderFlights()}}
function setFlightTab(t){flightTab=t;renderFlights()}function findFlight(id){for(const d of Object.values(state.days)){const f=d.flights.find(x=>x.id===id);if(f)return f}return null}
let flightEditorReturnView='flightWorkspace';
function configureFlightEditor(f,view){
  const notesEdit=view==='gatePerformance';
  $('agentSearch').required=!notesEdit||hasSavedAgent(f);
  $('recordShift').required=!notesEdit||Boolean(f.shift);
  $('recordGate').required=!notesEdit||Boolean(f.gate);
  flightEditorReturnView=view;
}
function newFlight(d){configureFlightEditor({},'flightWorkspace');fillFlight(calculate({id:'',date:d,flightNumber:'',gate:'',equip:'',opening:'',status:'',...docs()}));$('recordTitle').textContent='Add flight';show('recordModal')}function editFlight(id,returnView='flightWorkspace'){const f=findFlight(id);if(f){configureFlightEditor(f,returnView);fillFlight(f);$('recordTitle').textContent=`Flight ${f.flightNumber}`;show('recordModal')}}
function fillZoneCsm(saved='',field='recordZoneCsm'){
  const active=teamCounts().map(t=>t.csm).filter(name=>name!=='OPEN').sort((a,b)=>a.localeCompare(b));
  const options=active.map(name=>`<option value="${esc(name)}">${esc(name)}</option>`);
  if(saved&&!active.includes(saved))options.push(`<option value="${esc(saved)}">${esc(saved)} (previously assigned)</option>`);
  const select=$(field);
  select.innerHTML='<option value="">Not assigned</option>'+options.join('');
  select.value=saved;
}
function fillFlight(f){$('recordArrival').value=f.arrivalTime||'';$('recordId').value=f.id||'';$('recordDate').value=f.date||selectedDate;$('agentSearch').value=f.agentName||'';$('agentId').value=f.agentId||'';$('recordCsm').value=f.csm||'';fillZoneCsm(f.zoneCsm||'');fillZoneCsm(f.reportingCsm||'','recordReportingCsm');$('recordCsmNotes').value=f.csmNotes||'';$('recordShift').value=f.shift||'';$('recordFlight').value=f.flightNumber||'';$('recordGate').value=f.gate||'';$('recordEquip').value=f.equip||'';$('recordStatus').value=f.status||'';$('recordDuration').value=f.opening||'';$('recordReason').value=f.reason||'';$('recordAction').value=f.action||'';$('recordFollowUp').value=f.followUp||'';$('recordPositioning').value=f.positioning||'';preview()}
function preview(){const f=calculate({equip:$('recordEquip').value,opening:$('recordDuration').value});$('recordResult').value=f.lateOpening?`LATE — ${f.aircraftType} target ${f.target}`:f.metricMet===true?`MET — ${f.aircraftType} target ${f.target}`:'N/A — unknown aircraft or time'}
// Category assignments document a flight without linking it to an employee.
const FLIGHT_AGENT_CATEGORIES=new Map([['training','Training'],['manning','Manning'],['ramp','Ramp']]);
function saveFlight(e){e.preventDefault();if(!Cloud.isReady()){toast('Shared tracker is not ready to save.');return}const typed=$('agentSearch').value,category=!$('agentId').value?FLIGHT_AGENT_CATEGORIES.get(norm(typed)):undefined;if(!$('agentId').value&&!category){const match=missRosterIndex().get(missName(typed));if(match?.size===1)chooseAgent([...match][0])}const oldId=$('recordId').value,old=findFlight(oldId)||{},date=$('recordDate').value,f=calculate({...old,id:oldId||uid(),date,arrivalTime:$('recordArrival').value.trim(),arrivalSource:$('recordArrival').value.trim()===(old.arrivalTime||'')?(old.arrivalSource||'Arrival'):'Manual entry',flightNumber:$('recordFlight').value.trim(),gate:$('recordGate').value.trim(),equip:$('recordEquip').value.trim(),status:$('recordStatus').value.trim(),opening:$('recordDuration').value.trim(),agentId:$('agentId').value,agentName:category||$('agentSearch').value.trim(),csm:category||$('recordCsm').value.trim(),zoneCsm:$('recordZoneCsm').value,reportingCsm:$('recordReportingCsm').value,csmNotes:$('recordCsmNotes').value.trim(),shift:$('recordShift').value,reason:$('recordReason').value.trim(),action:$('recordAction').value.trim(),followUp:$('recordFollowUp').value.trim(),positioning:$('recordPositioning').value.trim()});const unchangedUnassigned=flightEditorReturnView==='gatePerformance'&&oldId&&!hasSavedAgent(old)&&!f.agentName;if(f.lateOpening&&!f.agentId&&!category&&!unchangedUnassigned&&!confirm('No roster profile is linked. Save this miss without counting it toward an employee profile?'))return;if(state.reportTrash?.[date]){toast('Restore this date from Trash before saving.');return}if(!state.days[date])state.days[date]={date,fileName:'Manual records',uploadedAt:new Date().toISOString(),flights:[]};Object.values(state.days).forEach(d=>d.flights=d.flights.filter(x=>x.id!==f.id));state.days[date].flights.push(f);selectedDate=date;saveState();hide('recordModal');renderAll();switchView(flightEditorReturnView);toast('Flight saved and recalculated.')}
function searchAgents(){
  const q=norm($('agentSearch').value),box=$('agentResults');
  $('agentId').value='';
  $('recordCsm').value=FLIGHT_AGENT_CATEGORIES.get(q)||'';
  if(q.length<2){box.classList.remove('show');return}
  const categories=[...FLIGHT_AGENT_CATEGORIES].filter(([key])=>key.startsWith(q)).map(([key,label])=>`<button type="button" class="agent-option" style="width:100%;text-align:left" onclick="chooseFlightAgentCategory('${key}')"><b>${label}</b><small>CSM Group: ${label}</small></button>`).join('');
  const list=employees.filter(e=>[empName(e),e.id,e.email,e.csm].some(v=>norm(v).includes(q))).slice(0,10);
  box.innerHTML=(categories+list.map(e=>`<div class="agent-option" onclick="chooseAgent('${esc(e.id)}')"><b>${esc(empName(e))}</b><small>${esc(e.id)} · ${esc(e.email||'No email')} · CSM ${esc(e.csm||'—')}</small></div>`).join(''))||'<div class="agent-option">No employees found</div>';
  box.classList.add('show');
}
function chooseFlightAgentCategory(key){
  const category=FLIGHT_AGENT_CATEGORIES.get(key);
  if(!category)return;
  $('agentSearch').value=category;
  $('agentId').value='';
  $('recordCsm').value=category;
  $('agentResults').classList.remove('show');
  $('agentSearch').focus();
}
function chooseAgent(id){const e=employees.find(x=>String(x.id)===String(id));if(e){$('agentSearch').value=empName(e);$('agentId').value=e.id;$('recordCsm').value=e.csm||'';$('agentResults').classList.remove('show');warnDoorMissAgent(e)}}
function renderEmployeeSummary(){const counts=teamCounts(),qualified=employees.filter(e=>norm(e.cscQualified)==='yes').length,ante=employees.filter(e=>norm(e.antePost)==='ante').length,post=employees.filter(e=>norm(e.antePost)==='post').length,missing=employees.filter(e=>!e.email).length,max=Math.max(1,...counts.map(x=>x.count));$('employeeSummary').innerHTML=`<div class="section-heading"><div><span class="eyebrow">EMPLOYEE MANAGEMENT</span><h2>Roster summary</h2><p>Current employee coverage, qualifications, and CSM distribution.</p></div><div class="section-actions"><button class="btn light" onclick="exportData()">Export data</button><button class="btn primary" onclick="newEmployee()">Add employee</button></div></div><div class="grid metrics"><div class="metric"><span>Total CSM groups</span><strong>${counts.length}</strong></div><div class="metric"><span>Employee profiles</span><strong>${employees.length}</strong></div><div class="metric"><span>CSC qualified</span><strong>${qualified}</strong></div><div class="metric"><span>Ante / Post</span><strong>${ante} / ${post}</strong></div></div><div class="grid summary-grid"><div class="card"><h2 class="section-title">CSM team distribution</h2><p class="section-subtitle">Counts update automatically after employee changes.</p><div style="margin-top:16px">${counts.map(x=>`<div class="bar-row"><b title="${esc(x.csm)}">${esc(x.csm)}</b><div class="bar"><i style="width:${(x.count/max*100).toFixed(1)}%"></i></div><span>${x.count}</span></div>`).join('')||'<div class="empty">No CSM groups available.</div>'}</div></div><div class="card"><h2 class="section-title">Roster health</h2><p class="section-subtitle">Quick checks across all profiles.</p><div class="pills" style="margin-top:15px"><span class="pill good">${qualified} CSC qualified</span><span class="pill">${ante} Ante</span><span class="pill">${post} Post</span><span class="pill ${missing?'warn':''}">${missing} missing email</span></div><div class="quick-list">${counts.slice(0,5).map(x=>`<div class="quick-row"><div><b>${esc(x.csm)}</b><span>team members</span></div><strong>${x.count}</strong></div>`).join('')}</div></div></div>`;$('employeeSummary').innerHTML+=doorMissSummaryMarkup()}
function renderEmployees(){const teams=teamCounts().map(x=>x.csm);$('employees').innerHTML=`<div class="card"><div class="card-head"><div><h2>Universal Employee Searcher</h2><p>${employees.length} editable profiles available for flight assignments.</p></div><div class="section-actions"><button class="btn light" onclick="openCsmTransfer()">Transfer employees</button><button class="btn primary" onclick="newEmployee()">Add employee</button></div></div><div class="filters"><div class="search"><input id="directorySearch" placeholder="Search employees..."></div><select id="directoryCsm"><option value="">All CSMs</option>${teams.map(x=>`<option>${esc(x)}</option>`).join('')}</select></div><div class="modebar">${[['all','All'],['last','Last Name'],['first','First Name'],['id','ID'],['csm','CSM']].map(([v,l])=>`<button class="mode ${employeeSearchMode===v?'active':''}" onclick="setEmployeeSearchMode('${v}')">${l}</button>`).join('')}</div><div class="stats"><span id="directoryCount"></span><span>Every profile can be edited and used for flight assignments</span></div><div id="directoryResults"></div></div>`;$('directorySearch').oninput=renderEmployeeResults;$('directoryCsm').onchange=renderEmployeeResults;renderEmployeeResults()}
function setEmployeeSearchMode(mode){employeeSearchMode=mode;renderEmployees()}
function renderEmployeeResults(){const q=norm($('directorySearch')?.value),team=$('directoryCsm')?.value||'',list=employees.filter(e=>{if(team&&e.csm!==team)return false;if(!q)return true;const fields={all:[empName(e),e.id,e.email,e.csm,e.cscQualified,e.antePost,e.notes],last:[e.lastName],first:[e.firstName],id:[e.id],csm:[e.csm]}[employeeSearchMode]||[];return fields.some(v=>norm(v).includes(q))}).slice(0,100);if($('directoryCount'))$('directoryCount').textContent=`${list.length} result${list.length===1?'':'s'}`;$('directoryResults').innerHTML=list.length?list.map(e=>`<div class="employee-row"><div><span class="eyebrow">EMPLOYEE</span><div class="employee-name">${esc(empName(e))}</div><div class="hint">${esc(e.email||'No email')}</div></div><div><span class="eyebrow">EMPLOYEE ID</span>${esc(e.id||'—')}</div><div><span class="eyebrow">CSM</span>${esc(e.csm||'—')}</div><div><button class="btn secondary" onclick="editEmployee('${esc(e.id)}')">View / Edit</button></div></div>`).join(''):'<div class="empty">No employees found.</div>'}
function renderGroups(){const counts=teamCounts();$('groups').innerHTML=`<div class="section-heading"><div><span class="eyebrow">EMPLOYEE MANAGEMENT</span><h2>CSM groups</h2><p>Open a group to view and edit its current roster.</p></div><div class="section-actions"><button class="btn light" onclick="openCsmTransfer()">Transfer employees</button><button class="btn primary" onclick="newEmployee()">Add employee</button></div></div><div class="grid group-grid">${counts.map(x=>`<div class="group-card"><h3>${esc(x.csm)}</h3><div class="group-count">${x.count}</div><div class="hint">team members</div><button class="btn light" style="margin-top:12px" data-view-csm="${esc(x.csm)}">View team</button> <button class="btn light" data-transfer-csm="${esc(x.csm)}">Transfer team members</button>${x.csm==="OPEN"?"":` <button class="btn danger" data-remove-csm="${esc(x.csm)}">Remove CSM</button>`}</div>`).join('')||'<div class="empty">No CSM groups available.</div>'}</div>`;$('groups').onclick=e=>{const button=e.target.closest('[data-remove-csm]');if(button)return openCsmTransfer(button.dataset.removeCsm,true);const transfer=e.target.closest('[data-transfer-csm]');if(transfer)return openCsmTransfer(transfer.dataset.transferCsm);const view=e.target.closest('[data-view-csm]');if(view)openGroup(view.dataset.viewCsm)}}
function openGroup(csm){switchArea('employees','employees');$('directoryCsm').value=csm;renderEmployeeResults()}
function newEmployee(){fillEmployee({});$('employeeTitle').textContent='Add employee';$('deleteEmployeeBtn').style.display='none';show('employeeModal')}function editEmployee(id){const e=employees.find(x=>String(x.id)===String(id));if(e){fillEmployee(e);$('employeeTitle').textContent=empName(e);$('deleteEmployeeBtn').style.display='inline-block';show('employeeModal')}}
function fillEmployee(e){$('employeeOriginalId').value=e.id||'';$('employeeFirst').value=e.firstName||'';$('employeeLast').value=e.lastName||'';$('employeeId').value=e.id||'';$('employeeEmail').value=e.email||'';$('employeeCsm').value=e.csm||'';$('employeeCsc').value=e.cscQualified||'';$('employeeAnte').value=e.antePost||'';$('employeeAnniversary').value=e.anniversary||'';$('employeeNotes').value=e.notes||'';fillEmployeeEnhancements(e)}
function saveEmployee(ev){ev.preventDefault();const old=$('employeeOriginalId').value,id=$('employeeId').value.trim();if(id!==old&&employees.some(e=>String(e.id)===id)){toast('That employee ID already exists.');return}const existing=employees.find(e=>String(e.id)===String(old))||{};const csm=fullCsmName($('employeeCsm').value);if(csm&&retiredCsm(csm)){toast('That CSM is no longer active. Choose another CSM.');return}const e={...existing,...readEmployeeEnhancements(existing),firstName:$('employeeFirst').value.trim(),lastName:$('employeeLast').value.trim(),id,email:$('employeeEmail').value.trim(),csm,cscQualified:$('employeeCsc').value,antePost:$('employeeAnte').value,anniversary:$('employeeAnniversary').value,notes:$('employeeNotes').value.trim()};e.name=`${e.lastName}, ${e.firstName}`;const i=employees.findIndex(x=>String(x.id)===String(old));if(i>=0)employees[i]=e;else employees.push(e);allFlights().forEach(f=>{if(old&&String(f.agentId)===String(old)){f.agentId=e.id;f.agentName=empName(e);f.csm=e.csm}});remapDoorMissAgent(old,id);saveEmployees();saveState();hide('employeeModal');renderAll();switchArea('employees','employees');toast('Employee saved.')}
function deleteEmployee(){const id=$('employeeOriginalId').value,e=employees.find(x=>String(x.id)===String(id));if(!e||!confirm(`Delete ${empName(e)} from this browser's roster?`))return;employees=employees.filter(x=>String(x.id)!==String(id));saveEmployees();hide('employeeModal');renderAll();switchArea('employees','employees');toast('Employee deleted.')}
function exportData(){const b=new Blob([JSON.stringify({version:4,exportedAt:new Date().toISOString(),retentionDays:30,...state,employees},null,2)],{type:'application/json'}),a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=`door-operations-${iso(new Date())}.json`;a.click();URL.revokeObjectURL(a.href)}
Object.assign(window,{switchArea,selectDay,moveMonth,goToday,openFlights,toggleKeepDay,deleteReportDay,setFlightTab,newFlight,editFlight,chooseAgent,newEmployee,editEmployee,setEmployeeSearchMode,openGroup,exportData});boot();
