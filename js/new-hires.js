const NewHires=(()=>{
  const idKey=value=>missText(value).replace(/^0+(?=\d)/,'');
  function parse(bytes){
    const book=XLSX.read(bytes,{type:'array'}),unique=new Map(),blocked=new Set();
    let incomplete=0,duplicates=0,found=false;
    for(const sheet of book.SheetNames){
      const grid=XLSX.utils.sheet_to_json(book.Sheets[sheet],{header:1,defval:'',blankrows:false});
      const wanted=['employee num','name','probation expire date'];
      const header=grid.findIndex(row=>wanted.every(h=>row.map(missName).includes(h)));
      if(header<0)continue;
      found=true;
      const columns=wanted.map(h=>grid[header].map(missName).indexOf(h));
      for(const cells of grid.slice(header+1)){
        const [rawId,rawName,rawExpiry]=columns.map(i=>cells[i]);
        const id=missText(rawId),name=missText(rawName);
        if(!id&&!name&&!rawExpiry)continue;
        const [,lastName,firstName]=name.match(/^([^,]+),\s*([^,]+)$/)||[];
        const probationExpiry=historyDate(rawExpiry,Boolean(book.Workbook?.WBProps?.date1904));
        if(!/^\d+$/.test(id)||!lastName?.trim()||!firstName?.trim()||!probationExpiry){incomplete++;continue}
        const key=idKey(id),row={id,firstName:firstName.trim(),lastName:lastName.trim(),probationExpiry};
        if(blocked.has(key))continue;
        if(unique.has(key)){
          const prior=unique.get(key);
          if(prior.probationExpiry===probationExpiry&&missName(empName(prior))===missName(empName(row))){duplicates++;continue}
          unique.delete(key);blocked.add(key);continue;
        }
        unique.set(key,row);
      }
    }
    if(!found)throw Error('No On Probation Report headers found. Expected Employee Num, Name, and Probation Expire Date.');
    return {rows:[...unique.values()],incomplete,duplicates,conflicts:blocked.size};
  }
  function plan(rows,roster){
    const items=[],next=roster.slice(),byId=new Map(),byName=new Map();
    roster.forEach((e,i)=>{
      const id=idKey(e.id),name=missName(empName(e));
      if(id){if(!byId.has(id))byId.set(id,[]);byId.get(id).push(i)}
      if(name){if(!byName.has(name))byName.set(name,[]);byName.get(name).push(i)}
    });
    const newNameCounts=new Map();
    for(const r of rows)if(!byId.has(idKey(r.id))){
      const key=missName(empName(r));newNameCounts.set(key,(newNameCounts.get(key)||0)+1);
    }
    for(const row of rows){
      const had=byId.get(idKey(row.id))||[],name=empName(row),key=missName(name);
      let result;
      if(had.length>1)result='Review duplicate roster ID';
      else if(had.length){
        const i=had[0],e=next[i];
        if(e.newHire==='Yes'&&e.probationExpiry===row.probationExpiry)result='Unchanged';
        else{next[i]={...e,newHire:'Yes',probationExpiry:row.probationExpiry};result='Update profile'}
      }else if(byName.has(key)||newNameCounts.get(key)>1)result='Review name with a different ID';
      else{
        next.push({...row,name,newHire:'Yes',csm:'OPEN',email:'',csmTeamUpdate:CSM_TEAM_UPDATE});result='Add to OPEN';
      }
      items.push({...row,result,matchedId:had.length===1?String(roster[had[0]].id):''});
    }
    return {items,next};
  }
  let selected=null,serial=0,busy=false;
  function render(){
    const node=$('hireRoster');if(!node)return;
    const rows=employees.filter(e=>e.newHire==='Yes').sort((a,b)=>String(a.probationExpiry||'9999').localeCompare(String(b.probationExpiry||'9999'))||empName(a).localeCompare(empName(b)));
    node.innerHTML=rows.length?`<div class="table-wrap"><table class="table"><thead><tr><th>Employee</th><th>CSM Group</th><th>Probation Expiry</th><th></th></tr></thead><tbody>${rows.map(e=>`<tr><td>${esc(empName(e))}</td><td>${esc(e.csm||'—')}</td><td>${esc(e.probationExpiry||'—')}</td><td><button type="button" class="btn light" data-hire-profile="${esc(e.id)}">Open profile</button></td></tr>`).join('')}</tbody></table></div>`:'<p>No employees are marked New Hire.</p>';
  }
  function showPreview(source){
    const {items}=plan(source.rows,employees),count=result=>items.filter(x=>x.result===result).length;
    const adds=count('Add to OPEN'),updates=count('Update profile'),unchanged=count('Unchanged'),review=items.length-adds-updates-unchanged+source.conflicts;
    $('hireImportStatus').textContent=`${adds} to add · ${updates} to update · ${unchanged} unchanged · ${review} need review · ${source.incomplete} incomplete skipped · ${source.duplicates} duplicate rows ignored.`;
    $('hireImportPreview').innerHTML=items.length?`<div class="table-wrap"><table class="table"><thead><tr><th>Workbook name</th><th>Employee number</th><th>Probation Expiry</th><th>Result</th></tr></thead><tbody>${items.map(x=>`<tr><td>${esc(empName(x))}</td><td>${esc(x.id)}</td><td>${esc(x.probationExpiry)}</td><td>${esc(x.result)}</td></tr>`).join('')}</tbody></table></div>`:'';
    $('hireImportCommit').disabled=!(adds+updates);
    selected={source,signature:JSON.stringify(items)};
  }
  async function preview(file){
    const current=++serial;
    selected=null;$('hireImportCommit').disabled=true;$('hireImportPreview').replaceChildren();$('hireImportStatus').textContent='';
    if(!file)return;
    try{
      if(!Cloud.isAuthenticated()||!Cloud.isReady())throw Error('Sign in and wait for the roster to sync.');
      if(!/\.(xlsx|xls)$/i.test(file.name))throw Error('Choose an Excel workbook (.xlsx or .xls).');
      $('hireImportStatus').textContent='Reading workbook…';
      const source=parse(await file.arrayBuffer());
      if(current===serial)showPreview(source);
    }catch(error){if(current===serial)$('hireImportStatus').textContent=error.message}
  }
  async function save(){
    if(!selected||busy)return;
    busy=true;
    const main=document.querySelector('main'),{source,signature}=selected;
    $('hireImportCommit').disabled=true;main.inert=true;
    try{
      await Cloud.saveImport(payload=>{
        const {items,next}=plan(source.rows,payload.employees);
        if(JSON.stringify(items)!==signature)throw Error('The roster changed. Choose the workbook again to review the updated preview.');
        payload.employees=next;return payload;
      });
      selected=null;$('hireWorkbook').value='';$('hireImportPreview').replaceChildren();
      $('hireImportStatus').textContent='New-hire changes saved to the shared roster.';
    }catch(error){$('hireImportStatus').textContent='Import not confirmed: '+error.message;$('hireImportCommit').disabled=false}
    finally{main.inert=false;busy=false}
  }
  function bind(){
    $('hireWorkbook').onchange=e=>preview(e.target.files[0]);
    $('hireImportCommit').onclick=save;
    $('hireRoster').onclick=e=>{const button=e.target.closest('[data-hire-profile]');if(button)editEmployee(button.dataset.hireProfile)};
  }
  return {bind,render,parse,plan};
})();
