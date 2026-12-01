let pairToken='';
const url=()=>window.OMR_CONFIG.scannerUrl||'http://127.0.0.1:8101';
async function request(path,options={}){
  const response=await fetch(url()+path,{...options,signal:AbortSignal.timeout(path==='/session'?20000:5000),
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+pairToken,...options.headers}});
  const data=await response.json();if(!response.ok)throw Error(data.detail||'Scanner connector request failed');return data;
}
export async function stopScanner(){if(pairToken){try{await request('/stop',{method:'POST'})}catch{}}}

export function mountScanner(test,turn,helpers){
  const {esc,state,getToken,getRevision,toast}=helpers;
  const panel=document.createElement('section');panel.className='panel';panel.id='scannerPanel';
  panel.innerHTML=`<div class="panel-title"><h2>USB scanner · live intake</h2><span id="scannerBadge">${state('Not connected','queued')}</span></div><div class="panel-body"><div class="scanner-layout"><div><h3>Scan a sheet. Receive it here.</h3><p class="scanner-message">Connect the local scanner helper, then scan using your scanner software. Each completed file is uploaded to this test automatically.</p><p class="scanner-folder" id="scannerFolder"></p></div><div class="toolbar"><button type="button" class="secondary" id="connectScanner" ${!Object.keys(test.keys).length?'disabled':''}>Connect scanner</button><button type="button" class="secondary" id="startScanner" hidden>Start scan</button><button type="button" class="quiet" id="stopScanner" hidden>Disconnect</button></div></div><label class="scanner-checkbox"><input type="checkbox" id="includeExisting">Also upload files already in the scan folder</label><p id="scannerMessage" role="status" class="scanner-message">The scanner helper must run on the Windows computer connected by USB. Direct scan requires a configured NAPS2 driver/profile.</p><div class="scanner-events" id="scannerEvents"></div></div>`;
  const history=document.querySelector('#jobs')?.closest('.panel');
  if(history)history.before(panel);else document.querySelector('#testContent').append(panel);
  let timer=null,inFlight=false;
  const message=(text,error=false)=>{const el=panel.querySelector('#scannerMessage');el.textContent=text;el.classList.toggle('error',error)};
  function draw(data){
    const own=data.watching&&data.test_id===test.id;
    panel.querySelector('#scannerBadge').innerHTML=state(own?'Watching folder':data.watching?'Another test connected':'Helper ready',own?'ready':'queued');
    panel.querySelector('#scannerFolder').textContent='Scanner save folder: '+data.folder;
    panel.querySelector('#stopScanner').hidden=!own;
    panel.querySelector('#startScanner').hidden=!own;
    panel.querySelector('#startScanner').disabled=!data.direct_scan_configured||data.scan_running;
    panel.querySelector('#startScanner').textContent=data.scan_running?'Scanning…':'Start scan';
    panel.querySelector('#connectScanner').textContent=own?'Reconnect':'Connect scanner';
    if(own){message(data.direct_scan_configured?'Live intake is on. Start scanning here or from your scanner software.':'Live intake is on. Set your scanner software to save one PDF/image per page into this folder. Configure NAPS2 to enable “Start scan”.')}
    panel.querySelector('#scannerEvents').innerHTML=own&&data.events.length?'<div class="table-scroll"><table><thead><tr><th>SCAN FILE</th><th>INTAKE</th></tr></thead><tbody>'+data.events.map(e=>'<tr><td style="white-space:normal">'+esc(e.file)+(e.message?'<small>'+esc(e.message)+'</small>':'')+'</td><td>'+state(e.status,e.status==='uploaded'?'ready':e.status==='retrying'||e.status==='scan_failed'||e.status==='wrong_format'?'review':'queued')+'</td></tr>').join('')+'</tbody></table></div>':'';
  }
  async function refresh(){
    if(turn!==getRevision()){clearInterval(timer);return}
    if(inFlight)return;inFlight=true;
    try{const data=await request('/status');if(turn===getRevision())draw(data)}catch(error){if(turn===getRevision())message('Scanner helper unavailable. Run python scanner_connector.py on this computer and reconnect.',true)}finally{inFlight=false}
  }
  async function pair(){const r=await request('/pair');pairToken=r.pair_token}
  panel.querySelector('#connectScanner').onclick=async e=>{
    const button=e.target;button.disabled=true;
    try{
      await pair();const data=await request('/session',{method:'POST',body:JSON.stringify({test_id:test.id,token:await getToken(),include_existing:panel.querySelector('#includeExisting').checked})});
      if(turn!==getRevision())return;draw(data);toast('Scanner folder connected to this test');
      clearInterval(timer);timer=setInterval(refresh,2000);
    }catch(error){message(error.message==='Failed to fetch'?'Scanner helper unavailable. Run python scanner_connector.py on this computer.':error.message,true)}finally{button.disabled=false}
  };
  panel.querySelector('#stopScanner').onclick=async()=>{try{draw(await request('/stop',{method:'POST'}));message('Live intake stopped. Scanner software may still be scanning; stop it there if needed.')}catch(e){message(e.message,true)}};
  panel.querySelector('#startScanner').onclick=async e=>{e.target.disabled=true;try{await request('/scan',{method:'POST'});message('Scan started. Each saved page will appear as it uploads.');await refresh()}catch(error){message(error.message,true);e.target.disabled=false}};
  // Reattach status when returning to the upload page without restarting intake.
  pair().then(()=>{refresh();timer=setInterval(refresh,2000)}).catch(()=>{});
}
