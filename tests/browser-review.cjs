const fs=require('fs'),path=require('path'),{connection}=require('./cdp.cjs');
const token=process.env.OMR_TEST_TOKEN;if(!token)throw Error('Set OMR_TEST_TOKEN locally; never commit it.');
const backend=process.env.OMR_TEST_BACKEND||'http://127.0.0.1:8100';
const frontend=process.env.OMR_TEST_FRONTEND||'http://localhost:3500';
const sampleDir=process.env.OMR_SAMPLE_DIR;
const out=path.join(__dirname,'../verification');fs.mkdirSync(out,{recursive:true});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function api(url,options={}){const r=await fetch(backend+url,{...options,headers:{Authorization:'Bearer '+token,...options.headers}});if(!r.ok)throw Error(await r.text());return r.json()}
(async()=>{
const health=await(await fetch(backend+'/health')).json();if(health.environment!=='local')throw Error('This mutating browser fixture must run only against the local trial.');
const truth=JSON.parse(fs.readFileSync(path.join(sampleDir,'expected-results.json'),'utf8'));
const test=await api('/api/v1/tests',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'Browser verification · '+Date.now(),date:'2026-11-17',batch:'Hindi Trial',test_code:'01'})});
const v=await(await fetch('http://127.0.0.1:9223/json/version')).json(),browser=await connection(v.webSocketDebuggerUrl),context=await browser.call('Target.createBrowserContext'),target=await browser.call('Target.createTarget',{url:'about:blank',browserContextId:context.browserContextId}),targets=await(await fetch('http://127.0.0.1:9223/json')).json(),page=await connection(targets.find(x=>x.id===target.targetId).webSocketDebuggerUrl);
const checks=[],errors=[];const check=(name,ok)=>{checks.push({name,passed:!!ok});if(!ok)throw Error(name)};
const ev=async expression=>{const r=await page.call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value};
const wait=async expression=>{for(let n=0;n<100;n++){if(await ev(expression))return;await sleep(100)}throw Error('Timed out waiting for UI: '+expression)};
const nav=async hash=>{await page.call('Page.navigate',{url:frontend+'/#'+hash});await wait('!!document.querySelector("h1")')};
const shot=async name=>{const r=await page.call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(r.data,'base64'))};
page.on('Runtime.exceptionThrown',e=>errors.push(e.exceptionDetails.exception?.description||e.exceptionDetails.text));
page.on('Page.javascriptDialogOpening',()=>page.call('Page.handleJavaScriptDialog',{accept:true}).catch(()=>{}));
try{
await page.call('Page.enable');await page.call('Runtime.enable');await page.call('Page.bringToFront');
await nav('tests');await wait('!!document.querySelector("#loginForm")');
await ev('document.querySelector("#loginForm").requestSubmit()');await wait('!!document.querySelector("#testSearch")');
check('One-click local entry authenticates against the real loopback service',true);
await page.call('Page.addScriptToEvaluateOnNewDocument',{source:'sessionStorage.setItem("omr-session",'+JSON.stringify(token)+');window.confirm=()=>true;'});
await page.call('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
await nav('test/'+test.id+'/key');await wait('document.querySelectorAll("#keyInputs select").length===100');
await ev('document.querySelector("#keyInputs select").focus()');
check('Answer key provides 100 explicitly labelled controls',await ev('[...document.querySelectorAll("#keyInputs select")].every(x=>x.getAttribute("aria-label"))'));
const keyDoc=await page.call('DOM.getDocument'),keyInput=await page.call('DOM.querySelector',{nodeId:keyDoc.root.nodeId,selector:'#keyScan'});
await page.call('DOM.setFileInputFiles',{nodeId:keyInput.nodeId,files:[path.join(sampleDir,'sheet-1.png')]});
await ev('document.querySelector("#readKey").click()');await wait('!!document.querySelector("#keyScanPreview img")');
check('Uploaded key is detected as a draft without auto-saving',Object.keys((await api('/api/v1/tests/'+test.id)).keys).length===0&&await ev('document.querySelectorAll("#keyInputs select")[0].value==="1"'));
await ev('document.querySelector("#keyInputs select").value="2";document.querySelector("#keyForm").requestSubmit()');await wait('document.querySelector("#notice").textContent.includes("key saved")');
check('An admin can correct a detected answer before confirmation',(await api('/api/v1/tests/'+test.id)).keys.A[0]===2);
await wait('!!document.querySelector("#keyPaste")');
await ev('document.querySelector("#keyPaste").value='+JSON.stringify(truth.key.join(' '))+';document.querySelector("#applyPaste").click();document.querySelector("#keyForm").requestSubmit()');
await wait('document.querySelector("#notice").textContent.includes("key saved")');check('Form saves a real answer key',(await api('/api/v1/tests/'+test.id)).keys.A.length===100);
await nav('test/'+test.id+'/upload');await wait('!!document.querySelector("#uploadForm")');
const doc=await page.call('DOM.getDocument'),input=await page.call('DOM.querySelector',{nodeId:doc.root.nodeId,selector:'#uploadForm input[type=file]'});
await page.call('DOM.setFileInputFiles',{nodeId:input.nodeId,files:[path.join(sampleDir,'five-sheets.zip')]});
await ev('document.querySelector("#uploadForm").requestSubmit()');
for(let n=0;n<120;n++){const jobs=await api('/api/v1/tests/'+test.id+'/jobs');if(jobs[0]?.status==='completed')break;if(jobs[0]?.status==='failed')throw Error(jobs[0].error);await sleep(250)}
check('Background worker processes all five uploaded sheets',(await api('/api/v1/tests/'+test.id+'/sheets')).length===5);
await nav('test/'+test.id+'/review');await wait('document.querySelectorAll(".open-sheet").length===4');await shot('review-1440');
check('Review queue contains duplicate, faint and double-mark sheets',await ev('document.querySelector("#testContent").textContent.includes("Multiple options")&&document.querySelector("#testContent").textContent.includes("Faint")'));
await ev('document.querySelector(".open-sheet").click()');await wait('!!document.querySelector("#reviewAnswers")');check('Review dialog displays scan and correction controls',await ev('document.querySelector("dialog").open&&document.querySelector(".scan-pane img").complete&&document.querySelectorAll("#reviewAnswers select").length===100'));await shot('sheet-review-1440');
await page.call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape'});await page.call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape'});await wait('!document.querySelector("dialog").open');check('Escape closes native review dialog',true);
await nav('test/'+test.id+'/results');await wait('!!document.querySelector("#resultRows")');
check('Unresolved results are provisional and final export is disabled',await ev('document.querySelector("#testContent").textContent.includes("Provisional")&&document.querySelector("#excel").disabled'));
const sheets=await api('/api/v1/tests/'+test.id+'/sheets');
// Exercise correction through UI: exclude the repeated scan, then approve each remaining page.
for(const s of [sheets.find(s=>s.page===5),...sheets.filter(s=>s.page!==5)]){
 await nav('test/'+test.id+'/review');await wait('!!document.querySelector("#reviewFilter")');
 await ev('document.querySelector("#reviewFilter").value="all";document.querySelector("#reviewFilter").dispatchEvent(new Event("change"));document.querySelector("[data-id=\\"'+s.id+'\\"]").click()');await wait('!!document.querySelector("#reviewAnswers")');
 await ev('document.querySelector("#reviewRoll").value='+JSON.stringify(s.page===4?'10004':s.roll)+';document.querySelector("#reviewReason").value="Verified synthetic sample for browser test";[...document.querySelectorAll("#reviewAnswers select")].forEach((x,i)=>x.value='+JSON.stringify(truth.key)+'[i]);'+(s.page===5?'document.querySelector("#excludeSheet").click()':'document.querySelector("#reviewForm").requestSubmit()'));
 await wait('!document.querySelector("dialog").open');
}
await nav('test/'+test.id+'/results');await wait('!!document.querySelector("#resultRows")');check('Reviewed results include four tied students and enable export',await ev('document.querySelectorAll(".result-student").length===4&&!document.querySelector("#excel").disabled'));await shot('results-1440');
await ev('document.querySelector("#resultSearch").value="Meera";document.querySelector("#resultSearch").dispatchEvent(new Event("input"))');check('Results search filters by student name',await ev('document.querySelectorAll(".result-student").length===1'));
await ev('document.querySelector(".result-student").click()');await wait('!!document.querySelector(".review-form table")');check('Student detail compares all 100 answers against the key',await ev('document.querySelectorAll(".review-form tbody tr").length===100'));await ev('document.querySelector("#closeSheet").click()');
for(const width of [390,768,1440]){
 await page.call('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:false});
 for(const route of ['tests','students','new','test/'+test.id+'/key','test/'+test.id+'/upload','test/'+test.id+'/results','connection']){
  await nav(route);await sleep(180);check(route+' '+width+' fits viewport',await ev('document.documentElement.scrollWidth<=innerWidth'));if(width!==768)await shot(route.replaceAll('/','-')+'-'+width);
 }
}
if(process.env.OMR_STRESS_DIR){
 const stress=await api('/api/v1/tests',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'Browser verification · 100-file intake',date:'2026-11-17',batch:'Hindi Trial',test_code:'01'})});
 await api('/api/v1/tests/'+stress.id+'/keys/A',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({answers:truth.key})});
 await nav('test/'+stress.id+'/upload');await wait('!!document.querySelector("#uploadForm")');
 const d=await page.call('DOM.getDocument'),i=await page.call('DOM.querySelector',{nodeId:d.root.nodeId,selector:'#uploadForm input[type=file]'});
 const files=fs.readdirSync(process.env.OMR_STRESS_DIR).filter(n=>n.endsWith('.png')).map(n=>path.join(process.env.OMR_STRESS_DIR,n));
 await page.call('DOM.setFileInputFiles',{nodeId:i.nodeId,files});
 check('All 100 separate files can be selected in one action',await ev('document.querySelector("#uploadForm input").files.length===100'));
 await ev('document.querySelector("#uploadForm").requestSubmit()');
 for(let n=0;n<180;n++){const jobs=await api('/api/v1/tests/'+stress.id+'/jobs');if(jobs.length===100&&jobs.every(j=>j.status==='completed'))break;await sleep(500)}
 const jobs=await api('/api/v1/tests/'+stress.id+'/jobs');check('100 real upload jobs reach completed processing',jobs.length===100&&jobs.every(j=>j.status==='completed'));
 check('Repeated rolls across 100 separate scans are all held for review',(await api('/api/v1/tests/'+stress.id+'/sheets')).every(s=>s.status==='review'&&s.issues.some(i=>i.type==='duplicate_roll')));
 await ev('document.querySelector("#connectScanner").click()');await wait('!document.querySelector("#stopScanner").hidden');
 check('Browser pairs with the real local USB folder connector',await ev('document.querySelector("#scannerBadge").textContent.includes("Watching")'));
 const pair=await(await fetch('http://127.0.0.1:8101/pair',{headers:{Origin:frontend}})).json();
 const status=await(await fetch('http://127.0.0.1:8101/status',{headers:{Origin:frontend,Authorization:'Bearer '+pair.pair_token}})).json();
 fs.copyFileSync(path.join(sampleDir,'sheet-2.png'),path.join(status.folder,'browser-scan-'+Date.now()+'.png'));
 for(let n=0;n<80;n++){const j=await api('/api/v1/tests/'+stress.id+'/jobs');if(j.length===101&&j.every(x=>x.status==='completed'))break;await sleep(250)}
 check('A new scan-folder file uploads and processes automatically',(await api('/api/v1/tests/'+stress.id+'/jobs')).length===101);
 await shot('scanner-live-intake');await ev('document.querySelector("#stopScanner").click()');
 await sleep(200);
 const stopped=await(await fetch('http://127.0.0.1:8101/status',{headers:{Origin:frontend,Authorization:'Bearer '+pair.pair_token}})).json();
 check('Disconnect stops automatic intake',!stopped.watching);
}
check('No browser runtime exceptions',errors.length===0);
}finally{fs.writeFileSync(path.join(out,'checks.json'),JSON.stringify({checks,errors,test_id:test.id,limits:'Real local API/worker and synthetic sheets. No Supabase/Render deployment or real scanner accuracy claim.'},null,2));await browser.call('Target.disposeBrowserContext',{browserContextId:context.browserContextId});page.close();browser.close();console.log(JSON.stringify({passed:checks.filter(x=>x.passed).length,total:checks.length,errors}))}
})().catch(e=>{console.error(e.message);process.exitCode=1});
