/* Download volume of the orders list, measured in a real browser against a
   stateful local server that speaks the Realtime Database stream protocol.
   RB_TEST_REPORT_ONLY=1 prints the numbers without asserting (older builds).
   RB_TEST_NO_INDEX=1 answers like a server whose rules lack the updatedAt index. */
const {chromium}=require('playwright'),fs=require('fs'),path=require('path'),http=require('http'),assert=require('node:assert/strict');
const {installSecureAuthMock}=require('./secure-auth-mock');
const root=process.env.RB_TEST_ROOT||path.resolve(__dirname,'../..'),origin='http://127.0.0.1:8014',report=!!process.env.RB_TEST_REPORT_ONLY,indexed=!process.env.RB_TEST_NO_INDEX;
const pause=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const db={work:{id:'GR_QA',name:'Live QA',product:'So Pink',type:'ยิงแอด',status:'inprogress',assignee:'DOM',updatedAt:Date.now()-1000,_syncRevision:1,submitLinks:['https://example.test/work']}};
 for(let i=0;i<400;i++)db['other'+i]={id:'QA_OTHER'+i,name:'x'.repeat(400),status:'done',assignee:'JAM',updatedAt:Date.now()-(i<3?1:30)*86400000/2,_syncRevision:1};
 let etag=1,refuse=false;const clients=new Set(),stat={gets:0,streams:0,full:0,delta:0},errors=[],writes=[];
 const reset=()=>{const old={...stat};Object.keys(stat).forEach(k=>stat[k]=0);return old;};
 const frame=(event,data)=>`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
 const send=(event,data)=>{const text=frame(event,data);clients.forEach(c=>{c.write(text);if(event!=='keep-alive')stat.delta+=Buffer.byteLength(text);});};
 const select=u=>u.searchParams.has('orderBy')?Object.fromEntries(Object.entries(db).filter(([,o])=>o.updatedAt>=Number(u.searchParams.get('startAt')))):db;
 const server=http.createServer((req,res)=>{
  if(refuse){res.writeHead(503,{'access-control-allow-origin':'*'});res.end();return;}
  res.writeHead(200,{'content-type':'text/event-stream','cache-control':'no-store','access-control-allow-origin':'*'});
  const u=new URL(req.url,'http://x');if(u.searchParams.has('orderBy')&&!indexed){res.end();return;}const text=frame('put',{path:'/',data:select(u)});stat.streams++;stat.full+=Buffer.byteLength(text);res.write(text);clients.add(res);req.on('close',()=>clients.delete(res));
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const port=server.address().port;
 const beat=setInterval(()=>send('keep-alive',null),5000);
 const browser=await chromium.launch({headless:true,args:['--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests'],channel:process.env.RB_TEST_BROWSER_CHANNEL||'chrome'});
 try{
  const ctx=await browser.newContext();
  await ctx.addInitScript(()=>{window.__nativeEventSource=window.EventSource;});
  await ctx.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin===`http://127.0.0.1:${port}`)return route.continue();if(u.origin!==origin)return route.abort();const f=path.resolve(root,'.'+u.pathname);return f.startsWith(root+path.sep)&&fs.existsSync(f)?route.fulfill({path:f}):route.fulfill({status:404,body:''});});
  await installSecureAuthMock(ctx,{role:'sup',name:'View'});
  await ctx.addInitScript(port=>{const Native=window.__nativeEventSource;const Live=function(url){return new Native(String(url).replace(/^https:\/\/[^/]+/,'http://127.0.0.1:'+port));};Live.CLOSED=2;Object.defineProperty(window,'EventSource',{value:Live,configurable:true});},port);
  await ctx.route(/firebaseio\.com\/orders(?:\/[^?]+)?\.json/,async route=>{const r=route.request(),k=new URL(r.url()).pathname.split('/')[2]?.replace('.json','');
   if(r.method()==='GET'){const u=new URL(r.url());if(u.searchParams.has('orderBy')&&!indexed)return route.fulfill({status:400,headers:{'access-control-allow-origin':'*'},json:{error:'Index not defined, add ".indexOn": "updatedAt"'}});const body=JSON.stringify(k?db[k]||null:select(u));if(!k){if(!u.searchParams.has('orderBy'))stat.gets++;stat.full+=Buffer.byteLength(body);}return route.fulfill({headers:{ETag:'"'+etag+'"','access-control-expose-headers':'ETag'},contentType:'application/json',body});}
   if(r.headers()['if-match']&&r.headers()['if-match']!=='"'+etag+'"')return route.fulfill({status:412,body:''});
   if(r.method()==='DELETE')delete db[k];else if(r.method()==='PATCH')db[k]={...db[k],...r.postDataJSON()};else db[k]=r.postDataJSON();
   etag++;writes.push(k);send('put',{path:'/'+k,data:db[k]||null});return route.fulfill({json:db[k]||null});});
  const edit=(k,patch)=>{db[k]={...db[k],...patch,updatedAt:Date.now(),_syncRevision:db[k]._syncRevision+1};etag++;send('patch',{path:'/'+k,data:patch.status?{status:patch.status,updatedAt:db[k].updatedAt,_syncRevision:db[k]._syncRevision}:{...patch,updatedAt:db[k].updatedAt}});};
  const fullSize=Buffer.byteLength(JSON.stringify(db));
  const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+'/index.html',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.lpORD?.().some(o=>o.id==='GR_QA')&&window._rbUser?.role==='sup');await pause(6000);
  const open=reset();console.log('open page        ',JSON.stringify(open),'full copies',(open.full/fullSize).toFixed(1));
  for(let i=0;i<20;i++){edit('other'+i,{status:i%2?'review':'inprogress'});await pause(400);}
  await page.waitForFunction(()=>lpORD().find(o=>o.id==='QA_OTHER19').status==='review',{},{timeout:20000});await pause(1000);
  const edits=reset();console.log('20 remote edits  ',JSON.stringify(edits),'full copies',(edits.full/fullSize).toFixed(1));
  for(let i=0;i<10;i++){await page.evaluate(()=>{window.dispatchEvent(new Event('focus'));document.dispatchEvent(new Event('visibilitychange'));window.fbRefreshOrders();});await pause(500);}
  const focus=reset();console.log('10 returns to tab',JSON.stringify(focus),'full copies',(focus.full/fullSize).toFixed(1));
  await pause(Number(process.env.RB_TEST_IDLE_MS||80000));
  const idle=reset();console.log('idle             ',JSON.stringify(idle),'full copies',(idle.full/fullSize).toFixed(1));
  if(!report){
   assert(open.full<=fullSize*1.1,'opening the page downloads one copy: '+open.full/fullSize);
   for(const [name,s] of Object.entries({edits,focus,idle}))assert.equal(s.full,0,name+' must not download the whole list again');
   // Local edit reaches the server and removals reach the page.
   await page.evaluate(()=>{const rows=lpORD();rows.find(o=>o.id==='GR_QA').camp1='from page';spORD(rows);});
   await page.waitForFunction(()=>window.rbOrderSync.pendingCount()===0);assert.equal(db.work.camp1,'from page');
   delete db.other5;etag++;send('put',{path:'/other5',data:null});await page.waitForFunction(()=>!lpORD().some(o=>o.id==='QA_OTHER5'));
   // The background planner check uses the shared copy.
   reset();await page.evaluate(()=>window.rbOrderPlanner.run());assert.equal(reset().full,0,'the planner must not download the list');
   // An expired token reconnects by itself, once.
   reset();send('auth_revoked','credential is no longer valid');clients.forEach(c=>c.end());
   await page.waitForFunction(()=>!rbOrdersLive.live(),{},{timeout:5000});edit('other7',{status:'waiting'});
   await page.waitForFunction(()=>rbOrdersLive.live()&&lpORD().find(o=>o.id==='QA_OTHER7').status==='waiting',{},{timeout:20000});await pause(2000);
   const again=reset();assert.equal(again.streams,1);assert(again.full<=fullSize*(indexed?.05:1.1),'token renewal asks only for recent changes: '+again.full/fullSize);
   // A second tab reads the shared copy kept current by the first one.
   const second=await ctx.newPage();second.on('pageerror',e=>errors.push(e.message));await second.goto(origin+'/index.html',{waitUntil:'domcontentloaded'});
   await second.waitForFunction(()=>window.lpORD?.().some(o=>o.id==='GR_QA')&&window._rbUser?.role==='sup');await pause(6000);
   const tab=reset();console.log('second tab       ',JSON.stringify(tab),'full copies',(tab.full/fullSize).toFixed(1));assert.equal(tab.full,0,'a second tab uses the saved copy');
   
   edit('other8',{status:'waiting'});await second.waitForFunction(()=>lpORD().find(o=>o.id==='QA_OTHER8').status==='waiting',{},{timeout:20000});
   for(let i=0;i<5;i++){await second.evaluate(()=>window.fbRefreshOrders());await pause(300);}
   const both=reset();assert.equal(both.full,0,'a second tab must not download the list for each refresh');await second.close();
   // Opening again asks only for changes, including those made meanwhile.
   await page.evaluate(()=>rbOrdersLive.save());edit('other11',{status:'waiting'});await pause(1500);reset();await page.reload({waitUntil:'domcontentloaded'});db.other12={...db.other12,status:'waiting',updatedAt:Date.now(),_syncRevision:2};etag++;
   await page.waitForFunction(()=>window.rbOrdersLive?.live()&&['QA_OTHER11','QA_OTHER12'].every(id=>lpORD().find(o=>o.id===id).status==='waiting')&&lpORD().length>390,{},{timeout:20000});await pause(3000);
   const reopened=reset();console.log('open again       ',JSON.stringify(reopened),'full copies',(reopened.full/fullSize).toFixed(2));assert(reopened.full<=fullSize*(indexed?.1:1.1),'opening again');
   // Without a stream the page still receives other people's changes.
   // (Without the index this deliberately waits five minutes between full reads.)
   if(indexed){refuse=true;clients.forEach(c=>c.end());await pause(500);db.other9={...db.other9,status:'waiting',updatedAt:Date.now(),_syncRevision:db.other9._syncRevision+1};etag++;
   await page.bringToFront();await page.waitForFunction(()=>lpORD().find(o=>o.id==='QA_OTHER9').status==='waiting',{},{timeout:130000});const down=reset();console.log('stream refused   ',JSON.stringify(down));assert.equal(down.gets,0);
   refuse=false;await page.waitForFunction(()=>rbOrdersLive.live(),{},{timeout:90000});}
   assert(writes.every(k=>k==='work'),'unrelated jobs must never be written');assert.deepEqual(errors,[]);
   console.log('PASS live orders: one full copy, record-sized updates, idle and focus reads avoided, token renewal, second tab and fallback');
  }
 }finally{clearInterval(beat);await browser.close();clients.forEach(c=>c.end());server.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
