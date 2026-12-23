const GateAnalytics=(()=>{
  const periods=[1,7,14,21,0],pageSize=30,unassigned='Unassigned';
  const filters={days:7,end:'',gate:'',group:'',reporter:'',agent:'',notes:'',page:0};
  const chicago=new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',year:'numeric',month:'2-digit',day:'2-digit'});
  const clean=v=>String(v??'').trim();
  const gateKey=v=>!clean(v)||norm(v)==='unassigned'?unassigned:missGate(v)||unassigned;
  const valid=d=>{
    if(!/^\d{4}-\d{2}-\d{2}$/.test(d))return false;
    const date=new Date(d+'T00:00:00Z');
    return !Number.isNaN(+date)&&date.toISOString().slice(0,10)===d;
  };
  function today(){
    const p=Object.fromEntries(chicago.formatToParts(new Date()).map(x=>[x.type,x.value]));
    return p.year+'-'+p.month+'-'+p.day;
  }
  function shift(date,n){
    const d=new Date(date+'T00:00:00Z');
    d.setUTCDate(d.getUTCDate()+n);
    return d.toISOString().slice(0,10);
  }
  const sortText=(a,b)=>a.localeCompare(b,undefined,{numeric:true,sensitivity:'base'});
  const blank=()=>({total:0,measured:0,misses:0});
  function sum(target,from){for(const key of ['total','measured','misses'])target[key]+=Number(from[key])||0;return target}
  const rate=r=>r.measured?(r.misses/r.measured*100).toFixed(1)+'%':'—';
  const notes=f=>[['CSM note',f.csmNotes],['Reason',f.reason],['Corrective action',f.action],['Follow-up',f.followUp],['Pre-positioning',f.positioning]].filter(([,v])=>clean(v));
  const hasPeopleFilter=f=>Boolean(f.group||f.reporter||f.agent||f.notes);
  function collect(data,f,asOf=today()){
    const reports=data.days||{},history=data.gateHistory||{},trash=data.reportTrash||{};
    const available=[...new Set([...Object.keys(reports),...Object.keys(history)])].filter(d=>valid(d)&&d<=asOf&&(Object.hasOwn(reports,d)||!trash[d]||trash[d].reason==='expired')).sort();
    const end=f.days?f.end:asOf,start=f.days?shift(end,1-f.days):(available[0]||end);
    const dates=f.days?Array.from({length:f.days},(_,i)=>shift(start,i)):available;
    const availableSet=new Set(available);
    const gates=new Map(),agents=new Map(),misses=[];
    const totals=blank(),detailFiltered=hasPeopleFilter(f);
    let summaryDays=0,reportDays=0;
    const daily=dates.map(date=>{
      const live=Array.isArray(reports[date]?.flights),archived=!live&&availableSet.has(date)&&Boolean(history[date]);
      if(live)reportDays++;
      if(archived)summaryDays++;
      const counts=blank(),perGate=new Map();
      const add=(gate,row)=>{
        if(f.gate&&gate!==f.gate)return;
        sum(counts,row);
        if(!perGate.has(gate))perGate.set(gate,blank());
        sum(perGate.get(gate),row);
      };
      if(live){
        for(const source of reports[date].flights){
          const gate=gateKey(source.gate);
          if(f.gate&&gate!==f.gate)continue;
          if(f.group&&clean(source.csm)!==f.group)continue;
          if(f.reporter&&clean(source.reportingCsm)!==f.reporter)continue;
          if(f.agent&&!norm([source.agentName,source.agentId].join(' ')).includes(f.agent))continue;
          if(f.notes&&!notes(source).some(([,value])=>norm(value).includes(f.notes)))continue;
          const flight=calculate(source);
          add(gate,{total:1,measured:Number(flight.metricMet!==null),misses:Number(flight.lateOpening)});
          if(!flight.lateOpening||!f.days)continue;
          misses.push({...flight,reportDate:date,gate});
          if(!clean(flight.agentId))continue;
          const id=clean(flight.agentId);
          if(!agents.has(id))agents.set(id,{name:clean(flight.agentName)||id,groups:new Set(),gates:new Set(),misses:0});
          const agent=agents.get(id);
          if(clean(flight.csm))agent.groups.add(clean(flight.csm));
          agent.gates.add(gate);agent.misses++;
        }
      }else if(archived&&!detailFiltered){
        for(const [name,counts] of Object.entries(history[date]))if(counts)add(gateKey(name),counts);
      }
      for(const [gate,row] of perGate){
        if(!gates.has(gate))gates.set(gate,{gate,days:0,...blank()});
        const all=gates.get(gate);
        sum(all,row);if(row.misses>0)all.days++;
      }
      sum(totals,counts);
      return {date,coverage:live?'Flight records':archived?(detailFiltered?'Totals only — excluded by filters':'Totals only'):'No report',available:live||(archived&&!detailFiltered),...counts};
    });
    const weeks=[];
    if(f.days>=7)for(let i=0;i<daily.length;i+=7){
      const days=daily.slice(i,i+7);
      weeks.push({start:days[0].date,end:days[days.length-1].date,coverage:days.filter(d=>d.available).length,...days.reduce(sum,blank())});
    }
    return {
      start,end,daily,weeks,reportDays,summaryDays,totals,
      gates:[...gates.values()].sort((a,b)=>b.misses-a.misses||b.days-a.days||sortText(a.gate,b.gate)),
      agents:[...agents.values()].sort((a,b)=>b.misses-a.misses||sortText(a.name,b.name)),
      misses:misses.sort((a,b)=>b.reportDate.localeCompare(a.reportDate)||sortText(a.gate,b.gate)||sortText(clean(a.flightNumber),clean(b.flightNumber)))
    };
  }
  function choices(data){
    const gates=new Set(),groups=new Set(),reporters=new Set();
    for(const day of Object.values(data.days||{}))for(const f of day.flights||[]){
      gates.add(gateKey(f.gate));
      if(clean(f.csm))groups.add(clean(f.csm));
      if(clean(f.reportingCsm))reporters.add(clean(f.reportingCsm));
    }
    for(const [day,rows] of Object.entries(data.gateHistory||{})){
      if(data.reportTrash?.[day]&&data.reportTrash[day].reason!=='expired'&&!data.days?.[day])continue;
      for(const gate of Object.keys(rows))gates.add(gateKey(gate));
    }
    return {gates,groups,reporters};
  }
  const table=(head,body,empty)=>body?'<div class="table-wrap"><table class="table"><thead><tr>'+head.map(h=>'<th scope="col">'+h+'</th>').join('')+'</tr></thead><tbody>'+body+'</tbody></table></div>':'<div class="empty">'+empty+'</div>';
  const line=(...cells)=>'<tr>'+cells.map(c=>'<td>'+c+'</td>').join('')+'</tr>';
  const metric=(label,value)=>'<div class="metric"><span>'+label+'</span><strong>'+value+'</strong></div>';
  function reset(){
    Object.assign(filters,{days:7,end:'',gate:'',group:'',reporter:'',agent:'',notes:'',page:0});
    for(const id of ['gaAgent','gaNotes'])$(id).value='';
    render();
  }
  function mount(root){
    root.innerHTML=`<div class="section-heading"><div><span class="eyebrow">DOOR INTELLIGENCE</span><h2>Gate Performance</h2><p>Compare days and weeks, then review the flights behind each miss.</p></div></div>
      <form id="gaFilters" class="card" aria-label="Gate Performance filters">
        <div class="ga-fields">
          <div class="field"><label for="gaDays">View</label><select id="gaDays"><option value="1">Daily</option><option value="7">Weekly (7 days)</option><option value="14">2 weeks</option><option value="21">3 weeks</option><option value="0">All-time gate totals</option></select></div>
          <div class="field"><label for="gaEnd">Ending date (Chicago)</label><input type="date" id="gaEnd"></div>
          <div class="field"><label for="gaGate">Gate</label><select id="gaGate"></select></div>
          <div class="field"><label for="gaGroup">CSM Group</label><select id="gaGroup"></select></div>
          <div class="field"><label for="gaReporter">Reporting CSM</label><select id="gaReporter"></select></div>
          <div class="field"><label for="gaAgent">Agent name or ID</label><input type="search" id="gaAgent"></div>
          <div class="field"><label for="gaNotes">Search notes</label><input type="search" id="gaNotes" placeholder="Example: staffing"></div>
        </div>
        <div class="row-actions ga-actions"><button class="btn primary" type="submit">Apply filters</button><button class="btn light" id="gaReset" type="button">Reset</button><button class="btn light" id="gaPrev" type="button">Previous period</button><button class="btn light" id="gaNext" type="button">Next period</button></div>
      </form>
      <p class="hint" id="gaStatus" role="status"></p><div id="gaResults"></div>`;
    $('gaFilters').onsubmit=e=>{e.preventDefault();apply()};
    const apply=()=>{
      const days=Number($('gaDays').value);
      filters.days=periods.includes(days)?days:7;
      const end=$('gaEnd').value;
      if(valid(end))filters.end=end>today()?today():end;
      filters.gate=$('gaGate').value;filters.group=$('gaGroup').value;filters.reporter=$('gaReporter').value;
      filters.agent=norm($('gaAgent').value);filters.notes=norm($('gaNotes').value);filters.page=0;
      render();
    };
    for(const id of ['gaDays','gaEnd','gaGate','gaGroup','gaReporter'])$(id).onchange=apply;
    $('gaReset').onclick=reset;
    for(const [id,step] of [['gaPrev',-1],['gaNext',1]])$(id).onclick=()=>{
      if(!filters.days)return;
      const next=shift(filters.end,step*filters.days);
      filters.end=next>today()?today():next;filters.page=0;render();
    };
    $('gaResults').onclick=e=>{
      const edit=e.target.closest('[data-ga-edit]'),page=e.target.closest('[data-ga-page]');
      if(edit)editFlight(edit.dataset.gaEdit,'gatePerformance');
      if(page){filters.page+=Number(page.dataset.gaPage);render();$('gaPageStatus')?.focus()}
    };
  }
  function render(){
    const root=$('gatePerformance');
    if(!$('gaFilters'))mount(root);
    const asOf=today(),opts=choices(state);
    if(!filters.end){
      // Do not lock the default to today during the pre-sync render.
      const latest=Object.keys(state.days||{}).filter(d=>valid(d)&&d<=asOf).sort().pop();
      if(latest)filters.end=latest;
    }
    const view={...filters,end:filters.end||asOf};
    if(!view.days)Object.assign(view,{group:'',reporter:'',agent:'',notes:''});
    const data=collect(state,view,asOf);
    $('gaDays').value=String(view.days);$('gaEnd').value=view.end;$('gaEnd').max=asOf;
    $('gaEnd').disabled=$('gaPrev').disabled=!view.days;
    $('gaNext').disabled=!view.days||view.end>=asOf;
    for(const id of ['gaGroup','gaReporter','gaAgent','gaNotes'])$(id).disabled=!view.days;
    for(const [id,list,value,label] of [['gaGate',opts.gates,filters.gate,'All gates'],['gaGroup',opts.groups,filters.group,'All CSM groups'],['gaReporter',opts.reporters,filters.reporter,'All reporting CSMs']]){
      if(value)list.add(value);
      const select=$(id);
      const markup='<option value="">'+label+'</option>'+[...list].sort(sortText).map(v=>'<option value="'+esc(v)+'">'+esc(v)+'</option>').join('');
      if(select.dataset.options!==markup){select.innerHTML=markup;select.dataset.options=markup}
      select.value=value;
    }
    const {daily,weeks,totals,gates,agents,misses,reportDays,summaryDays}=data;
    const windowLabel=view.days?(data.start===data.end?pretty(data.end):pretty(data.start)+' – '+pretty(data.end)):'All-time gate totals';
    const summaryLabel=summaryDays===1?'day':'days', reportsLabel=reportDays===1?'day':'days';
    const coverage=summaryDays?(hasPeopleFilter(view)?' '+summaryDays+' totals-only '+summaryLabel+' excluded by detail filters.':' Totals only for '+summaryDays+' '+summaryLabel+'; flight details are unavailable.'):'';
    $('gaStatus').textContent=windowLabel+' · '+reportDays+' '+reportsLabel+' with flight records.'+coverage+' Miss rate uses measured flights only.';
    const gateRows=gates.map(g=>line('<b>'+esc(g.gate)+'</b>',g.misses,g.days,g.total,g.measured,rate(g))).join('');
    const weekly=weeks.map(w=>line(esc(w.start+' – '+w.end),w.coverage+'/7',w.coverage?w.misses:'—',w.coverage?w.measured:'—',rate(w))).join('');
    const dailyRows=daily.slice().reverse().map(d=>line(esc(pretty(d.date)),esc(d.coverage),d.available?d.misses:'—',d.available?d.measured:'—',rate(d))).join('');
    const agentsRows=agents.map(a=>line(esc(a.name),esc([...a.groups].sort(sortText).join(', ')||'—'),esc([...a.gates].sort(sortText).join(', ')),a.misses)).join('');
    filters.page=Math.max(0,Math.min(filters.page,Math.ceil(misses.length/pageSize)-1));
    const from=filters.page*pageSize;
    const incidents=misses.slice(from,from+pageSize).map(f=>{
      const context=notes(f).map(([label,text])=>'<div class="ga-note"><b>'+label+':</b> '+esc(text)+'</div>').join('');
      const person=filterName(f);
      return line(esc(f.reportDate),esc(f.gate),esc(f.flightNumber||'—'),esc(person),esc(f.csm||'—'),esc(f.reportingCsm||'—'),esc(f.zoneCsm||'—'),esc((f.opening||'—')+' / '+(f.target||'—')),context||'—',f.id?'<button class="btn light" type="button" data-ga-edit="'+esc(f.id)+'">Edit flight</button>':'—');
    }).join('');
    function filterName(f){return clean(f.agentName)||clean(f.agentId)||unassigned}
    const pages=misses.length>pageSize?`<div class="row-actions ga-actions"><button class="btn light" type="button" data-ga-page="-1" ${from===0?'disabled':''}>Previous</button><span id="gaPageStatus" tabindex="-1">Showing ${from+1}–${Math.min(misses.length,from+pageSize)} of ${misses.length}</span><button class="btn light" type="button" data-ga-page="1" ${from+pageSize>=misses.length?'disabled':''}>Next</button></div>`:'';
    const card=(title,content,detail='')=>'<div class="card"><h3 class="section-title">'+title+'</h3>'+detail+content+'</div>';
    $('gaResults').innerHTML=`<div class="grid metrics">${metric('Door misses',totals.misses)}${metric('Measured flights',totals.measured)}${metric('Miss rate',rate(totals))}${metric('Gates with 2+ misses',gates.filter(g=>g.gate!==unassigned&&g.misses>=2).length)}</div>
    ${card('Gate breakdown',table(['Gate','Misses','Days with misses','Total flights','Measured','Miss rate'],gateRows,'No gate data matches these filters.'))}
    ${view.days?`${weeks.length?card('Weekly comparison',table(['Rolling week','Days with data','Misses','Measured','Miss rate'],weekly,'')):''}
    ${card('Daily breakdown',table(['Date','Coverage','Misses','Measured','Miss rate'],dailyRows,''))}
    ${card('Agent misses',table(['Agent','CSM Groups','Gates','Misses'],agentsRows,'No misses assigned to an employee in this view.'),'<p class="hint">Counts only misses linked to an employee. Training, Manning, Ramp and unassigned misses still appear below.</p>')}
    ${card('Flight miss details',table(['Date','Gate','Flight','Agent','CSM Group','Reporting CSM','Zone CSM','Opening / target','Notes',''],incidents,'No retained flight misses match these filters.')+pages,'<p class="hint">Includes the saved CSM note, reason, corrective action, follow-up and pre-positioning entries when available. Reporting CSM is not inferred from Zone CSM.</p>')}`:''}`;
  }
  return {render,collect,shift};
})();
function renderGatePerformance(){GateAnalytics.render()}
