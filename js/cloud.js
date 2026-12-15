const Cloud=(()=>{
  const URL='https://wzwvwjxrhaqnpzyltbuo.supabase.co';
  const KEY='sb_publishable_D9ucdRmT698CFm7Ev4UZmg_tpUMX61p';
  const SESSION_KEY='ord_door_ops_supabase_session_v1';
  let session=null,saveTimer=null,getData=null,applyData=null,pollTimer=null,loaded=false,writing=false,dirty=false,editVersion=0;
  const el=id=>document.getElementById(id);
  function status(text,type=''){const node=el('syncStatus');if(!node)return;node.textContent=text;node.className=`sync-status ${type}`}
  function sessionFromStorage(){try{return JSON.parse(localStorage.getItem(SESSION_KEY)||'null')}catch{return null}}
  function saveSession(value){session=value;if(value)localStorage.setItem(SESSION_KEY,JSON.stringify(value));else localStorage.removeItem(SESSION_KEY)}
  async function request(path,{method='GET',body,authenticated=true,headers={}}={}){
    const token=authenticated?session?.access_token:KEY;
    const response=await fetch(`${URL}${path}`,{method,headers:{apikey:KEY,Authorization:`Bearer ${token||KEY}`,'Content-Type':'application/json',...headers},body:body===undefined?undefined:JSON.stringify(body)});
    const text=await response.text();let data=null;try{data=text?JSON.parse(text):null}catch{data=text}
    if(!response.ok){const message=data?.msg||data?.message||data?.error_description||data?.hint||`Request failed (${response.status})`;const error=new Error(message);error.status=response.status;error.details=data;throw error}
    return data;
  }
  async function refresh(){if(!session?.refresh_token)return false;try{const next=await request('/auth/v1/token?grant_type=refresh_token',{method:'POST',authenticated:false,body:{refresh_token:session.refresh_token}});saveSession(next);return true}catch{saveSession(null);return false}}
  async function ensureSession(){session=sessionFromStorage();if(!session)return false;const expires=(session.expires_at||0)*1000;if(expires>Date.now()+60e3)return true;return refresh()}
  async function signIn(email,password){const data=await request('/auth/v1/token?grant_type=password',{method:'POST',authenticated:false,body:{email,password}});saveSession(data);return data}
  async function signUp(email,password){const redirect=encodeURIComponent(`${location.origin}${location.pathname}`);return request(`/auth/v1/signup?redirect_to=${redirect}`,{method:'POST',authenticated:false,body:{email,password}})}
  function showLogin(message=''){el('authGate')?.classList.add('show');if(el('loginError'))el('loginError').textContent=message;status('Sign in required','error')}
  function hideLogin(){el('authGate')?.classList.remove('show');if(el('loginError'))el('loginError').textContent=''}
  const API_VERSION=2;
  const reservedFields=new Set(['days','gateHistory','archivedDoorMisses','reportKeepDecisions','reportTrash','reportExpiryEnabled']);
  let baseline=null,pullRequest=0;
  const equal=(a,b)=>{
    if(a===b)return true;
    if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
    const keys=Object.keys(a),other=Object.keys(b);
    return keys.length===other.length&&keys.every(k=>Object.hasOwn(b,k)&&equal(a[k],b[k]));
  };
  const rpc=(name,body={})=>request('/rest/v1/rpc/'+name,{method:'POST',body:{p_version:API_VERSION,...body}});
  function validateSnapshot(data){
    if(!data?.state?.days||!data?.revisions)throw Error('Report safety migration is not active.');
    return data;
  }
  async function load(){
    if(!session)return null;
    status('Syncing…');
    baseline=validateSnapshot(await rpc('door_read_v2'));loaded=true;
    status('Saved','saved');return baseline;
  }
  function changes(payload){
    const from=baseline.state,to=payload.state;
    const reports=Object.entries(to.days).filter(([date,report])=>!equal(report,from.days[date])).map(([date,report])=>({
      date,op:'upsert',revision:baseline.revisions[date]||0,report:{...report,keep:report.keep===true},gates:to.gateHistory?.[date]||{}
    }));
    const meta=Object.entries(to).filter(([key,value])=>!reservedFields.has(key)&&!equal(value,from[key])).map(([key,after])=>({key,before:from[key]??null,after}));
    return {p_reports:reports,p_meta:meta,p_employee:equal(payload.employees,baseline.employees)?null:{before:baseline.employees??null,after:payload.employees}};
  }
  async function save(payload,reportCommand=null,staged=false){
    if(!session||!loaded||writing)throw Error('Report sync is not ready yet.');
    const version=++editVersion,snapshot=JSON.parse(JSON.stringify(payload)),delta=changes(snapshot);
    if(reportCommand){
      if(delta.p_reports.length||delta.p_meta.length||delta.p_employee)throw Error('Save or export pending changes first.');
      delta.p_reports.push({...reportCommand,revision:baseline.revisions[reportCommand.date]||0});
    }
    writing=true;status('Saving…');
    try{
      const data=delta.p_reports.length||delta.p_meta.length||delta.p_employee
        ?validateSnapshot(await rpc('door_write_v2',delta))
        :validateSnapshot(await rpc('door_read_v2'));
      dirty=version!==editVersion;
      if(dirty){
        // Keep only revisions this request actually changed. Untouched dates in
        // the local view still need their own conflict check on the next save.
        const revisions={...baseline.revisions};
        for(const r of delta.p_reports)revisions[r.date]=data.revisions[r.date];
        baseline={...snapshot,revisions};
        if(reportCommand){
          // This write changed the server's view, not the queued local snapshot.
          // Rebase that one date so the next unrelated save cannot replay it.
          const local=getData().state.days,date=reportCommand.date;
          if(equal(local[date],snapshot.state.days[date])){
            if(data.state.days[date])local[date]=data.state.days[date];
            else delete local[date];
          }
          if(data.state.days[date])baseline.state.days[date]=data.state.days[date];
          else delete baseline.state.days[date];
        }
      }else{
        baseline=data;applyData(data);
      }
      status(dirty?'Saving…':'Saved',dirty?'':'saved');
      return data;
    }catch(error){if(!reportCommand&&!staged)dirty=true;throw error}
    finally{
      writing=false;
      if(version!==editVersion){clearTimeout(saveTimer);saveTimer=setTimeout(flushSave,0)}
    }
  }
  function saveProblem(error){
    console.error(error);
    status(error.status===409?'Conflict — export unsaved work before reloading':'Sync failed — changes not confirmed','error');
    if(error.status===401)showLogin('Your session expired. Please sign in again.');
  }
  let saveGetter=null;
  async function flushSave(){
    if(writing||!dirty||!saveGetter)return;
    try{await save(saveGetter())}catch(error){saveProblem(error)}
  }
  function queueSave(getter=getData){
    if(!session||!getter||!loaded)return;
    saveGetter=getter;dirty=true;editVersion++;
    clearTimeout(saveTimer);saveTimer=setTimeout(flushSave,250);
  }
  async function reportAction(date,op,{expectedDay,...fields}={}){
    if(writing)throw Error('Wait for the current save to finish.');
    if(dirty)await flushSave();
    if(dirty||writing)throw Error('Unsaved changes need attention before this action.');
    if(expectedDay!==undefined&&!equal(getData().state.days[date]||null,JSON.parse(expectedDay)))throw Error('The report changed after preview. Preview it again before importing.');
    try{return await save(getData(),{date,op,...fields})}catch(error){saveProblem(error);throw error}
  }
  async function saveImport(build){
    if(!session||!loaded||writing)throw Error('Wait for the shared tracker to finish syncing.');
    if(dirty)await flushSave();
    if(dirty||writing)throw Error('Resolve unsaved changes before importing.');
    const payload=build(JSON.parse(JSON.stringify(getData())));
    try{return await save(payload,null,true)}catch(error){saveProblem(error);throw error}
  }
  async function pull(force=false){
    if(!session||writing||!loaded)return;
    if(dirty){if(force)await flushSave();return}
    const version=editVersion,reading=++pullRequest;
    try{
      const data=validateSnapshot(await rpc('door_read_v2'));
      if(version!==editVersion||reading!==pullRequest||dirty||writing)return;
      if(!equal(data,baseline)){baseline=data;applyData(data)}
      status('Saved','saved');
    }catch(error){saveProblem(error)}
  }
  async function init(options){
    getData=options.getData;applyData=options.applyData;
    const setMode=mode=>{
      for(const [key,id] of Object.entries({login:'loginForm',signup:'signupForm',forgot:'forgotPasswordForm',recovery:'newPasswordForm'}))el(id).hidden=key!==mode;
      el('loginModeBtn').classList.toggle('active',mode==='login');
      el('signupModeBtn').classList.toggle('active',mode==='signup');
      el('loginModeBtn').disabled=el('signupModeBtn').disabled=mode==='recovery';
      for(const id of ['loginError','signupError','signupSuccess','resetError','resetSuccess','newPasswordError'])el(id).textContent='';
    };
    const fragment=new URLSearchParams(location.hash.slice(1));
    const query=new URLSearchParams(location.search);
    let recoveryToken=fragment.get('type')==='recovery'?fragment.get('access_token'):null;
    const linkError=fragment.has('error_code')||query.has('error_code')||fragment.get('type')==='recovery';
    if(recoveryToken||linkError){
      history.replaceState(null,'',location.pathname);
      saveSession(null);
    }
    el('forgotPasswordBtn').onclick=()=>{setMode('forgot');el('resetEmail').value=el('loginEmail').value;el('resetEmail').focus()};
    el('resetBackBtn').onclick=()=>setMode('login');
    el('cancelRecoveryBtn').onclick=()=>{recoveryToken=null;el('newPasswordForm').reset();setMode('login')};
    el('forgotPasswordForm').addEventListener('submit',async event=>{
      event.preventDefault();
      const button=event.submitter;
      const email=el('resetEmail').value.trim().toLowerCase();
      const redirect=encodeURIComponent(location.origin+location.pathname);
      el('resetError').textContent=el('resetSuccess').textContent='';
      button.disabled=true;
      try{
        await request('/auth/v1/recover?redirect_to='+redirect,{method:'POST',authenticated:false,body:{email}});
        el('resetSuccess').textContent='If this account can receive a reset email, check your inbox for the link.';
      }catch(error){
        el('resetError').textContent=error.status===429?'Too many requests. Wait a few minutes before trying again.':'Could not send a reset link. Try again later or contact the tracker administrator.';
      }finally{button.disabled=false}
    });
    el('newPasswordForm').addEventListener('submit',async event=>{
      event.preventDefault();
      const button=event.submitter,password=el('newPassword').value;
      if(!recoveryToken)return;
      if(password.length<8||password!==el('newPasswordConfirm').value){el('newPasswordError').textContent='Use at least 8 characters and enter the same password twice.';return}
      button.disabled=el('cancelRecoveryBtn').disabled=true;
      el('newPasswordError').textContent='';
      try{
        await request('/auth/v1/user',{method:'PUT',authenticated:false,headers:{Authorization:'Bearer '+recoveryToken},body:{password}});
        recoveryToken=null;
        el('newPasswordForm').reset();
        setMode('login');
        showLogin('Password updated. Sign in with your new password.');
      }catch(error){
        el('newPasswordError').textContent=error.status===401||error.status===403?'This reset link is invalid or expired. Request a new one.':(error.message||'Could not update the password.');
      }finally{button.disabled=el('cancelRecoveryBtn').disabled=false}
    });
    el('loginModeBtn').onclick=()=>setMode('login');el('signupModeBtn').onclick=()=>setMode('signup');
    el('loginForm').addEventListener('submit',async event=>{event.preventDefault();const button=event.submitter;button.disabled=true;el('loginError').textContent='';try{await signIn(el('loginEmail').value.trim().toLowerCase(),el('loginPassword').value);location.reload()}catch(error){el('loginError').textContent=error.message;button.disabled=false}});
    el('signupForm').addEventListener('submit',async event=>{event.preventDefault();const email=el('signupEmail').value.trim().toLowerCase(),password=el('signupPassword').value,confirm=el('signupConfirm').value,button=event.submitter;el('signupError').textContent='';el('signupSuccess').textContent='';if(!/^[^@\s]+@aa\.com$/.test(email)){el('signupError').textContent='Use a valid @aa.com email address.';return}if(password!==confirm){el('signupError').textContent='The passwords do not match.';return}button.disabled=true;try{const data=await signUp(email,password);if(data?.access_token){saveSession(data);location.reload();return}el('signupSuccess').textContent='Account created. Check your @aa.com inbox and select the confirmation link, then return here to sign in.';el('signupPassword').value='';el('signupConfirm').value=''}catch(error){el('signupError').textContent=error.message}finally{button.disabled=false}});
    el('signOutBtn').onclick=()=>{saveSession(null);location.reload()};el('syncBtn').onclick=()=>pull(true);
    if(recoveryToken){setMode('recovery');showLogin();el('newPassword').focus();return false}
    if(linkError){setMode('login');showLogin('This email link is invalid or expired. Request a new link.');return false}
    if(!await ensureSession()){showLogin();return false}hideLogin();status('Syncing…');pollTimer=setInterval(()=>{if(!document.querySelector('.modal.show, #csmTransferDialog[open]'))pull(false)},30000);return true
  }
  function stop(){clearInterval(pollTimer);clearTimeout(saveTimer)}
  return{init,load,save,queueSave,pull,reportAction,saveImport,isReady:()=>loaded,isAuthenticated:()=>Boolean(session),showLogin,setStatus:status,stop};
})();
