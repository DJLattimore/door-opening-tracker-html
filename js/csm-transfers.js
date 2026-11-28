const DAISHA_CSM='Daisha Mollinedo', CHRIS_CSM='Chris Rockamore';
function currentRosterCsm(value){
  return ['daisha',norm(DAISHA_CSM)].includes(norm(value))?CHRIS_CSM:fullCsmName(value);
}
function retiredCsm(value){
  const name=norm(value);
  return [norm(DAISHA_CSM),'alyse clayton',...(state.retiredCsms||[]).map(norm)].includes(name);
}
function transferCsmEmployees(source,target,selectedIds,remove=false){
  const teams=teamCounts().map(t=>t.csm);
  if(!teams.includes(target)||target===source||(source&&!teams.includes(source))||(remove&&(!source||source==='OPEN')))return null;
  const ids=new Set(selectedIds);
  const matching=e=>!source||currentRosterCsm(e.csm)===source;
  const moving=employees.filter(e=>matching(e)&&currentRosterCsm(e.csm)!==target&&(remove||ids.has(String(e.id))));
  if(!remove&&!moving.length)return null;
  moving.forEach(e=>{e.csm=target});
  if(remove)state.retiredCsms=[...(state.retiredCsms||[]),source];
  return moving.length;
}
function openCsmTransfer(initialSource='',remove=false){
  const teams=teamCounts().map(t=>t.csm).sort((a,b)=>a.localeCompare(b));
  if(remove&&(!teams.includes(initialSource)||initialSource==='OPEN'))return;
  let dialog=$('csmTransferDialog');
  if(!dialog){
    dialog=document.createElement('dialog');dialog.id='csmTransferDialog';
    dialog.setAttribute('aria-labelledby','csmTransferTitle');
    dialog.style.cssText='width:min(640px,92vw);max-height:88vh;border:1px solid #ccc;border-radius:14px;padding:22px;color:inherit';
    document.body.append(dialog);
  }
  const options=names=>names.map(n=>`<option value="${esc(n)}">${esc(n)}</option>`).join('');
  dialog.innerHTML=`<form id="csmTransferForm"><h2 id="csmTransferTitle">${remove?'Remove CSM':'Transfer employees'}</h2>
    <p>${remove?'Move everyone to another CSM before removing this group. Employee profiles and flight history are kept.':'Choose employees individually or select everyone shown.'}</p>
    <div class="form-grid"><div class="field"><label for="csmTransferSource">From CSM</label><select id="csmTransferSource" ${remove?'disabled':''}><option value="">All employees</option>${options(teams)}</select></div>
    <div class="field"><label for="csmTransferTarget">Transfer to CSM</label><select id="csmTransferTarget" required></select></div></div>
    ${remove?'':`<p><label for="csmTransferSearch">Find employees</label> <input id="csmTransferSearch" type="search" placeholder="Name or employee ID"></p>
    <p><button class="btn light" type="button" id="csmSelectShown">Select all shown</button> <button class="btn light" type="button" id="csmClearSelection">Clear selection</button></p>
    <div id="csmTransferRoster" style="max-height:34vh;overflow:auto"></div>`}
    <p id="csmTransferCount" role="status"></p><p id="csmTransferError" role="alert"></p>
    <div class="section-actions"><button type="button" class="btn light" id="csmCancelTransfer">Cancel</button> <button type="submit" class="btn ${remove?'danger':'primary'}" id="csmConfirmTransfer">${remove?'Transfer and remove CSM':'Transfer selected'}</button></div></form>`;
  const source=$('csmTransferSource'),target=$('csmTransferTarget'),selected=new Set();
  source.value=initialSource;
  const eligible=()=>employees.filter(e=>(!source.value||currentRosterCsm(e.csm)===source.value)&&currentRosterCsm(e.csm)!==target.value);
  const visible=()=>{const q=norm($('csmTransferSearch')?.value);return eligible().filter(e=>!q||norm([empName(e),e.firstName,e.lastName,e.id].join(' ')).includes(q))};
  const updateCount=()=>{
    const count=remove?eligible().length:selected.size;
    $('csmTransferCount').textContent=`${count} employee${count===1?'':'s'} ${remove?'to transfer':'selected'}`;
    $('csmConfirmTransfer').disabled=!target.value||(!remove&&!count);
  };
  function renderRoster(){
    if(!remove){
      const roster=$('csmTransferRoster'),list=visible();
      roster.innerHTML=list.map(e=>`<label style="display:flex;gap:8px;align-items:center;padding:6px"><input style="width:auto" type="checkbox" value="${esc(e.id)}" ${selected.has(String(e.id))?'checked':''}> <span>${esc(empName(e))} · ${esc(e.csm||'Unassigned')} · ${esc(e.id)}</span></label>`).join('')||'<p>No matching employees.</p>';
    }
    updateCount();
  }
  function updateTarget(){target.innerHTML='<option value="">Choose a destination</option>'+options(teams.filter(t=>t!==source.value));selected.clear();renderRoster()}
  source.onchange=updateTarget;
  target.onchange=()=>{const allowed=new Set(eligible().map(e=>String(e.id)));for(const id of selected)if(!allowed.has(id))selected.delete(id);renderRoster()};
  if(!remove){
    $('csmTransferSearch').oninput=renderRoster;
    $('csmTransferRoster').onchange=e=>{if(e.target.type!=='checkbox')return;if(e.target.checked)selected.add(e.target.value);else selected.delete(e.target.value);updateCount()};
    $('csmSelectShown').onclick=()=>{visible().forEach(e=>selected.add(String(e.id)));renderRoster()};
    $('csmClearSelection').onclick=()=>{selected.clear();renderRoster()};
  }
  $('csmCancelTransfer').onclick=()=>dialog.close();
  $('csmTransferForm').onsubmit=e=>{
    e.preventDefault();
    const destination=target.value;
    const moved=transferCsmEmployees(source.value,destination,selected,remove);
    if(moved===null){$('csmTransferError').textContent='Nothing was changed. Check the destination and selected employees.';return}
    saveEmployees();saveState();dialog.close();renderAll();
    toast(`${moved} employee${moved===1?'':'s'} transferred to ${destination}.${remove?' CSM group removed.':''}`);
  };
  updateTarget();dialog.showModal();
}
