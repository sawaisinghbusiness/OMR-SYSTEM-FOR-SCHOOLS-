import {mountScanner,stopScanner} from './scanner-ui.js';
import {desktopContext,activationScreen,workspaceScreen,mountFolderIntake} from './desktop-ui.js';
import {templateScreens,templateOptions} from './templates-ui.js';
import {homeScreen,editorScreen,evaluateScreen,reportsScreen,stopEvaluation,testsScreen} from './workflow-ui.js';
import {svg} from './icons.js';
const NAV_ICONS={home:'home',edit:'edit',evaluate:'evaluate',reports:'reports',students:'students',templates:'sheets',connection:'workspace',backup:'database',settings:'key'};
const PAGE_TITLES={home:'Home',edit:'Tests',tests:'Tests',test:'Tests',new:'Tests',evaluate:'Evaluate',reports:'Reports',students:'Students',templates:'OMR sheets',connection:'Workspace',backup:'Backup',settings:'Settings',scanner:'Scanner'};
document.querySelectorAll('[data-nav]').forEach(a=>{a.querySelector('.nav-ico').innerHTML=svg(NAV_ICONS[a.dataset.nav]||'file')});
{const toggle=document.querySelector('#navToggle');
 const apply=c=>{document.body.classList.toggle('nav-collapsed',c);toggle.innerHTML=svg(c?'expand':'collapse');toggle.setAttribute('aria-expanded',String(!c));toggle.setAttribute('aria-label',c?'Show menu':'Collapse menu')};
 let collapsed=false;try{collapsed=localStorage.getItem('omr-nav')==='collapsed'}catch{}
 apply(collapsed);toggle.onclick=()=>{collapsed=!collapsed;apply(collapsed);try{localStorage.setItem('omr-nav',collapsed?'collapsed':'open')}catch{}}}
const config={...window.OMR_CONFIG};
config.apiUrl=sessionStorage.getItem('omr-api')||config.apiUrl;
let keyPreviewUrl=null,uploadsInFlight=false;
let desktopToken='',token=sessionStorage.getItem('omr-session')||'',revision=0,poll=null,activeTest=null,imageUrl=null;
const main=document.querySelector('main'),dialog=document.querySelector('#sheetDialog');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const date=v=>new Date(v+'T12:00:00').toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'});
const money=v=>Number(v).toLocaleString('en-IN',{maximumFractionDigits:2});
const state=(label,status=label)=>`<span class="status" data-state="${esc(status)}">${esc(label)}<span class="status-dot"></span></span>`;
const kvTest=t=>t?.template_id==='KV-100-AD-8R-1';
const optionLabel=(t,v)=>v==null?'—':kvTest(t)?'ABCD'[v-1]||v:v;
const issueLabel=i=>({roll_unclear:'Roll number is unclear',test_code_unclear:kvTest(activeTest)?'CLASS is unclear':'Test number is unclear',set_unclear:kvTest(activeTest)?'SECTION is unclear':'Set code is unclear',test_code_mismatch:kvTest(activeTest)?'CLASS does not match this test':'Test number does not match',roll_not_found:'Roll not in this batch’s student list',duplicate_roll:'Another sheet has this roll',alignment_failed:'Sheet alignment failed',multiple:'Multiple options marked',faint:'Faint or unclear mark',no_key_for_set:'No saved key for this SECTION / set'}[i.type]||i.type)+(i.question?` · Q${i.question}`:'');

async function currentToken(){return window.OMR_GET_TOKEN?await window.OMR_GET_TOKEN():token}
async function api(path,options={}){
  const headers=new Headers(options.headers||{});headers.set('Authorization','Bearer '+(path.startsWith('/desktop/')&&!token?desktopToken:await currentToken()));
  if(options.body&&!(options.body instanceof FormData))headers.set('Content-Type','application/json');
  let response;
  try{response=await fetch(config.apiUrl+path,{...options,headers})}catch{throw Error('API is unreachable. Check the backend address and whether the server is running.')}
  if(!response.ok&&response.status===401&&config.desktop&&token&&!path.startsWith('/api/v1/login')){forgetSession();setTimeout(render)}
  if(!response.ok){let error;try{error=await response.json()}catch{}
    const detail=error?.detail;
    const failure=Error(Array.isArray(detail)?detail.map(x=>x.msg).join('; '):detail&&typeof detail==='object'?detail.message||'Request failed':detail||`Request failed (${response.status})`);failure.detail=detail;throw failure;
  }
  return options.blob?response.blob():response.json();
}
let toastTimer;
function toast(message,error=false){const el=document.querySelector('#notice');el.textContent=message;el.dataset.error=error;el.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.hidden=true,error?9000:4500)}
async function busy(form,action){const button=form.querySelector('[type=submit]');const old=button?.textContent;form.querySelector('.form-error')?.remove();if(button){button.disabled=true;button.textContent='Saving…'}try{await action()}catch(e){const error=document.createElement('p');error.className='error form-error';error.setAttribute('role','alert');error.textContent=e.message;form.append(error)}finally{if(button){button.disabled=false;button.textContent=old}}}
function skeleton(){return '<div class="panel" aria-label="Loading" aria-busy="true">'+Array.from({length:3},()=>'<div class="skeleton-row"><div class="skeleton" style="width:65%"></div></div>').join('')+'</div>'}
function heading(title,description,action=''){return `<div class="page-head"><div><h1>${title}</h1>${description?'<p>'+description+'</p>':''}</div>${action}</div>`}
function field(label,name,type='text',value='',extra=''){return `<div class="field"><label for="${name}">${label}</label><input id="${name}" name="${name}" type="${type}" value="${esc(value)}" ${extra}></div>`}
function triggerDownload(blob,filename){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
async function download(path,name){if(config.desktop&&window.pywebview){try{const r=await window.pywebview.api.save_download(path,name);if(r.error)throw Error(r.error);if(r.saved)toast('File saved')}catch(e){toast(e.message,true)}return}try{triggerDownload(await api(path,{blob:true}),name)}catch(e){toast(e.message,true)}}

function revealContent(element, offset=5, duration=170){
  if(!element || matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  element.animate([{opacity:.7,transform:'translateY('+offset+'px)'},{opacity:1,transform:'translateY(0)'}],
    {duration,easing:'cubic-bezier(.2,.7,.2,1)'});
}
let displayedRoute;
let pageMotion;
function animateNavigation(route){
  if(displayedRoute===route)return;
  const returning=displayedRoute?.startsWith('test/') && route==='tests';
  displayedRoute=route;
  pageMotion?.cancel();
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  pageMotion=main.animate([
    {opacity:0,transform:'translateY('+(returning?-4:6)+'px)'},
    {opacity:1,transform:'translateY(0)'}
  ],{duration:220,easing:'cubic-bezier(.2,.8,.2,1)'});
}

async function render(){
  if(config.desktop){try{const ctx=await desktopContext();desktopToken=ctx.desktopToken||ctx.token||'';config.apiUrl=ctx.apiUrl;sessionStorage.removeItem('omr-api')}catch(e){main.innerHTML='<div class=empty><h1>Opening your local workspace…</h1><p>'+esc(e.message)+'</p></div>';return}}
  const turn=++revision;if(keyPreviewUrl){URL.revokeObjectURL(keyPreviewUrl);keyPreviewUrl=null}clearInterval(poll);poll=null;
  {const [r,a,b]=location.hash.slice(1).split('/');
   if(r==='new'){location.replace('#edit/new'+(a==='kv'?':KV-100-AD-8R-1':a==='printed'?':BHASKAR-PRINTED-1':a==='t'&&b?':tpl-'+b:''));return}}
  const [route='home',id='',tab='setup']=location.hash.slice(1).split('/');
  if(route!=='evaluate')stopEvaluation();
  document.querySelector('#pageTitle').textContent=PAGE_TITLES[route]||'';document.querySelectorAll('.wf-modal').forEach(d=>d.close());
  document.querySelectorAll('[data-nav]').forEach(a=>a.classList.toggle('active',a.dataset.nav===(route==='test'||route==='new'||route==='tests'?'edit':route)));
  document.querySelector('#signOut').hidden=!token&&!window.OMR_GET_TOKEN;
  document.body.classList.remove('locked');
  if(config.desktop){const st=await api('/desktop/status');document.querySelector('#signOut').hidden=!token;if(!st.active){document.body.classList.add('locked');activationScreen(main,st,{api,esc,render,toast});return}
    if(!token){document.body.classList.add('locked');await desktopLogin();return}
    window.pywebview?.api?.set_session?.(token)}
  if(route==='connection'){if(config.desktop)await workspaceScreen(main,{api,esc,toast});else await localWorkspace();if(turn===revision)animateNavigation(location.hash.slice(1)||'tests');return}
  if(!token&&!window.OMR_GET_TOKEN){login();return}
  main.innerHTML=skeleton();
  try{
    await api('/api/v1/me');
    if(turn!==revision)return;
    const wf={api,esc,toast,download,config,current:()=>turn===revision};
    if(route==='home'||route==='')await homeScreen(main,wf);
    else if(route==='edit')await editorScreen(main,id,wf);
    else if(route==='evaluate')await evaluateScreen(main,id,wf);
    else if(route==='reports')await reportsScreen(main,id,wf);
    else if(route==='students')await students(turn);
    else if(route==='templates')await templateScreens(main,location.hash.slice(1).split('/'),{api,esc,heading,field,toast,busy,download,state,render,current:()=>turn===revision});
    else if(route==='new')await newTest(turn);
    else if(route==='test'&&id)await testPage(id,tab,turn);
    else if(route==='tests')await testsScreen(main,wf);
    else if(route==='settings')await settingsScreen();
    else if(route==='backup')await backupScreen(turn);
    else await homeScreen(main,wf);
    if(turn===revision)animateNavigation(location.hash.slice(1)||'home');
  }catch(e){if(turn===revision)main.innerHTML=heading('Could not open workspace','Your data has not been changed.')+`<div class="panel"><div class="panel-body"><p class="error" role="alert">${esc(e.message)}</p><div class="toolbar"><button id="retryPage">Try again</button><a class="button secondary" href="#connection">Check connection</a></div></div></div>`;document.querySelector('#retryPage')?.addEventListener('click',render)}
}

function login(){
  const local=config.authProvider==='local';
  main.innerHTML=`<div class="login-wrap"><div class="panel"><div class="panel-body"><img class="login-logo" src="assets/tubexh-logo.png" alt="TubeXH"><h1>OMR Reader <span class="subtle">by TubeXH</span></h1><form id="loginForm">${local?'<details><summary>Sign in with an access token</summary>'+field('Local admin token','localToken','password','','autocomplete="off"')+'</details>':field('Admin email','email','email','','required autocomplete="username"')+field('Password','password','password','','required autocomplete="current-password"')}<button type="submit">${local?'Open workspace':'Sign in'}</button></form></div></div></div>`;
  document.querySelector('#loginForm').onsubmit=e=>{e.preventDefault();busy(e.currentTarget,async()=>{
    const form=new FormData(e.target);
    if(local){token=form.get('localToken');if(!token){const response=await fetch(config.apiUrl+'/local-session');const result=await response.json();if(!response.ok)throw Error(result.detail||'Local trial is not available');token=result.token}}
    else{
      if(!config.supabasePublishableKey)throw Error('Add the public Supabase publishable key to config.js before signing in.');
      const response=await fetch(config.supabaseUrl+'/auth/v1/token?grant_type=password',{method:'POST',headers:{apikey:config.supabasePublishableKey,'Content-Type':'application/json'},body:JSON.stringify({email:form.get('email'),password:form.get('password')})});
      const data=await response.json();if(!response.ok)throw Error(data.msg||data.error_description||'Sign-in failed');token=data.access_token;
    }
    try{await api('/api/v1/me')}catch(error){token='';throw error}
    sessionStorage.setItem('omr-session',token);render();
  })};
}

function connection(){
  main.innerHTML=heading('Connection','Connect this interface to your OMR service.')+`<div class="panel" style="max-width:760px"><div class="panel-title"><h2>Service address</h2></div><div class="panel-body"><div class="hint">Database and storage credentials belong on the backend. Only the public API address is stored here.</div><form id="connectionForm">${field('Backend API URL','apiUrl','url',config.apiUrl,'required')}<div class="form-actions"><span class="subtle">Authentication: ${esc(config.authProvider)}</span><button type="submit">Save connection</button></div></form></div></div>`;
  document.querySelector('#connectionForm').onsubmit=e=>{e.preventDefault();const url=new URL(new FormData(e.target).get('apiUrl'));if(!['http:','https:'].includes(url.protocol))return;config.apiUrl=url.href.replace(/\/$/,'');sessionStorage.setItem('omr-api',config.apiUrl);token='';sessionStorage.removeItem('omr-session');location.hash='tests';render()};
}

async function tests(turn){
  const list=await api('/api/v1/tests');if(turn!==revision)return;
  main.innerHTML=heading('Tests','','<a class="button new-test-action" href="#new"><span aria-hidden="true">+</span> New test</a>')+`<div class="panel"><div class="panel-title"><h2>Test register <span class="subtle" style="font-size:12px;font-weight:400">${list.length} tests</span></h2><input type="search" class="search" id="testSearch" aria-label="Search tests" placeholder="Search tests or batches"></div><div id="testList"></div></div>`;
  const draw=()=>{
    const query=document.querySelector('#testSearch').value.toLowerCase();const filtered=list.filter(t=>(t.name+' '+t.batch).toLowerCase().includes(query));
    document.querySelector('#testList').innerHTML=!filtered.length?`<div class="empty"><h2>${list.length?'No matching tests':'Your first test starts here'}</h2><p>${list.length?'Try a different test name or batch.':'Create a test, save the answer key and upload the filled OMR sheets. Importing students is optional; it only adds names.'}</p><a class="button secondary" href="#new">New test</a></div>`:`<div class="table-scroll"><table><thead><tr><th>TEST / BATCH</th><th>DATE</th><th>PAPER</th><th>SHEETS</th><th>STATUS</th><th></th></tr></thead><tbody>${filtered.map(t=>`<tr><td><a class="test-name" href="#test/${t.id}/setup">${esc(t.name)}</a><small>${esc(t.batch)}</small></td><td>${date(t.date)}</td><td>${t.questions} questions<small>+${t.correct_marks} / −${t.negative_marks}</small></td><td>${t.sheets}<small>${t.roster.length} in roster</small></td><td>${t.unfinished_jobs?state('Processing','processing'):t.review?state(`${t.review} need review`,'review'):t.sheets?state('Ready','ready'):state(Object.keys(t.keys).length?'Key saved':'Setup','queued')}</td><td><a href="#test/${t.id}/setup" aria-label="Open ${esc(t.name)}">Open →</a></td></tr>`).join('')}</tbody></table></div>`;
  };draw();document.querySelector('#testSearch').oninput=draw;
}

// The student with the biggest numeric roll number, and the roll that would come next (zero padding kept).
function highestRoll(list){let best=null,bestValue=-1n;for(const s of list){if(!/^\d+$/.test(s.roll))continue;const v=BigInt(s.roll);if(v>bestValue){bestValue=v;best=s}}return best}
function nextRoll(roll){const next=(BigInt(roll)+1n).toString();return next.padStart(roll.length,'0')}

async function backupScreen(turn){
  const desktop=config.desktop&&window.pywebview;
  const [students,tests]=await Promise.all([api('/api/v1/students'),api('/api/v1/tests')]);if(turn!==revision)return;
  main.innerHTML=heading('Backup','Keep a copy of everything, or move all your data to another computer.')+
  `<div class="backup-grid">
    <section class="panel backup-card export"><div class="backup-icon">${svg('download')}</div><h2>Export backup</h2><p>Saves one <b>.omrbackup</b> file with all tests, answer keys, students, results, corrections, OMR sheet designs and the scanned sheets they use.</p>
      <ul class="backup-facts"><li><b>${tests.length}</b> test${tests.length===1?'':'s'}</li><li><b>${students.length}</b> student${students.length===1?'':'s'}</li></ul>
      <button type="button" id="exportBackup" ${desktop?'':'disabled'}>${svg('download')}Export backup</button><p class="subtle" id="exportState" role="status"></p></section>
    <section class="panel backup-card import"><div class="backup-icon">${svg('upload')}</div><h2>Import backup</h2><p>Choose a <b>.omrbackup</b> file made by OMR Reader. All its data comes in and <b>replaces</b> the data on this computer.</p>
      <ul class="backup-notes"><li>The data on this computer now is kept in a safe copy first.</li><li>Your login and activation on this computer stay the same.</li></ul>
      <button type="button" class="secondary" id="importBackup" ${desktop?'':'disabled'}>${svg('upload')}Import backup</button><p class="subtle" id="importState" role="status"></p></section>
  </div>
  <section class="panel backup-tips"><div class="panel-body"><h3>Good habits</h3><p class="subtle">Export after every test and keep the file on a pen drive or Google Drive too. To use OMR Reader on a new computer: install and activate it there, then Import the latest backup. The file has student details, so share it only with people you trust.</p>${desktop?'':'<p class="error">Backup works in the OMR Reader desktop app.</p>'}</div></section>`;
  if(!desktop)return;
  document.querySelector('#exportBackup').onclick=async e=>{const b=e.currentTarget,out=document.querySelector('#exportState');b.disabled=true;out.textContent='Preparing backup…';try{const r=await window.pywebview.api.save_backup();if(r.error)throw Error(r.error);out.textContent=r.saved?'Saved to '+r.path:'';if(r.saved)toast('Backup saved')}catch(error){out.textContent=error.message}finally{b.disabled=false}};
  document.querySelector('#importBackup').onclick=async e=>{const b=e.currentTarget,out=document.querySelector('#importState');
    if(!confirm('Import a backup?\n\nAll tests, students and results on this computer will be replaced by the ones in the backup. The current data is kept in a safe copy first.'))return;
    b.disabled=true;out.textContent='Choose the backup file…';
    try{const r=await window.pywebview.api.import_backup();if(r.error)throw Error(r.error);if(r.cancelled){out.textContent='';return}
      toast(`Backup imported: ${r.tests} tests, ${r.students} students`);out.textContent=`Imported ${r.name}. Earlier data kept in ${r.previous}`;setTimeout(render,900)}
    catch(error){out.textContent=error.message;toast(error.message,true)}finally{b.disabled=false}};
}

async function students(turn){
  const list=await api('/api/v1/students');if(turn!==revision)return;
  const batches=[...new Set(list.map(s=>s.batch))].sort((a,b)=>a.localeCompare(b));
  const counts=Object.fromEntries(batches.map(b=>[b,list.filter(s=>s.batch===b).length]));
  let remembered='';try{remembered=sessionStorage.getItem('omr-student-batch')||''}catch{}
  let current=batches.includes(remembered)||remembered==='__all'?remembered:batches[0]||'';
  const top=highestRoll(list);
  main.innerHTML=heading('Students','')+
  `<div class="roll-strip" aria-label="Student summary"><div class="roll-tile roll-main"><span>Highest roll number</span><strong>${top?esc(top.roll):'—'}</strong><small>${top?`Next new student: <b>${esc(nextRoll(top.roll))}</b> · ${esc(top.name||'no name')}, ${esc(top.batch)}`:'Add your first student below'}</small></div><div class="roll-tile"><span>Students</span><strong>${list.length}</strong><small>in all batches</small></div><div class="roll-tile"><span>Batches</span><strong>${batches.length}</strong><small>${batches.length?esc(batches.slice(0,3).join(', '))+(batches.length>3?'…':''):'none yet'}</small></div></div>`+
  `<section class="panel add-students"><div class="panel-title"><h2>Add students</h2><a href="#" id="csvFormat" class="subtle-link">Download CSV format</a></div>
    <div class="panel-body">
      <div class="add-top">
        <div class="field"><label for="importBatch">Batch name</label><div class="combo"><input id="importBatch" name="batch" required maxlength="100" autocomplete="off" placeholder="e.g. KV 10 A Science" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="importBatchList"><span class="combo-chevron" aria-hidden="true"></span><ul class="combo-list" id="importBatchList" role="listbox" hidden></ul></div></div>
        <div class="field"><span class="field-label">How</span><div class="seg" role="group" aria-label="How to add students"><button type="button" data-mode="type" aria-pressed="true">Type in</button><button type="button" data-mode="file" aria-pressed="false">Upload CSV or Excel</button></div></div>
      </div>
      <form id="studentManual" novalidate>
        <div class="manual-grid"><div class="manual-head"><span>#</span><span>Roll number</span><span>Name</span><span>Father’s name</span><span>Mobile</span><span></span></div><div id="manualRows"></div></div>
        <p class="subtle manual-tip">Only the roll number is required. Enter moves to the next box. To add many at once, copy the columns (roll, name, father’s name, mobile) from Excel and paste them into the first box.</p>
        <div class="form-actions"><button type="button" class="quiet" id="manualAdd">Add another row</button><button type="submit" id="manualSave">Save students</button></div>
      </form>
      <form id="studentImport" novalidate hidden>
        <div class="field"><label for="importFile">Student file</label><input id="importFile" type="file" name="file" accept=".csv,.xlsx,.txt,.tsv"><small>CSV or Excel (.xlsx). A roll number column is enough; name, father’s name and mobile are optional. Headings like “Roll No”, “Student Name”, “Father Name” and “Mobile No” work, Hindi names too.</small></div>
        <div id="importPreview" role="status"></div>
        <div class="form-actions"><span></span><button type="submit">Import into batch</button></div>
      </form>
    </div></section>
  <section class="panel"><div class="panel-title register-title"><div class="register-pick">${batches.length?`<label for="batchSelect" class="visually-hidden">Batch</label><select id="batchSelect"><option value="__all" ${current==='__all'?'selected':''}>All students · ${list.length}</option>${batches.map(b=>`<option value="${esc(b)}" ${b===current?'selected':''}>${esc(b)} · ${counts[b]} student${counts[b]===1?'':'s'}</option>`).join('')}</select>`:'<h2>Student register</h2>'}</div><div class="register-tools"><input type="search" id="studentSearch" class="search" placeholder="Search roll, name or mobile" aria-label="Search students">${batches.length?`<button type="button" class="secondary" id="studentPdf">${svg('download')}Download PDF</button>`:''}</div></div><p class="batch-top subtle" id="batchTop"></p><div id="studentRows"></div></section>`;
  function draw(){
    const all=current==='__all',q=document.querySelector('#studentSearch').value.toLowerCase(),rows=list.filter(s=>(all||s.batch===current)&&(s.roll+' '+s.name+' '+(s.father||'')+' '+(s.mobile||'')).toLowerCase().includes(q));
    const inBatch=highestRoll(all?list:list.filter(s=>s.batch===current)),pdf=document.querySelector('#studentPdf');
    document.querySelector('#batchTop').innerHTML=inBatch?`Highest roll in ${all?'all batches':esc(current)}: <b>${esc(inBatch.roll)}</b> · next <b>${esc(nextRoll(inBatch.roll))}</b>`:'';
    if(pdf)pdf.title=all?'All students as a PDF':'Students of '+current+' as a PDF';
    document.querySelector('#studentRows').innerHTML=!batches.length?'<div class="empty"><h3>No students yet</h3><p>Type them in above or upload a CSV or Excel file. Names then show in results.</p></div>':rows.length?`<div class="table-scroll"><table class="student-table"><thead><tr><th>ROLL NUMBER</th><th>NAME</th><th>FATHER’S NAME</th><th>MOBILE</th>${all?'<th>BATCH</th>':''}<th><span class="visually-hidden">Actions</span></th></tr></thead><tbody>${rows.map(s=>`<tr data-id="${s.id}"><td>${esc(s.roll)}</td><td>${s.name?esc(s.name):'<span class="subtle">—</span>'}</td><td>${s.father?esc(s.father):'<span class="subtle">—</span>'}</td><td>${s.mobile?esc(s.mobile):'<span class="subtle">—</span>'}</td>${all?`<td class="batch-cell">${esc(s.batch)}</td>`:''}<td class="row-actions"><button type="button" class="quiet edit-student">Edit</button><button type="button" class="quiet remove-student">Remove</button></td></tr>`).join('')}</tbody></table></div>`:'<div class="empty"><h3>No matching students</h3><p>Try another roll number or name.</p></div>';
  }
  draw();document.querySelector('#studentSearch').oninput=draw;
  document.querySelector('#studentPdf')?.addEventListener('click',async e=>{const b=e.currentTarget;b.disabled=true;try{const all=current==='__all';await download('/api/v1/students.pdf'+(all?'':'?batch='+encodeURIComponent(current)),'Students-'+((all?'All students':current).replace(/[^A-Za-z0-9]+/g,'-').replace(/^-|-$/g,'')||'students')+'.pdf')}finally{b.disabled=false}});
  // Edit a row in place; existing tests keep the roster they were created with.
  document.querySelector('#studentRows').addEventListener('click',async e=>{
    const row=e.target.closest('tr[data-id]');if(!row)return;const student=list.find(x=>x.id===row.dataset.id);
    if(e.target.closest('.remove-student')){
      if(!confirm(`Remove ${student.name||'roll '+student.roll} from ${student.batch}? Tests already created keep their results.`))return;
      try{await api(`/api/v1/students/${student.id}/remove`,{method:'POST'});toast('Student removed');render()}catch(err){toast(err.message,true)}return}
    if(e.target.closest('.cancel-student')){draw();return}
    if(e.target.closest('.save-student')){
      const button=e.target.closest('.save-student');button.disabled=true;
      try{const saved=await api(`/api/v1/students/${student.id}`,{method:'PATCH',body:JSON.stringify({roll:row.querySelector('[name=roll]').value.trim(),name:row.querySelector('[name=name]').value.trim(),father:row.querySelector('[name=father]').value.trim(),mobile:row.querySelector('[name=mobile]').value.trim(),batch:row.querySelector('[name=batch]').value})});
        try{sessionStorage.setItem('omr-student-batch',saved.batch)}catch{}toast('Student updated');render()}
      catch(err){button.disabled=false;row.querySelector('.row-error').textContent=err.message}return}
    if(e.target.closest('.edit-student')){
      row.classList.add('editing');
      row.innerHTML=`<td><input name="roll" value="${esc(student.roll)}" inputmode="numeric" maxlength="8" aria-label="Roll number"></td><td><input name="name" value="${esc(student.name)}" maxlength="100" placeholder="Name" aria-label="Name"><select name="batch" aria-label="Batch">${batches.map(b=>`<option ${b===student.batch?'selected':''}>${esc(b)}</option>`).join('')}</select><small class="row-error error-text" role="alert"></small></td><td><input name="father" value="${esc(student.father||'')}" maxlength="100" placeholder="Father’s name" aria-label="Father’s name"></td><td><input name="mobile" value="${esc(student.mobile||'')}" maxlength="15" inputmode="tel" placeholder="Mobile" aria-label="Mobile"></td>${current==='__all'?'<td></td>':''}<td class="row-actions"><button type="button" class="save-student">Save</button><button type="button" class="quiet cancel-student">Cancel</button></td>`;
      row.querySelector('[name=name]').focus()}
  });
  document.querySelector('#batchSelect')?.addEventListener('change',e=>{current=e.target.value;try{sessionStorage.setItem('omr-student-batch',current)}catch{}document.querySelector('#studentSearch').value='';draw()});
  const batchInput=document.querySelector('#importBatch');
  mountBatchCombo(batchInput,batches.map(name=>{const people=list.filter(s=>s.batch===name);return {name,count:people.length,digits:[...new Set(people.map(s=>s.roll.length))]}}),()=>{},'importBatchOpt');
  document.querySelector('#csvFormat').onclick=e=>{e.preventDefault();if(config.desktop){download('/api/v1/students/format.csv','students-format.csv');return}triggerDownload(new Blob(['\ufeffroll_number,name,father_name,mobile\r\n11159347,Asha Sharma,Ramesh Sharma,9876543210\r\n11159348,,,\r\n'],{type:'text/csv'}),'students-format.csv')};
  const batchName=()=>{const b=batchInput.value.trim().replace(/\s+/g,' ');if(!b){batchInput.focus();throw Error('Enter the batch name first.')}return b};
  const done=(result,batch)=>{try{sessionStorage.setItem('omr-student-batch',result.batch||batch)}catch{}toast(`${result.batch||batch}: ${result.added} added${result.updated?`, ${result.updated} updated`:''}${result.mobile_skipped?` · ${result.mobile_skipped} mobile number${result.mobile_skipped===1?'':'s'} left blank`:''}`);render()};
  // Two ways in: type rows by hand, or upload a file.
  let mode='type';try{mode=sessionStorage.getItem('omr-add-mode')||'type'}catch{}
  const setMode=m=>{mode=m;document.querySelectorAll('.add-students .seg button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.mode===m));document.querySelector('#studentManual').hidden=m!=='type';document.querySelector('#studentImport').hidden=m!=='file';try{sessionStorage.setItem('omr-add-mode',m)}catch{}};
  document.querySelector('.add-students .seg').onclick=e=>{const b=e.target.closest('[data-mode]');if(b)setMode(b.dataset.mode)};setMode(mode);
  // Typed rows.
  const blankRow=()=>({roll:'',name:'',father:'',mobile:''});let typed=[blankRow(),blankRow(),blankRow()];
  const rowsBox=document.querySelector('#manualRows'),saveButton=document.querySelector('#manualSave');
  let notes={};
  function problems(){
    const out={},seen={};
    notes={};
    typed.forEach((r,i)=>{if(!r.roll&&!r.name&&!r.father&&!r.mobile)return;const m=r.mobile.replace(/[\s\-()]/g,'');if(m&&!/^(\+?91)?0?\d{10}$/.test(m))notes[i]='Mobile is not 10 digits; it will be left blank (mobile is optional)';if(!r.roll)out[i]='Enter the roll number';else if(!/^\d{4,8}$/.test(r.roll))out[i]='4 to 8 digits';else if(r.roll in seen)out[i]=`Same as row ${seen[r.roll]+1}`;else seen[r.roll]=i});
    return out;
  }
  function count(){const n=typed.filter(r=>r.roll).length;saveButton.textContent=n?`Save ${n} student${n===1?'':'s'}`:'Save students'}
  function drawTyped(focus){
    rowsBox.innerHTML=typed.map((r,i)=>`<div class="manual-row" data-i="${i}"><span class="manual-n">${i+1}</span><input class="m-roll" value="${esc(r.roll)}" inputmode="numeric" maxlength="8" placeholder="e.g. 10001" aria-label="Row ${i+1} roll number"><input class="m-name" value="${esc(r.name)}" maxlength="100" placeholder="Student name" aria-label="Row ${i+1} name"><input class="m-father" value="${esc(r.father)}" maxlength="100" placeholder="Father’s name" aria-label="Row ${i+1} father’s name"><input class="m-mobile" value="${esc(r.mobile)}" maxlength="15" inputmode="tel" placeholder="10-digit mobile" aria-label="Row ${i+1} mobile"><button type="button" class="quiet m-del" aria-label="Remove row ${i+1}">${svg('x')}</button><small class="m-err error-text"></small></div>`).join('');
    count();if(focus)rowsBox.querySelector(`[data-i="${focus[0]}"] .${focus[1]}`)?.focus();
  }
  function showProblems(){const p=problems();rowsBox.querySelectorAll('.manual-row').forEach(el=>{const m=p[el.dataset.i]||notes[el.dataset.i]||'';const err=el.querySelector('.m-err');err.textContent=m;err.classList.toggle('soft',!p[el.dataset.i]&&!!m);el.classList.toggle('bad',!!p[el.dataset.i])});return p}
  drawTyped();
  rowsBox.addEventListener('input',e=>{const el=e.target.closest('.manual-row');if(!el)return;const r=typed[el.dataset.i];if(e.target.classList.contains('m-roll')){e.target.value=e.target.value.replace(/\D/g,'');r.roll=e.target.value}else if(e.target.classList.contains('m-mobile')){e.target.value=e.target.value.replace(/[^\d+\s-]/g,'');r.mobile=e.target.value}else if(e.target.classList.contains('m-father'))r.father=e.target.value;else r.name=e.target.value;count();if(el.classList.contains('bad'))showProblems()});
  rowsBox.addEventListener('focusout',e=>{if(e.relatedTarget?.closest?.('button'))return;/* a message now would move the button being clicked */if(e.target.matches('.m-roll,.m-mobile'))showProblems()});
  rowsBox.addEventListener('click',e=>{const b=e.target.closest('.m-del');if(!b)return;typed.splice(Number(b.closest('.manual-row').dataset.i),1);if(!typed.length)typed.push(blankRow());drawTyped();showProblems()});
  rowsBox.addEventListener('keydown',e=>{
    if(e.key!=='Enter')return;e.preventDefault();const i=Number(e.target.closest('.manual-row').dataset.i);
    const order=['m-roll','m-name','m-father','m-mobile'],at=order.findIndex(c=>e.target.classList.contains(c));
    if(at<order.length-1){e.target.closest('.manual-row').querySelector('.'+order[at+1]).focus();return}
    if(i===typed.length-1)typed.push(blankRow());drawTyped([i+1,'m-roll']);
  });
  // Paste two columns from Excel or Sheets: one student per line.
  rowsBox.addEventListener('paste',e=>{
    const text=(e.clipboardData||window.clipboardData).getData('text');if(!/[\r\n\t]/.test(text.trim()))return;
    e.preventDefault();const start=Number(e.target.closest('.manual-row').dataset.i);
    const lines=text.split(/\r?\n/).map(l=>l.split(/\t|,|;/).map(c=>c.trim())).filter(c=>c.some(Boolean));
    const got=lines.map(c=>{const ri=c.findIndex(x=>/^\d{4,8}(\.0+)?$/.test(x));if(ri<0)return null;const rest=c.filter((x,j)=>j!==ri),words=rest.filter(x=>/[^\d\s.+()-]/.test(x)),phone=rest.find(x=>/^[+\d\s()-]{10,}$/.test(x)&&x.replace(/\D/g,'').length>=10)||'';return {roll:c[ri].replace(/\.0+$/,''),name:words[0]||'',father:words[1]||'',mobile:phone.replace(/\.0+$/,'')}}).filter(Boolean);
    if(!got.length){toast('No roll numbers found in what you pasted',true);return}
    typed.splice(start,got.length,...got);typed=typed.filter((r,i)=>r.roll||r.name||r.father||r.mobile||i===typed.length-1);if(typed.at(-1).roll)typed.push(blankRow());
    drawTyped([typed.length-1,'m-roll']);showProblems();toast(`${got.length} students pasted`);
  });
  document.querySelector('#manualAdd').onclick=()=>{typed.push(blankRow());drawTyped([typed.length-1,'m-roll'])};
  document.querySelector('#studentManual').onsubmit=e=>{e.preventDefault();busy(e.currentTarget,async()=>{
    const batch=batchName();const p=showProblems();if(Object.keys(p).length)throw Error('Fix the highlighted rows first.');
    const students=typed.filter(r=>r.roll).map(r=>({roll:r.roll,name:r.name.trim(),father:r.father.trim(),mobile:r.mobile.trim()}));if(!students.length)throw Error('Enter at least one roll number.');
    done(await api('/api/v1/students',{method:'POST',body:JSON.stringify({batch,students})}),batch);
  })};
  // A file is read on the computer first, so mistakes show before anything is saved.
  const fileInput=document.querySelector('#importFile'),preview=document.querySelector('#importPreview');let checked=null;
  fileInput.onchange=async()=>{
    checked=null;preview.innerHTML='';const file=fileInput.files[0];if(!file)return;
    preview.innerHTML='<p class="subtle">Reading the file…</p>';
    try{
      const data=new FormData();data.append('file',file);const r=await api('/api/v1/students/import/preview',{method:'POST',body:data});checked=r;
      preview.innerHTML=`<div class="import-preview" data-ok="${!r.problem_count}"><p><strong>${r.count} students</strong> in ${esc(file.name)} · ${r.digits.join('/')}-digit rolls${r.without_names?` · ${r.without_names} without names`:''}<br><small class="subtle">Roll numbers from “${esc(r.columns.roll)}”${r.columns.name?`, names from “${esc(r.columns.name)}”`:', no name column found'}${r.columns.father?`, father’s names from “${esc(r.columns.father)}”`:''}${r.columns.mobile?`, mobiles from “${esc(r.columns.mobile)}”`:''}</small></p>${r.problem_count?`<ul class="error-text import-problems">${r.problems.map(x=>`<li>${esc(x)}</li>`).join('')}${r.problem_count>r.problems.length?`<li>and ${r.problem_count-r.problems.length} more</li>`:''}</ul>`:''}<div class="table-scroll"><table><thead><tr><th>ROLL NUMBER</th><th>NAME</th>${r.columns.father?'<th>FATHER’S NAME</th>':''}${r.columns.mobile?'<th>MOBILE</th>':''}</tr></thead><tbody>${r.rows.slice(0,4).map(x=>`<tr><td>${esc(x.roll)}</td><td>${x.name?esc(x.name):'<span class="subtle">—</span>'}</td>${r.columns.father?`<td>${x.father?esc(x.father):'<span class="subtle">—</span>'}</td>`:''}${r.columns.mobile?`<td>${x.mobile?esc(x.mobile):'<span class="subtle">—</span>'}</td>`:''}</tr>`).join('')}</tbody></table></div>${r.count>4?`<small class="subtle">and ${r.count-4} more</small>`:''}</div>`;
    }catch(err){preview.innerHTML=`<div class="import-preview" data-ok="false"><p class="error-text">${esc(err.message)}</p></div>`}
    revealContent(preview);
  };
  document.querySelector('#studentImport').onsubmit=e=>{e.preventDefault();busy(e.currentTarget,async()=>{
    const batch=batchName();
    if(!fileInput.files[0])throw Error('Choose the student file.');
    if(checked&&checked.problem_count)throw Error('Fix the problems shown in the file first.');
    const data=new FormData();data.append('batch',batch);data.append('file',fileInput.files[0]);
    done(await api('/api/v1/students/import',{method:'POST',body:data}),batch);
  })};
}

async function newTest(turn){
  const [roster,sheetTemplates]=await Promise.all([api('/api/v1/students'),api('/api/v1/sheet-templates').catch(()=>[])]);if(turn!==revision)return;const batches=[...new Set(roster.map(s=>s.batch))];
  const now=new Date(),today=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
  main.innerHTML='<a href="#tests" class="breadcrumb">All tests</a>'+heading('Create a test','')+`<form id="newTestForm" class="test-builder"><div class="panel"><section class="panel-body form-section"><h2>Test details</h2>${!batches.length?'<div class="hint">No student list needed. Type any batch name; results will use the roll numbers read from the OMR sheets. <a href="#students">Import students</a> only if you want names.</div>':''}<div class="form-grid">${field('Test name','name','text','','required maxlength="150" placeholder="Hindi · weekly practice 01"')}${field('Test date','date','date',today,'required')}<div class="field"><label for="batch">Student list <span class="subtle">(optional)</span></label><div class="combo"><input id="batch" name="batch" autocomplete="off" placeholder="Optional · leave empty to use roll numbers" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="batchList"><span class="combo-chevron" aria-hidden="true"></span><ul class="combo-list" id="batchList" role="listbox" hidden></ul></div></div>${field('Test number · T.NO.','test_code','text','01','required pattern="[0-9]{2}" maxlength="2" inputmode="numeric"')}</div></section><section class="panel-body form-section"><h2>Sheet format</h2><div class="field"><label for="template_id">Paper template</label><select id="template_id" name="template_id"><option value="BC-OMR-1">Generated Bhaskar OMR</option>${templateOptions(sheetTemplates)?'<optgroup label="Your printable templates">'+templateOptions(sheetTemplates)+'</optgroup>':''}<option value="KV-100-AD-8R-1">KV printed sheet</option><option value="BHASKAR-PRINTED-1">Printed Bhaskar sheet (round markers)</option></select><p id="formatNotice" class="subtle"></p></div><div class="form-grid"><div class="field"><label for="template_questions">Printed questions</label><select id="template_questions" name="template_questions"><option value="100">100 questions</option><option value="50">50 questions</option><option value="120">120 questions</option></select></div>${field('Questions to score','questions','number',100,'required min="1" max="100" step="1"')}<div class="field"><label for="options">Options per question</label><select id="options" name="options"><option value="5">1 / 2 / 3 / 4 / 5</option><option value="4">1 / 2 / 3 / 4</option></select></div><div class="field"><label for="roll_digits">Roll number digits</label><select id="roll_digits" name="roll_digits"><option value="5">5 digits</option><option value="4">4 digits</option><option value="6">6 digits</option><option value="8">8 digits · KV format</option></select></div></div></section><section class="panel-body form-section"><h2>Marking rules</h2><div class="field"><label for="roster_mode">Student matching</label><select name="roster_mode" id="roster_mode"><option value="required">Match rolls to imported students</option><option value="roll_only">Evaluate by roll number · names not available</option></select></div><div class="form-grid">${field('Correct answer','correct_marks','number',2,'required min="0.0001" max="100" step="0.0001"')}${field('Wrong answer deduction','negative_marks','number',.5,'required min="0" max="100" step="0.0001"')}<div class="field"><label for="fifth_policy">Option 5 means</label><select name="fifth_policy" id="fifth_policy"><option value="answer">A regular answer</option><option value="unattempted">Explicitly not attempted</option></select></div>${field('Empty answer deduction','blank_penalty','number',0,'required min="0" max="100" step="0.0001"')}</div><div class="form-actions"><a class="button secondary" href="#tests">Cancel</a><button type="submit" >Save test & add key</button></div></section></div><aside class="paper-summary panel"><div class="panel-title"><h2>Paper summary</h2></div><div class="panel-body"><dl id="paperSummary"></dl></div></aside></form>`;
  const form=document.querySelector('#newTestForm');
  const batchField=form.elements.batch;
  const matching=form.elements.roster_mode;
  const normalizeBatch=value=>value.trim().replace(/\s+/g,' ').toLowerCase();
  mountBatchCombo(batchField,batches.map(name=>{const people=roster.filter(s=>s.batch===name),digits=[...new Set(people.map(s=>s.roll.length))];return {name,count:people.length,digits}}),()=>batchField.dispatchEvent(new Event('change',{bubbles:true})));
  function resolveBatch(){
    const matches=batches.filter(name=>normalizeBatch(name)===normalizeBatch(batchField.value));
    if(matches.length===1)batchField.value=matches[0];
    const exists=batches.includes(batchField.value);
    // No imported students for this batch: evaluate straight from the OMR roll numbers.
    if(!exists)matching.value='roll_only';
    matching.setCustomValidity('');
  }
  batchField.addEventListener('change',resolveBatch);
  matching.addEventListener('change',resolveBatch);
  form.addEventListener('input',resolveBatchOnMode);
  function resolveBatchOnMode(event){if(event.target===matching)resolveBatch()}
  setupTestSteps(form);
  const formatSelect=document.querySelector('#template_id');
  const capacitySelect=document.querySelector('#template_questions'),standardCapacity=capacitySelect.innerHTML;
  const applyTemplate=()=>{
    const tpl=sheetTemplates.find(x=>'tpl:'+x.id===formatSelect.value);
    if(!tpl)return
    capacitySelect.innerHTML=`<option value="${tpl.questions}">Template · ${tpl.questions} printed questions</option>`;capacitySelect.dataset.tpl=tpl.id;
    document.querySelector('#options').value=String(tpl.options);document.querySelector('#roll_digits').value=String(tpl.roll_digits);
    const q=document.querySelector('#questions');q.value=Math.min(Number(q.value),tpl.questions);
    formatNotice.textContent=tpl.sets_enabled?'Uses paper sets A–D.':'Uses one answer key.';
  };
  const layoutFields=[capacitySelect,form.elements.options,form.elements.roll_digits];
  const codeField=form.elements.test_code.closest('.field');
  const formatFields=capacitySelect.closest('.form-grid');
  const formatNotice=document.querySelector('#formatNotice');
  formatFields.append(codeField);
  formatSelect.onchange=()=>{
    if(capacitySelect.dataset.tpl){
      capacitySelect.innerHTML=standardCapacity;
      delete capacitySelect.dataset.tpl;
    }
    const kv=formatSelect.value==='KV-100-AD-8R-1';
    const custom=formatSelect.value.startsWith('tpl:');
    const printed=formatSelect.value==='BHASKAR-PRINTED-1';
    if(kv){
      capacitySelect.value='100';
      form.elements.options.value='4';
      form.elements.roll_digits.value='8';
      if(form.dataset.paper!=='kv')form.elements.test_code.value='10';
    }else if(form.dataset.paper==='kv'){
      form.elements.roll_digits.value='5';
      form.elements.options.value='5';
      form.elements.test_code.value='01';
    }
    if(printed){capacitySelect.value='100';form.elements.options.value='5';form.elements.roll_digits.value='5';if(form.elements.fifth_policy)form.elements.fifth_policy.value='unattempted'}
    form.dataset.paper=kv?'kv':custom?'custom':printed?'printed':'generated';
    for(const input of layoutFields)input.closest('.field').hidden=kv||custom||printed;
    codeField.querySelector('label').textContent=kv?'Printed class':'Test number (T.NO.)';
    formatNotice.textContent=kv?'The marked SECTION selects the answer key.':printed?'100 printed questions · options 1–5 · 5-digit roll. Option 5 is set to “not attempted” in Marking rules.':'';
    applyTemplate();
    const questions=form.elements.questions;
    questions.value=Math.min(Number(questions.value),Number(capacitySelect.value));
    update();
    if(form.dataset.step==='1'){
      revealContent(formatFields,3);
      revealContent(formatNotice,3);
    }
  };
  const requestedFormat=Number(location.hash.split('/')[1]);if([50,100,120].includes(requestedFormat)){document.querySelector('#template_questions').value=requestedFormat;document.querySelector('#questions').value=requestedFormat}
  const update=()=>{
    const fields=new FormData(form);
    const capacity=Number(fields.get('template_questions'));
    const questions=form.elements.questions;
    questions.max=capacity;
    form.elements.fifth_policy.closest('.field').hidden=fields.get('options')!=='5';
    const summary=document.querySelector('#paperSummary');
    const facts=[
      ['Printed questions',capacity],
      ['Answer choices',formatSelect.value==='KV-100-AD-8R-1'?'A–D':fields.get('options')],
      ['Roll digits',fields.get('roll_digits')],
      ['Maximum marks',money(Number(questions.value)*Number(fields.get('correct_marks')))]
    ];
    const markup=facts.map(([label,value])=>'<div><dt>'+label+'</dt><dd>'+esc(String(value))+'</dd></div>').join('');
    if(summary.innerHTML!==markup)summary.innerHTML=markup;
  };
  form.oninput=update;
  capacitySelect.onchange=()=>{
    form.elements.questions.value=Math.min(Number(form.elements.questions.value),Number(capacitySelect.value));
    update();
  };
  update();
  const fromTemplate=location.hash.match(/^#new\/t\/([a-f0-9-]{36})$/);
  if(fromTemplate&&sheetTemplates.some(x=>x.id===fromTemplate[1]&&!x.is_default)){formatSelect.value='tpl:'+fromTemplate[1];formatSelect.onchange();update()}
  if(location.hash==='#new/printed'){formatSelect.value='BHASKAR-PRINTED-1';formatSelect.onchange()}
  if(location.hash==='#new/kv'){
    const compatible=batches.filter(batch=>roster.filter(student=>student.batch===batch).every(student=>/^\d{8}$/.test(student.roll)));
    if(compatible.length===1)batchField.value=compatible[0];
    resolveBatch();
    formatSelect.value='KV-100-AD-8R-1';formatSelect.onchange();update()}
  form.onsubmit=e=>{e.preventDefault();if(form.dataset.step!=='3'){form.querySelector('#wizardNext').click();return}busy(form,async()=>{const data=Object.fromEntries(new FormData(form));if(String(data.template_id).startsWith('tpl:')){data.sheet_template_id=data.template_id.slice(4);data.template_id='BC-OMR-1'}if(!String(data.batch||'').trim())data.batch='Roll numbers only';data.allow_unregistered=data.roster_mode==='roll_only'||!batches.includes(data.batch);delete data.roster_mode;for(const key of ['questions','template_questions','options','roll_digits','correct_marks','negative_marks','blank_penalty'])data[key]=Number(data[key]);const t=await api('/api/v1/tests',{method:'POST',body:JSON.stringify(data)});location.hash=`test/${t.id}/key`;toast('Test saved. Check the answer key before evaluating scans.')})};
}

async function testPage(id,tab,turn){
  const test=await api('/api/v1/tests/'+id);if(turn!==revision)return;activeTest=test;
  if(!flowOpen(test,tab)){const next=FLOW.find(([k])=>!flowDone(test)[k])[0];toast(FLOW_HINT[tab]||'Finish the earlier step first.');location.replace(`#test/${id}/${next}`);return}
  const tabs=[['setup','Overview'],['key','Answer key'],['upload','Evaluate scans'],['review','Review queue'],['results','Results']];
  main.innerHTML='<a href="#tests" class="breadcrumb">Test register</a>'+heading(esc(test.name),`${esc(test.batch)} · ${date(test.date)} · Test ${esc(test.test_code)}`,`<button id="downloadTemplate" class="secondary">Download OMR ↓</button>`)+`${flowSteps(id,tab,test)}<div id="testContent"></div>`;
  if(test.template_id!=='BC-OMR-1'){const button=document.querySelector('#downloadTemplate');button.hidden=true;}
  document.querySelector('#downloadTemplate').onclick=()=>download(`/api/v1/tests/${id}/template.pdf`,'omr-template.pdf');
  if(tab==='key')keyPage(test);else if(tab==='upload')await uploadPage(test,turn);else if(tab==='review')await reviewPage(test,turn);else if(tab==='results')await resultPage(test,turn);else overview(test);
}

function overview(t){
  document.querySelector('#testContent').innerHTML=`<div class="panel"><div class="panel-title"><h2>Paper specification</h2>${state(Object.keys(t.keys).length?'Key saved':'Key needed',Object.keys(t.keys).length?'ready':'queued')}</div><div class="panel-body"><div class="form-grid"><div><p class="subtle">Question format</p><h2 style="margin-top:5px">${t.questions} scored / ${t.template_questions||t.questions} printed · ${t.options} options</h2></div><div><p class="subtle">Marking</p><h2 style="margin-top:5px">+${t.correct_marks} correct / −${t.negative_marks} wrong</h2></div><div><p class="subtle">Student roster</p><h3 style="margin-top:5px">${t.roster.length} students · ${t.roll_digits}-digit rolls</h3></div><div><p class="subtle">Fifth option</p><h3 style="margin-top:5px">${t.fifth_policy==='unattempted'?'Explicitly unattempted':'Regular answer option'}</h3></div></div></div><div class="counts"><span><b>${Object.keys(t.keys).length}</b> answer keys</span><span><b>${t.key_version}</b> key revision</span><span><b>200–300</b> scan DPI</span></div></div><div class="toolbar"><a class="button" href="#test/${t.id}/key">${Object.keys(t.keys).length?'Review answer key':'Enter answer key'} →</a><a class="button secondary" href="#test/${t.id}/upload">Scan folder & evaluation</a></div>`;
}

function keyOptionCount(t){return t.fifth_policy==='unattempted'?Math.min(4,t.options):t.options}
function answerInputs(answers,t,prefix='q',blank=true){return Array.from({length:t.questions},(_,i)=>`<label for="${prefix}${i}">Q${i+1}<select id="${prefix}${i}" name="${prefix}${i}" aria-label="Answer for question ${i+1}" ${!blank?'required':''}><option value="">${blank?'—':'Choose'}</option>${Array.from({length:keyOptionCount(t)},(_,o)=>`<option value="${o+1}" ${answers[i]===o+1?'selected':''}>${t.template_id==='KV-100-AD-8R-1'?'ABCD'[o]:o+1}</option>`).join('')}</select></label>`).join('')}
function keyPage(t){
  let set='A';const box=document.querySelector('#testContent');
  box.innerHTML=`<form class="panel" id="keyForm"><div class="panel-title"><h2>Answer key</h2><span class="subtle" style="font-size:12px">Saved revision ${t.key_version}</span></div><div class="panel-body"><div class="key-toolbar"><div class="field"><label for="keySet">${kvTest(t)?'Key for SECTION':'Paper set'}</label><select id="keySet">${[...(t.sets_enabled===false?'A':'ABCD')].map(s=>`<option>${s}</option>`).join('')}</select></div><p id="keyCount"></p></div>${kvTest(t)?`<p class="subtle section-map">Saved sections: ${Object.keys(t.keys).length?Object.keys(t.keys).sort().map(k=>k).join(', '):'none yet'}. Sheets without a matching key go to review.</p>`:''}<section class="key-scan-panel" aria-labelledby="keyScanHeading"><div><h3 id="keyScanHeading">Read a key from a scan</h3><div class="toolbar"><input type="file" id="keyScan" accept=".pdf,.png,.jpg,.jpeg" aria-label="Filled answer key scan"><button type="button" class="secondary" id="readKey">Detect answers</button></div><p id="keyScanNotice" role="status"></p></div><div id="keyScanPreview" hidden></div></section><h3 style="margin:24px 0 14px">Answers</h3><div class="key-grid" id="keyInputs"></div><details><summary>Paste answers instead</summary><label class="field">Paste ${t.questions} answers, separated by spaces or commas<textarea id="keyPaste" rows="3" placeholder="1 2 3 4 5 …"></textarea></label><button type="button" class="secondary" id="applyPaste">Apply pasted answers</button></details><div class="form-actions"><span class="subtle" style="font-size:12px">${t.fifth_policy==='unattempted'?'Option 5 means unattempted and cannot be a correct key.':''}</span><button type="submit">Save answer key</button></div></div></form>`;
  mountKeyFormat(t,box);
  const grid=document.querySelector('#keyInputs');function count(){document.querySelector('#keyCount').textContent=`${[...grid.querySelectorAll('select')].filter(x=>x.value).length} / ${t.questions} answers entered`}function draw(){grid.innerHTML=answerInputs(t.keys[set]||[],t,'k',false);count()}draw();grid.onchange=count;
  document.querySelector('#keySet').onchange=e=>{if(confirm('Switch sets? Unsaved changes to this set will be discarded.')){set=e.target.value;draw()}else e.target.value=set};
  document.querySelector('#applyPaste').onclick=()=>{const values=document.querySelector('#keyPaste').value.trim().split(/[\s,;]+/).map(v=>/^[A-D]$/i.test(v)?v.toUpperCase().charCodeAt(0)-64:Number(v));if(values.length!==t.questions||values.some(v=>!Number.isInteger(v)||v<1||v>keyOptionCount(t))){toast(`Enter exactly ${t.questions} valid options.`,true);return}grid.innerHTML=answerInputs(values,t,'k',false);count();revealContent(grid)};
  document.querySelector('#readKey').onclick=async e=>{
    const file=document.querySelector('#keyScan').files[0];if(!file){toast('Choose a filled key scan first.',true);return}
    const button=e.target;button.disabled=true;button.textContent='Reading answers…';
    try{
      if(file.size>15*1024*1024)throw Error('Answer key scan exceeds 15 MB');
      const data=new FormData();data.append('file',file);
      const r=await api('/api/v1/tests/'+t.id+'/key-scan',{method:'POST',body:data});
      if(!grid.isConnected)return;
      grid.innerHTML=answerInputs(r.draft,t,'k',false);count();revealContent(grid);
      if(r.set_code){set=r.set_code;document.querySelector('#keySet').value=set}
      for(const issue of r.issues){if(issue.question)document.querySelector('#k'+(issue.question-1))?.closest('label').classList.add('needs-review')}
      const unresolved = r.draft.flatMap((answer,index)=>answer == null || answer>keyOptionCount(t) ? [index+1] : []);
      const status = document.querySelector('#keyScanNotice');
      status.textContent = (r.draft.length-unresolved.length)+' of '+r.draft.length+' scored answers detected.';
      for(const q of unresolved){
        const issue=r.issues.find(item=>item.question===q);
        const reason=r.draft[q-1]>keyOptionCount(t)?'Option excluded by marking rules':issue?.type==='multiple'?'Multiple marks':issue?.type==='faint'?'Unclear mark':'No clear mark';
        const link=document.createElement('button');
        link.type='button';
        link.className='quiet';
        link.textContent='Q'+q+' · '+reason;
        const input=grid.querySelector('#k'+(q-1));
        input.closest('label').classList.add('needs-review');
        link.onclick=()=>input.focus();
        status.append(' ',link);
      }
      for(const issue of r.issues.filter(item=>!item.question))status.append(' '+issueLabel(issue)+'.');

      const blob=await api('/api/v1/tests/'+t.id+'/key-preview/'+r.preview_id,{blob:true});
      if(!grid.isConnected)return;
      if(keyPreviewUrl)URL.revokeObjectURL(keyPreviewUrl);keyPreviewUrl=URL.createObjectURL(blob);
      const preview=document.querySelector('#keyScanPreview');if(preview){preview.hidden=false;preview.innerHTML='<a href="'+keyPreviewUrl+'" target="_blank" rel="noopener"><img src="'+keyPreviewUrl+'" alt="Normalized answer key scan"><span>Open full scan ↗</span></a>'}
    }catch(error){toast(error.message,true)}finally{button.disabled=false;button.textContent='Detect answers'}
  };
  document.querySelector('#keyForm').onsubmit=e=>{e.preventDefault();busy(e.currentTarget,async()=>{const answers=[...grid.querySelectorAll('select')].map(s=>Number(s.value));await api(`/api/v1/tests/${t.id}/keys/${set}`,{method:'PUT',body:JSON.stringify({answers})});toast(`${kvTest(t)?'SECTION':'Set'} ${set} key saved`);render()})};
}

async function uploadPage(t,turn){
  document.querySelector('#testContent').innerHTML=`<div class="panel"><div class="panel-title"><h2>Upload scanned sheets</h2></div><form class="panel-body" id="uploadForm"><div class="upload-zone"><p>PDF, JPG, PNG or ZIP · up to 100 files</p><input type="file" name="file" accept=".pdf,.zip,.jpg,.jpeg,.png" multiple required aria-label="Scanned student OMR sheets"><br><button type="submit" ${!Object.keys(t.keys).length?'disabled':''}>Evaluate scans</button></div>${!Object.keys(t.keys).length?`<p class="error">Save an <a href="#test/${t.id}/key">answer key</a> before uploading.</p>`:''}</form></div><div class="panel"><div class="panel-title"><h2>Processing history</h2><button class="quiet" id="refreshJobs">Refresh</button></div><div id="jobs">${skeleton()}</div></div>`;
  const fileInput=document.querySelector('#uploadForm input[type=file]');let entries=[];
  const list=document.createElement('div');list.id='selectedFiles';fileInput.closest('form').append(list);
  const progress=document.createElement('p');progress.id='uploadProgress';progress.setAttribute('role','status');fileInput.closest('form').append(progress);
  const drawFiles=()=>{list.innerHTML=entries.length?'<details open><summary>'+entries.length+' files selected</summary><ol class="file-queue">'+entries.map(x=>'<li><span>'+esc(x.file.name)+'</span>'+state(x.status,x.status==='failed'?'review':x.status==='queued'?'ready':'queued')+(x.error?'<small class="error">'+esc(x.error)+'</small>':'')+'</li>').join('')+'</ol></details>':''};
  const check=document.createElement('div');check.id='formatCheck';check.setAttribute('role','status');fileInput.closest('.upload-zone').after(check);
  let sample=null;
  async function checkSample(){
    const file=entries[0]?.file;sample=null;check.removeAttribute('data-state');if(!file){check.innerHTML='';return}
    check.className='format-check';check.innerHTML='<p>Checking the paper format of <strong>'+esc(file.name)+'</strong>…</p>';
    try{const data=new FormData();data.append('file',file);const r=await api('/api/v1/tests/'+t.id+'/format-check',{method:'POST',body:data});if(entries[0]?.file!==file)return;sample={file,result:r};check.dataset.state=r.matches?'ok':'mismatch';revealContent(check);
      const link=r.detected==='KV-100-AD-8R-1'?'<a class="button secondary" href="#new/kv">Create a KV test</a>':r.detected==='BHASKAR-PRINTED-1'&&!r.matches?'<a class="button secondary" href="#new/printed">Create a printed-Bhaskar test</a>':r.detected==='BC-OMR-1'&&!r.matches?'<a class="button secondary" href="#new">Create a Bhaskar test</a>':'';
      check.innerHTML=r.matches?'<strong>Sample matches this test’s paper.</strong><span>'+esc(file.name)+' · roll '+esc(r.roll)+' · '+(kvTest(t)?'CLASS ':'T.NO. ')+esc(r.test_code)+(r.set_code?' · '+(kvTest(t)?'SECTION ':'set ')+esc(r.set_code):'')+'</span>':'<strong>This paper does not match the test</strong><p>'+esc(r.message)+'</p>'+link}
    catch(e){if(entries[0]?.file!==file)return;sample={file,error:e.message};check.dataset.state='mismatch';check.innerHTML='<strong>Could not check the sample</strong><p>'+esc(e.message)+'</p>'}
    if(sample?.result?.matches){const r=sample.result;if(!t.allow_unregistered&&r.roll&&!r.roll.includes('?')&&!t.roster.some(x=>x.roll===r.roll)){sample.rosterWarning=`Roll ${r.roll} on this sheet is not in batch “${t.batch}”.`;check.dataset.state='warn';check.insertAdjacentHTML('beforeend','<p class="error-text">'+esc(sample.rosterWarning)+'</p>')}}
  }
  fileInput.onchange=()=>{entries=[...fileInput.files].map(file=>({file,status:'waiting'}));drawFiles();checkSample()};
  document.querySelector('#uploadForm').onsubmit=e=>{e.preventDefault();busy(e.currentTarget,async()=>{
    if(!entries.length||entries.length>100)throw Error('Select between 1 and 100 files at a time.');
    if(entries.some(x=>x.file.size>80*1024*1024))throw Error('Each file must be 80 MB or smaller.');
    if(sample?.file!==entries[0].file)await checkSample();
    if(!sample?.result?.matches)throw Error('Nothing was uploaded. The first file must match this test’s sheet format; see the message above.');
    if(sample.rosterWarning&&!confirm(sample.rosterWarning+' Upload anyway?'))throw Error('Not uploaded. Open the test for the right batch first.');
    uploadsInFlight=true;fileInput.disabled=true;
    try{
      for(const entry of entries){
        if(turn!==revision)break;if(['queued','duplicate'].includes(entry.status))continue;
        entry.status='uploading';entry.error='';drawFiles();
        try{const data=new FormData();data.append('file',entry.file);await api('/api/v1/tests/'+t.id+'/uploads',{method:'POST',body:data});entry.status='queued'}
        catch(error){entry.status=error.message.includes('already uploaded')?'duplicate':'failed';entry.error=entry.status==='failed'?error.message:''}
        drawFiles();progress.textContent=entries.filter(x=>['queued','duplicate'].includes(x.status)).length+' / '+entries.length+' files received. Processing continues in the background.';
      }
      const failed=entries.filter(x=>x.status==='failed').length;
      if(failed)throw Error(failed+' files could not be uploaded. Click upload again to retry only those files.');
      toast('Files received. Check processing history and the review queue.');await updateJobs();
    }finally{uploadsInFlight=false;fileInput.disabled=false}
  })};
  mountFolderIntake(t,turn,{esc,state,getRevision:()=>revision,toast});
  mountScanner(t,turn,{esc,state,getToken:currentToken,getRevision:()=>revision,toast});
  async function updateJobs(){try{const jobs=await api(`/api/v1/tests/${t.id}/jobs`);if(turn!==revision)return;document.querySelector('#jobs').innerHTML=jobs.length?jobs.map(j=>`<div class="job-row"><div class="job-meta"><strong>${esc(j.filename)}</strong>${state(j.status,j.status)}</div>${j.status==='processing'?'<progress aria-label="Processing pages"></progress>':''}<p>${j.processed} pages processed · ${j.failed} alignment failures${j.status==='completed'?' · Complete':''}</p>${j.error?`<p class="error">${esc(j.error)}</p><button class="secondary retry-job" data-id="${j.id}">Retry job</button> <button class="quiet dismiss-job" data-id="${j.id}">Dismiss failed batch</button>`:''}</div>`).join(''):'<div class="empty"><h3>No uploads yet</h3><p>Your batches and processing progress will appear here.</p></div>';document.querySelectorAll('.dismiss-job').forEach(b=>b.onclick=async()=>{if(!confirm('Dismiss the unprocessed remainder? Already processed pages will remain in the sheet register.'))return;try{await api(`/api/v1/jobs/${b.dataset.id}/dismiss`,{method:'POST'});await updateJobs()}catch(e){toast(e.message,true)}});document.querySelectorAll('.retry-job').forEach(b=>b.onclick=async()=>{b.disabled=true;try{await api(`/api/v1/jobs/${b.dataset.id}/retry`,{method:'POST'});await updateJobs()}catch(e){toast(e.message,true);b.disabled=false}})}catch(e){if(turn===revision)toast(e.message,true)}}
  await updateJobs();document.querySelector('#refreshJobs').onclick=updateJobs;poll=setInterval(updateJobs,2500);
}

async function reviewPage(t,turn){
  const raw=await api(`/api/v1/tests/${t.id}/sheets`);if(turn!==revision)return;
  const noKey=s=>s.status==='ready'&&!t.keys[s.set_code];
  const showSet=t.template_id!=='BHASKAR-PRINTED-1'&&t.sets_enabled!==false;
  const list=raw.map(s=>noKey(s)?{...s,issues:[...s.issues,{type:'no_key_for_set'}]}:s);
  const flagged=list.filter(s=>s.status==='review'||noKey(s));
  const unaligned=flagged.filter(s=>s.issues.some(i=>i.type==='alignment_failed'));
  const batchProblem=unaligned.length>=2&&unaligned.length*2>=list.length;
  const aligned=flagged.filter(s=>!unaligned.includes(s));
  // Most rolls missing from this test's batch is one batch-level mistake, not one review per sheet.
  const notInBatch=aligned.filter(s=>s.issues.some(i=>i.type==='roll_not_found'));
  const rosterProblem=!batchProblem&&notInBatch.length>=2&&notInBatch.length*2>=list.length;
  const rosterOnly=rosterProblem?notInBatch.filter(s=>s.issues.every(i=>i.type==='roll_not_found')):[];
  const readable=aligned.filter(s=>!rosterOnly.includes(s));
  const options=batchProblem?`<option value="review">Needs review (${readable.length})</option><option value="unaligned">Not aligned (${unaligned.length})</option>`:rosterProblem?`<option value="review">Needs review (${readable.length})</option><option value="notinbatch">Not in batch (${rosterOnly.length})</option>`:`<option value="review">Needs review (${flagged.length})</option>`;
  document.querySelector('#testContent').innerHTML=`<div id="batchFormat"></div><div class="panel"><div class="panel-title"><h2>Sheet register</h2><select id="reviewFilter" aria-label="Filter sheets" style="width:auto">${options}<option value="all">All sheets (${list.length})</option></select></div><div id="reviewRows"></div></div>`;
  if(batchProblem){
    const expected=kvTest(t)?'KV printed sheet (100 questions, A–D, 8-digit roll)':'generated Bhaskar OMR';
    const box=document.querySelector('#batchFormat');box.className='batch-format';
    box.innerHTML=`<h2>${unaligned.length} of ${list.length} scans could not be aligned</h2><p>This test expects the <strong>${expected}</strong>, so roll numbers and answers were not read.</p><p id="batchDetected" class="subtle">Checking which paper ${esc(unaligned[0].filename||'the first scan')} is…</p><div class="toolbar"><button type="button" class="secondary" id="openUnaligned">Open one scan</button><button type="button" class="quiet" id="showUnaligned">List these ${unaligned.length} scans</button></div>`;
    document.querySelector('#openUnaligned').onclick=()=>openSheet(unaligned[0].id,t,false);
    document.querySelector('#showUnaligned').onclick=()=>{document.querySelector('#reviewFilter').value='unaligned';draw()};
    api(`/api/v1/sheets/${unaligned[0].id}/format-check`).then(r=>{const el=document.querySelector('#batchDetected');if(!el||turn!==revision)return;el.className='';const paper={'KV-100-AD-8R-1':'a KV printed sheet','BC-OMR-1':'a generated Bhaskar sheet','BHASKAR-PRINTED-1':'the printed Bhaskar sheet (round markers)'}[r.detected];el.innerHTML=paper?`<strong>${esc(unaligned[0].filename||'The first scan')}</strong> is ${paper}.`:esc(r.message);const link=r.detected==='KV-100-AD-8R-1'?'<a class="button" href="#new/kv">Create a KV test</a>':r.detected==='BC-OMR-1'?'<a class="button" href="#new">Create a Bhaskar test</a>':'';if(link)document.querySelector('#openUnaligned').insertAdjacentHTML('beforebegin',link)}).catch(e=>{const el=document.querySelector('#batchDetected');if(el)el.textContent='Could not identify the paper: '+e.message});
  }
  if(rosterProblem){
    const box=document.querySelector('#batchFormat');box.className='batch-format';
    box.innerHTML=`<h2>${notInBatch.length} of ${list.length} roll numbers are not in “${esc(t.batch)}”</h2><p id="batchSuggest" class="subtle">Looking for the batch these students belong to…</p><div class="toolbar" id="batchActions"></div>`;
    api('/api/v1/students').then(students=>{
      const el=document.querySelector('#batchSuggest');if(!el||turn!==revision)return;
      const rolls=new Set(list.map(x=>x.roll).filter(r=>r&&!r.includes('?'))),score={};
      for(const st of students)if(rolls.has(st.roll)&&st.batch!==t.batch&&st.roll.length===t.roll_digits)score[st.batch]=(score[st.batch]||0)+1;
      const best=Object.entries(score).sort((a,b)=>b[1]-a[1])[0];
      if(!best){el.className='';el.innerHTML=`Import the missing rolls under <a href="#students">Students</a>.`;return}
      el.className='';el.innerHTML=`They match batch <strong>${esc(best[0])}</strong> (${best[1]} of ${rolls.size} rolls).`;
      const button=document.createElement('button');button.type='button';button.textContent=`Use ${best[0]} for this test`;
      document.querySelector('#batchActions').prepend(button);
      button.onclick=async()=>{button.disabled=true;try{const r=await api(`/api/v1/tests/${t.id}/roster-batch`,{method:'POST',body:JSON.stringify({batch:best[0]})});toast(`Batch changed to ${r.batch}. ${r.sheets_rechecked} sheets re-checked.`);render()}catch(e){button.disabled=false;toast(e.message,true)}};
    }).catch(()=>{});
  }
  function draw(){const mode=document.querySelector('#reviewFilter').value,rows=mode==='review'?(batchProblem||rosterProblem?readable:flagged):mode==='unaligned'?unaligned:mode==='notinbatch'?rosterOnly:list;document.querySelector('#reviewRows').innerHTML=rows.length?`<div class="table-scroll"><table><thead><tr><th>ROLL / FILE</th>${showSet?`<th>${kvTest(t)?'SECTION':'SET'}</th>`:''}<th>FINDINGS</th><th>STATUS</th><th></th></tr></thead><tbody>${rows.map(s=>`<tr><td><strong>${esc(s.roll||'Roll not read')}</strong><small>${esc(s.filename||'Scan')}${s.page>1?' · page '+s.page:''}</small></td>${showSet?`<td>${esc(s.set_code||'—')}</td>`:''}<td style="white-space:normal;min-width:230px">${s.issues.length?s.issues.map(i=>esc(issueLabel(i))).join('<br>'):'No unresolved flags'}</td><td>${state(s.status,s.status)}</td><td><button class="secondary open-sheet" data-id="${s.id}">Review →</button></td></tr>`).join('')}</tbody></table></div>`:`<div class="empty"><h2>${mode==='review'&&batchProblem?'No readable sheets waiting':'No sheets waiting for review'}</h2>${mode==='review'&&!batchProblem&&!rosterProblem&&list.length?`<p><a class="button" href="#test/${t.id}/results">Go to results →</a></p>`:''}<p>${mode==='review'&&batchProblem?'All scans are under “Not aligned”.':(list.length?'Every sheet is checked.':'Upload scans to begin.')}</p></div>`;document.querySelectorAll('.open-sheet').forEach(b=>b.onclick=()=>openSheet(b.dataset.id,t,false))}draw();document.querySelector('#reviewFilter').onchange=()=>{draw();revealContent(document.querySelector('#reviewRows'))};
}

async function resultPage(t,turn){
  const data=await api(`/api/v1/tests/${t.id}/results`);if(turn!==revision)return;
  if(!data.provisional&&!data.published&&!resultsShown.has(t.id)){
    document.querySelector('#testContent').innerHTML=`<section class="panel get-results"><div class="panel-body"><div><h2>Review complete</h2><p>${data.rows.length} sheets ready to score${data.excluded?` · ${data.excluded} excluded`:''}.</p></div><button id="getResults">Get results</button></div></section><div id="resultsBelow"></div>`;
    document.querySelector('#getResults').onclick=async e=>{e.target.disabled=true;e.target.textContent='Calculating…';try{await api(`/api/v1/tests/${t.id}/recalculate`,{method:'POST'});resultsShown.add(t.id);await resultPage(t,turn);document.querySelector('#resultRows')?.scrollIntoView({behavior:'smooth',block:'start'})}catch(err){toast(err.message,true);e.target.disabled=false;e.target.textContent='Get results'}};
    return}
  document.querySelector('#testContent').innerHTML=`${data.provisional?`<div class="hint"><strong>Provisional results · ${data.pending} sheets unresolved · ${data.unfinished_jobs} batches unfinished.</strong> <a href="#test/${t.id}/review">Resolve the review queue</a> before final export.</div>`:''}<div class="panel"><div class="panel-title"><h2>Results</h2><div class="toolbar"><button id="publishResults" ${data.provisional||!data.rows.length||data.published?'disabled':''}>${data.published?'Finalised':'Finalise results'}</button><button class="secondary" id="excel" ${data.provisional||!data.rows.length?'disabled':''}>Excel ↓</button><button class="secondary" id="csv" ${data.provisional||!data.rows.length?'disabled':''}>CSV ↓</button><button class="secondary" id="pdf" ${data.provisional||!data.rows.length?'disabled':''}>PDF ↓</button></div></div><div class="counts"><span><b>${data.rows.length}</b> scored</span><span><b>${data.pending}</b> unresolved</span><span><b>${data.excluded}</b> excluded</span><span><b>${data.key_version}</b> key version</span></div><div class="panel-body toolbar"><input type="search" id="resultSearch" class="search" placeholder="Search roll or name" aria-label="Search results"><select id="resultSort" aria-label="Sort results" style="width:auto"><option value="rank">Rank: highest first</option><option value="roll">Roll number</option><option value="name">Student name</option><option value="marks">Marks: lowest first</option></select></div><div id="resultRows"></div></div>`;
  function draw(){const query=document.querySelector('#resultSearch').value.toLowerCase(),sort=document.querySelector('#resultSort').value;const rows=data.rows.filter(s=>(s.roll+' '+s.name).toLowerCase().includes(query)).sort((a,b)=>sort==='rank'?a.rank-b.rank:sort==='marks'?a.marks-b.marks:String(a[sort]).localeCompare(String(b[sort])));document.querySelector('#resultRows').innerHTML=rows.length?`<div class="table-scroll"><table><thead><tr><th>RANK</th><th>STUDENT</th><th>CORRECT</th><th>WRONG</th><th>UNATTEMPTED</th><th>MARKS</th><th>PERCENTAGE</th><th>STATEMENT</th></tr></thead><tbody>${rows.map(s=>`<tr><td><strong>${s.rank}</strong></td><td><button class="quiet result-student" data-id="${s.sheet_id}" style="padding:0;min-height:36px;color:var(--accent)">${esc(s.name||'Roll '+s.roll)}</button><small>${esc(s.roll)} · Set ${s.set_code}</small></td><td>${s.correct}</td><td>${s.wrong}</td><td>${s.unattempted}</td><td><strong>${money(s.marks)}</strong><small>out of ${money(t.questions*t.correct_marks)}</small></td><td>${money(s.percentage)}%</td><td><button class="secondary statement-pdf" title="Finalise reviewed results to download the individual statement" data-id="${s.sheet_id}" ${data.provisional||!data.published?'disabled':''}>PDF ↓</button></td></tr>`).join('')}</tbody></table></div>`:'<div class="empty"><h2>No scored results</h2><p>Upload sheets, save the matching set keys, and resolve flags to see results here.</p></div>';document.querySelectorAll('.result-student').forEach(b=>b.onclick=()=>openSheet(b.dataset.id,t,true));document.querySelectorAll('.statement-pdf').forEach(b=>b.onclick=()=>download(`/api/v1/tests/${t.id}/statement/${b.dataset.id}.pdf`,'Test-Performance-Statement.pdf'))}draw();document.querySelector('#publishResults').onclick=async e=>{e.target.disabled=true;try{await api(`/api/v1/tests/${t.id}/publish`,{method:'POST'});toast('Results finalised. Individual performance statements are ready.');render()}catch(error){toast(error.message,true);e.target.disabled=false}};document.querySelector('#resultSearch').oninput=draw;document.querySelector('#resultSort').onchange=draw;document.querySelector('#excel').onclick=()=>download(`/api/v1/tests/${t.id}/export/xlsx`,'results.xlsx');document.querySelector('#pdf').onclick=()=>download(`/api/v1/tests/${t.id}/export/pdf`,'results.pdf');document.querySelector('#csv').onclick=()=>download(`/api/v1/tests/${t.id}/export/csv`,'results.csv');
}

async function openSheet(id,t,readOnly){
  dialog.showModal();document.querySelector('#sheetContent').innerHTML=skeleton();revealContent(dialog);document.querySelector('#sheetTitle').textContent=readOnly?'Answer comparison':'Review sheet';
  try{
    const [s,blob]=await Promise.all([api('/api/v1/sheets/'+id),api(`/api/v1/sheets/${id}/image`,{blob:true})]);
    if(!dialog.open)return;
    if(imageUrl)URL.revokeObjectURL(imageUrl);imageUrl=URL.createObjectURL(blob);
    document.querySelector('#sheetSubtitle').textContent=`Roll ${s.roll||'unreadable'} · Page ${s.page} · Revision ${s.revision}`;
    const key=t.keys[s.set_code]||[];
    document.querySelector('#sheetContent').innerHTML=`<div class="review-layout"><div class="scan-pane"><button type="button" class="secondary" id="zoomScan" aria-pressed="false">Enlarge scan</button><img src="${imageUrl}" alt="Scanned answer sheet, page ${s.page}"></div><form class="review-form" id="reviewForm">${s.issues.length?`<h3>Check these findings</h3><ul class="issues">${s.issues.map(i=>`<li>${esc(issueLabel(i))}</li>`).join('')}</ul>`:''}${readOnly?`<div class="hint">Read-only comparison · Set ${esc(s.set_code)} · Key revision ${t.key_version}</div><div class="table-scroll"><table><thead><tr><th>Q</th><th>MARKED</th><th>KEY</th><th>OUTCOME</th></tr></thead><tbody>${s.answers.map((a,i)=>`<tr><td>${i+1}</td><td>${optionLabel(t,a)}</td><td>${optionLabel(t,key[i])}</td><td>${a===null||a===5&&t.fifth_policy==='unattempted'?'Unattempted':a===key[i]?'Correct':'Wrong'}</td></tr>`).join('')}</tbody></table></div>`:`<div class="form-grid">${field('Roll number','reviewRoll','text',s.roll,'required pattern="[0-9]{'+t.roll_digits+'}" maxlength="'+t.roll_digits+'" title="Enter all '+t.roll_digits+' digits" inputmode="numeric"')}${s.issues.some(i=>i.type==='set_unclear')?`<div class="field"><label for="reviewSet">${kvTest(t)?'SECTION':'Set'} · not readable on the sheet</label><select id="reviewSet" required><option value="">Choose from the scan</option>${Object.keys(t.keys).sort().map(k=>`<option>${k}</option>`).join('')}</select></div>`:''}</div><div class="hint">Scanned ${t.template_id==='KV-100-AD-8R-1'?'CLASS':'T.NO.'}: <strong>${esc(s.raw.test_code||'Unreadable')}</strong> · Selected ${t.template_id==='KV-100-AD-8R-1'?'class':'test'}: <strong>${esc(t.test_code)}</strong></div>${s.issues.some(i=>['test_code_unclear','test_code_mismatch'].includes(i.type))?'<label class="scanner-checkbox"><input type="checkbox" id="verifyTestNumber" required>I verified this sheet belongs to the selected test.</label>':''}<div id="reviewEvidence"></div><div class="form-actions"><button type="button" class="danger" id="excludeSheet">Exclude sheet</button><button type="submit">Approve review</button></div>`}</form></div>`;
    document.querySelector('#zoomScan').onclick=e=>{const enlarged=e.target.getAttribute('aria-pressed')!=='true';e.target.setAttribute('aria-pressed',String(enlarged));e.target.textContent=enlarged?'Fit to width':'Enlarge scan';document.querySelector('.scan-pane img').style.width=enlarged?'170%':'100%'};
    if(readOnly)return;
    mountMarkCrops(s,id);
    async function save(status){const form=document.querySelector('#reviewForm');if(status==='ready'&&!form.reportValidity())return;await busy(form,async()=>{await api(`/api/v1/sheets/${id}/review`,{method:'PATCH',body:JSON.stringify({revision:s.revision,roll:document.querySelector('#reviewRoll').value,set_code:document.querySelector('#reviewSet')?.value||undefined,reason:status==='excluded'?'Sheet excluded in review':'Roll number reviewed',verified_test_number:!!document.querySelector('#verifyTestNumber')?.checked,status})});dialog.close();toast(status==='excluded'?'Sheet excluded; original scan retained':'Corrections saved');render()})}
    document.querySelector('#reviewForm').onsubmit=e=>{e.preventDefault();save('ready')};document.querySelector('#excludeSheet').onclick=()=>save('excluded');
  }catch(e){document.querySelector('#sheetContent').innerHTML=`<div class="panel-body"><p class="error" role="alert">${esc(e.message)}</p></div>`}
}

async function reportsPage(turn){const list=await api('/api/v1/tests');if(turn!==revision)return;main.innerHTML=heading('Reports','')+'<div class="panel"><div class="panel-title"><h2>Choose a test</h2></div><div class="report-list">'+(list.length?list.map(t=>'<a href="#test/'+t.id+'/results"><span><strong>'+esc(t.name)+'</strong><small>'+esc(t.batch)+' · '+date(t.date)+'</small></span>'+state(t.published_at?'Finalised':t.sheets?'Evaluation in progress':'No scans',t.published_at?'ready':'queued')+'<span aria-hidden="true">→</span></a>').join(''):'<div class="empty"><h2>No reports yet</h2><p>Create a test and evaluate your scans to prepare results.</p><a class="button" href="#new">Create a test</a></div>')+'</div></div>'}



document.querySelector('#closeSheet').onclick=()=>dialog.close();
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&dialog.open){event.preventDefault();dialog.close()}});
dialog.addEventListener('close',()=>{if(imageUrl){URL.revokeObjectURL(imageUrl);imageUrl=null}});
document.querySelector('#signOut').onclick=signOut;
async function signOut(){
  await stopScanner();
  if(config.desktop&&token){try{await api('/api/v1/login/logout',{method:'POST'})}catch{}}
  forgetSession();location.hash='home';render();
}
function forgetSession(){token='';sessionStorage.removeItem('omr-session');try{window.pywebview?.api?.set_session?.('')}catch{}}

// Desktop sign-in: the first open after the update creates the login; every open after that asks for it.
async function desktopLogin(mode){
  const st=await api('/api/v1/login/status');
  mode=mode||(st.configured?'signin':'setup');
  const intro={setup:['Create your login','Set the ID and password that will be asked every time OMR Reader opens. Results stay locked until someone signs in.'],
    signin:['Sign in','Enter your login ID and password to open the workspace.'],
    forgot:['Forgot password?','Select this computer’s licence file (the .omrlicense file used to activate OMR Reader). The login is removed and you can create a new one. Tests and results are not changed.']}[mode];
  main.innerHTML=`<div class="login-wrap"><div class="panel"><div class="panel-body"><img class="login-logo" src="assets/tubexh-logo.png" alt="TubeXH"><h1>${intro[0]}</h1><p>${intro[1]}</p>
    <form id="desktopLogin" novalidate>${mode==='forgot'
      ?'<div class="field"><label for="licenceFile">Licence file</label><input id="licenceFile" name="file" type="file" accept=".omrlicense,.json" required></div><button type="submit">Reset login</button>'
      :`<div class="field"><label for="loginId">Login ID</label><input id="loginId" name="username" autocomplete="username" required maxlength="40" value="${esc(mode==='signin'?st.username:'')}" ${mode==='setup'?'placeholder="e.g. bhaskar"':''}></div>
        <div class="field"><label for="loginPassword">Password</label><input id="loginPassword" name="password" type="password" autocomplete="${mode==='setup'?'new-password':'current-password'}" required maxlength="128"></div>
        ${mode==='setup'?'<div class="field"><label for="loginConfirm">Password again</label><input id="loginConfirm" name="confirm" type="password" autocomplete="new-password" required maxlength="128"></div>':''}
        <button type="submit">${mode==='setup'?'Create login and open':'Sign in'}</button>`}</form>
    <p class="login-alt">${mode==='signin'?'<a href="#" id="forgotLogin">Forgot password?</a>':mode==='forgot'?'<a href="#" id="backLogin">Back to sign in</a>':''}</p></div></div></div>`;
  const form=document.querySelector('#desktopLogin');
  (form.querySelector(mode==='signin'&&st.username?'#loginPassword':'input')||{}).focus?.();
  document.querySelector('#forgotLogin')?.addEventListener('click',e=>{e.preventDefault();desktopLogin('forgot')});
  document.querySelector('#backLogin')?.addEventListener('click',e=>{e.preventDefault();desktopLogin()});
  form.onsubmit=e=>{e.preventDefault();busy(form,async()=>{
    const f=new FormData(form);
    if(mode==='forgot'){if(!f.get('file')?.size)throw Error('Select the licence file.');await api('/api/v1/login/reset',{method:'POST',body:f});toast('Login removed. Create a new one.');return desktopLogin('setup')}
    if(mode==='setup'&&f.get('password')!==f.get('confirm'))throw Error('The two passwords do not match.');
    const r=await api(mode==='setup'?'/api/v1/login/setup':'/api/v1/login',{method:'POST',body:JSON.stringify({username:f.get('username').trim(),password:f.get('password')})});
    token=r.token;sessionStorage.setItem('omr-session',token);try{await window.pywebview?.api?.set_session?.(token)}catch{}
    if(mode==='setup')toast('Login created. Use it every time you open OMR Reader.');
    render();
  })};
}

async function settingsScreen(){
  if(!config.desktop){main.innerHTML=heading('Settings','')+'<div class="panel"><div class="panel-body"><p class="subtle">Login settings are available in the installed desktop app.</p></div></div>';return}
  const st=await api('/api/v1/login/status');
  main.innerHTML=heading('Settings','')+`<section class="panel settings-panel"><div class="panel-title"><h2>Login</h2></div><div class="panel-body">
    <form id="passwordForm" novalidate><div class="form-grid">
      <div class="field full"><label for="setId">Login ID</label><input id="setId" name="username" value="${esc(st.username)}" required maxlength="40" autocomplete="username"></div>
      <div class="field"><label for="setPassword">New password</label><input id="setPassword" name="password" type="password" required maxlength="128" autocomplete="new-password"></div>
      <div class="field"><label for="setConfirm">New password again</label><input id="setConfirm" name="confirm" type="password" required maxlength="128" autocomplete="new-password"></div>
    </div><p class="subtle settings-note">You are signed in, so the current password is not needed. Anyone else signed in on this computer will have to sign in again.</p>
    <div class="form-actions"><button type="button" class="secondary" id="settingsSignOut">Log out</button><button type="submit">Save new password</button></div></form>
  </div></section>`;
  document.querySelector('#settingsSignOut').onclick=signOut;
  const form=document.querySelector('#passwordForm');
  form.onsubmit=e=>{e.preventDefault();busy(form,async()=>{
    const f=new FormData(form);if(f.get('password')!==f.get('confirm'))throw Error('The two passwords do not match.');
    await api('/api/v1/login/password',{method:'POST',body:JSON.stringify({username:f.get('username').trim(),password:f.get('password'),confirm:f.get('confirm')})});
    form.reset();document.querySelector('#setId').value=f.get('username').trim();toast('Password changed');
  })};
}
addEventListener('beforeunload',event=>{if(uploadsInFlight){event.preventDefault();event.returnValue=''}});
addEventListener('hashchange',render);render();

async function localWorkspace(){
 const [students,tests]=await Promise.all([api('/api/v1/students'),api('/api/v1/tests')]);
 main.innerHTML=heading('Workspace','','<div class="toolbar workspace-actions"><a class="button" href="#tests">Open tests</a><a class="button secondary" href="#students">Manage students</a></div>')+'<section class="panel"><div class="panel-title"><h2>Local records</h2></div><div class="panel-body"><dl class="workspace-records"><div><dt>Students</dt><dd>'+students.length+'</dd></div><div><dt>Tests</dt><dd>'+tests.length+'</dd></div></dl></div></section>';
}
function setupTestSteps(form){
 const sections=[...form.querySelectorAll('.form-section')];const save=form.querySelector('[type=submit]');
 const oldActions=save.closest('.form-actions');oldActions.hidden=true;
 const review=document.createElement('section');review.className='panel-body form-section';review.innerHTML='<h2>Review your test</h2><dl id="testReview" class="test-review"></dl>';sections[0].parentElement.append(review);sections.push(review);
 const nav=document.createElement('nav');nav.className='test-steps';nav.setAttribute('aria-label','Create test progress');const labels=['Test details','OMR format','Marking rules','Review'];nav.innerHTML=labels.map((label,i)=>'<button type="button" data-step="'+i+'"><span>'+(i+1)+'</span>'+label+'</button>').join('');form.before(nav);
 const footer=document.createElement('div');footer.className='wizard-footer';footer.innerHTML='<button type="button" class="secondary" id="wizardBack">Back</button><button type="button" id="wizardNext">Continue</button>';footer.append(save);form.querySelector('.panel').append(footer);
 let step=0,furthest=0;form.noValidate=true;
 const valid=()=>{for(const el of sections[step].querySelectorAll('input,select')){if(!el.reportValidity())return false}return true};
 function show(n){const previous=step;step=n;form.dataset.step=String(n);sections.forEach((el,i)=>el.hidden=i!==n);nav.querySelectorAll('button').forEach((b,i)=>{b.disabled=i>furthest;b.setAttribute('aria-current',i===n?'step':'false');b.classList.toggle('completed',i<n)});footer.querySelector('#wizardBack').hidden=n===0;footer.querySelector('#wizardNext').hidden=n===3;save.hidden=n!==3;if(n===3){const f=new FormData(form);const rows=[['Sheet format',form.elements.template_id.selectedOptions[0].textContent.trim()],['Student matching',f.get('roster_mode')==='roll_only'?'Roll only · names unavailable':'Imported roster'],['Test',f.get('name')],['Date',f.get('date')],['Batch',f.get('batch')],[f.get('template_id')==='KV-100-AD-8R-1'?'Printed CLASS':'Test number',f.get('test_code')],['Printed / scored questions',f.get('template_questions')+' / '+f.get('questions')],['Correct answer','+'+f.get('correct_marks')],['Wrong answer deduction',f.get('negative_marks')],['Empty answer deduction',f.get('blank_penalty')],['Option 5',f.get('options')==='4'?'Not used':f.get('fifth_policy')==='unattempted'?'Not attempted':'Regular answer']];review.querySelector('dl').innerHTML=rows.map(([a,b])=>'<div><dt>'+esc(a)+'</dt><dd>'+esc(b)+'</dd></div>').join('')}const heading=sections[n].querySelector('h2');
 if(n!==previous){
   heading.tabIndex=-1;
   heading.focus({preventScroll:true});
   revealContent(sections[n],n>previous?7:-6,190);
 }}
 footer.querySelector('#wizardNext').onclick=()=>{if(valid()){furthest=Math.max(furthest,step+1);show(step+1)}};footer.querySelector('#wizardBack').onclick=()=>show(step-1);nav.onclick=e=>{const b=e.target.closest('[data-step]');if(b&&!b.disabled){const n=Number(b.dataset.step);if(n<step||valid())show(n)}};show(0);
}

function mountKeyFormat(t,box){
 const locked=Object.keys(t.keys).length>0;
 const section=document.createElement('section');section.className='panel';
 section.innerHTML='<div class="panel-title"><h2>Sheet format</h2><span class="subtle">'+(t.template_id==='KV-100-AD-8R-1'?'KV · A–D · 8 roll digits':'Generated Bhaskar · '+t.options+' options · '+t.roll_digits+' roll digits')+'</span></div><div class="panel-body">'+(locked?'<p>The saved answer key fixes this test’s format. Create another test to use a different printed sheet.</p>':'<form id="keyFormatForm"><div class="form-grid"><div class="field"><label for="keyFormat">Printed sheet</label><select id="keyFormat" name="template_id"><option value="BC-OMR-1">Generated Bhaskar OMR</option><option value="KV-100-AD-8R-1">KV printed · 100 questions · A–D · 8-digit roll</option></select></div><div class="field"><label for="keyClass">Printed CLASS for KV / T.NO. for Bhaskar</label><input id="keyClass" name="test_code" pattern="[0-9]{2}" maxlength="2" required value="'+esc(t.test_code)+'"></div></div><label class="scanner-checkbox"><input id="keyRollOnly" type="checkbox" '+(t.allow_unregistered?'checked':'')+'>Evaluate by roll number without roster names</label><div class="form-actions"><span></span><button type="submit" class="secondary">Save sheet format</button></div></form>')+'</div>';
 box.prepend(section);if(locked)return;
 document.querySelector('#keyFormat').value=t.template_id||'BC-OMR-1';
 document.querySelector('#keyFormat').onchange=e=>{document.querySelector('#keyClass').value=e.target.value==='KV-100-AD-8R-1'?'10':'01'};
 document.querySelector('#keyFormatForm').onsubmit=e=>{e.preventDefault();busy(e.currentTarget,async()=>{await api('/api/v1/tests/'+t.id+'/format',{method:'PATCH',body:JSON.stringify({template_id:document.querySelector('#keyFormat').value,test_code:document.querySelector('#keyClass').value,allow_unregistered:document.querySelector('#keyRollOnly').checked})});toast('Sheet format saved. Select your filled key and detect answers.');render()})};
}

// Batch picker: our own list under the field (the native datalist pops up over it and cannot be styled).
function mountBatchCombo(input,items,onPick,idPrefix='batchOpt'){
  const list=input.parentElement.querySelector('.combo-list');let active=-1,shown=[];
  const norm=v=>v.trim().replace(/\s+/g,' ').toLowerCase();
  function draw(){
    const q=norm(input.value),exact=items.some(i=>norm(i.name)===q);
    shown=items.filter(i=>!q||norm(i.name).includes(q));
    const rows=shown.map((i,n)=>`<li role="option" id="${idPrefix}${n}" data-index="${n}" aria-selected="${n===active}"><span>${esc(i.name)}</span><small>${i.count} student${i.count===1?"":"s"}${i.digits.length?' · '+i.digits.join('/')+'-digit roll':''}</small></li>`);
    if(q&&!exact)rows.push(`<li class="combo-new" aria-disabled="true"><span>New batch “${esc(input.value.trim())}”</span><small>No imported students · use roll-only matching</small></li>`);
    if(!rows.length)rows.push('<li class="combo-new" aria-disabled="true"><span>No imported batches yet</span><small>Type a batch name</small></li>');
    list.innerHTML=rows.join('');input.setAttribute('aria-activedescendant',active>=0?idPrefix+active:'');
  }
  const open=()=>{draw();list.hidden=false;input.setAttribute('aria-expanded','true')};
  const close=()=>{list.hidden=true;input.setAttribute('aria-expanded','false');active=-1};
  const pick=n=>{const item=shown[n];if(!item)return;input.value=item.name;close();onPick()};
  input.addEventListener('focus',open);input.addEventListener('click',open);
  input.addEventListener('input',()=>{active=-1;open()});
  input.addEventListener('blur',()=>setTimeout(close,120));
  input.addEventListener('keydown',e=>{
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();if(list.hidden)open();const max=shown.length-1;active=e.key==='ArrowDown'?Math.min(max,active+1):Math.max(0,active-1);draw();list.querySelector('[aria-selected="true"]')?.scrollIntoView({block:'nearest'})}
    else if(e.key==='Enter'&&!list.hidden&&active>=0){e.preventDefault();pick(active)}
    else if(e.key==='Escape'&&!list.hidden){e.preventDefault();e.stopPropagation();close()}
  });
  list.addEventListener('mousedown',e=>e.preventDefault());
  list.addEventListener('click',e=>{const li=e.target.closest('li[data-index]');if(li)pick(Number(li.dataset.index))});
}

// Enlarged crops of each flagged question / identity block, shown above the answers.
function mountMarkCrops(s,id){
  if(s.issues.some(i=>i.type==='alignment_failed'))return;
  const field=i=>i.question?'q'+i.question:['roll_unclear','roll_not_found','duplicate_roll'].includes(i.type)?'roll':['test_code_unclear','test_code_mismatch'].includes(i.type)?'code':i.type==='set_unclear'?'set':null;
  const seen=new Set(),items=s.issues.map(i=>({i,f:field(i)})).filter(x=>x.f&&!seen.has(x.f)&&seen.add(x.f));
  if(!items.length)return;
  const box=document.createElement('section');box.className='mark-crops';box.setAttribute('aria-label','Flagged marks on this scan');
  box.innerHTML='<h3>Flagged marks · enlarged from the scan</h3>'+items.map(({i,f})=>`<figure data-field="${f}"><figcaption>${esc(issueLabel(i))}${['multiple','faint'].includes(i.type)?' · counted as not attempted':''}</figcaption><div class="crop-img" aria-busy="true"></div></figure>`).join('');
  document.querySelector('#reviewEvidence').append(box);
  for(const {f} of items){api(`/api/v1/sheets/${id}/crop/${f}`,{blob:true}).then(blob=>{const holder=box.querySelector(`[data-field="${f}"] .crop-img`);if(!holder||!dialog.open)return;const url=URL.createObjectURL(blob);holder.removeAttribute('aria-busy');holder.innerHTML=`<img src="${url}" alt="Enlarged ${f==='roll'?'roll number':f==='code'?'test number':f==='set'?'set code':'question '+f.slice(1)} area">`;dialog.addEventListener('close',()=>URL.revokeObjectURL(url),{once:true})}).catch(()=>{const holder=box.querySelector(`[data-field="${f}"] .crop-img`);if(holder){holder.removeAttribute('aria-busy');holder.textContent='Crop unavailable'}})}
}

// Test steps: each opens only after the one before it is complete.
const FLOW=[['setup','Details'],['key','Answer key'],['upload','Evaluate scans'],['review','Review'],['results','Results']];
const FLOW_HINT={upload:'Save the answer key first.',review:'Upload and evaluate the scans first.',results:'Finish the review first.'};
const resultsShown=new Set();
function flowDone(t){const p=t.progress||{},scanned=p.sheets>0&&p.unfinished_jobs===0;return {setup:true,key:Object.keys(t.keys).length>0,upload:scanned,review:scanned&&p.pending===0,results:!!p.published}}
function flowOpen(t,step){const done=flowDone(t),i=FLOW.findIndex(([k])=>k===step);return i<0||FLOW.slice(0,i).every(([k])=>done[k])}
function flowSteps(id,tab,t){const done=flowDone(t);return `<nav class="flow-steps" aria-label="Test steps">${FLOW.map(([k,label],i)=>{const cur=k===tab,open=flowOpen(t,k),mark=done[k]&&!cur?'✓':i+1;const cls=[done[k]?'completed':'',cur?'current':''].join(' ');return open?`<a href="#test/${id}/${k}" class="${cls}" ${cur?'aria-current="step"':''}><span>${mark}</span>${label}</a>`:`<span class="locked" aria-disabled="true" title="${esc(FLOW_HINT[k]||'')}"><span>${i+1}</span>${label}</span>`}).join('')}</nav>`}
