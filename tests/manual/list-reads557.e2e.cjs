/* Download volume of the shared lists, measured in a real browser against a
   stateful local server that answers version questions like the Realtime Database.
   RB_TEST_REPORT_ONLY=1 prints the numbers without asserting (older builds). */
const {chromium}=require('playwright'),fs=require('fs'),path=require('path'),crypto=require('crypto'),assert=require('node:assert/strict');
const {installSecureAuthMock}=require('./secure-auth-mock');
const root=process.env.RB_TEST_ROOT||path.resolve(__dirname,'../..'),origin='http://127.0.0.1:8016',report=!!process.env.RB_TEST_REPORT_ONLY,pause=ms=>new Promise(r=>setTimeout(r,ms));
const LISTS=['content_tracker_v2','content_submissions_v1','order_planner/drafts','specialwork','specialwork_v2/items'];
(async()=>{
 const key=v=>'k_'+Buffer.from(String(v)).toString('base64').replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
 const db={content_tracker_v2:{items:Array.from({length:1500},(_,i)=>({id:'ct'+i,brand:'So Pink',script:'บท '+i+' '+'x'.repeat(300),updatedAt:new Date().toISOString()})),updatedAt:1},
  content_submissions_v1:{staff:Object.fromEntries(Array.from({length:300},(_,i)=>[key('ct'+i),{rowId:'ct'+i,ownerUid:'staff',ownerName:'JAM',text:'ข้อความ '+i+' '+'y'.repeat(300),updatedAt:Date.now(),revision:1}]))},
  'order_planner/drafts':Object.fromEntries(Array.from({length:200},(_,i)=>['d'+i,{id:'d'+i,name:'ร่าง '+i,status:'draft',scheduledDate:'2099-01-01',note:'z'.repeat(900),createdAt:1,updatedAt:1}])),
  specialwork:Array.from({length:60},(_,i)=>({id:'s'+i,empName:'JAM',note:'n'.repeat(200),createdAt:i})),'specialwork_v2/items':Object.fromEntries(Array.from({length:60},(_,i)=>['v'+i,{id:'v'+i,empName:'JAM',note:'n'.repeat(200),createdAt:i}]))};
 const stat={};let log=[];const writes=[];
 const count=()=>{const old=Object.fromEntries(LISTS.map(p=>[p,stat[p]||{asked:0,full:0,KB:0}]));LISTS.forEach(p=>stat[p]={asked:0,full:0,KB:0});return old;};count();
 const show=(name,s)=>console.log(name.padEnd(26),LISTS.map(p=>p.replace(/_v\d$/,'')+' '+s[p].full+'/'+s[p].asked).join(' · '),'·',LISTS.reduce((n,p)=>n+s[p].KB,0).toFixed(0)+' KB');
 const browser=await chromium.launch({headless:true,channel:process.env.RB_TEST_BROWSER_CHANNEL||'chrome'});
 try{
  const ctx=await browser.newContext(),errors=[];
  await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==origin)return r.abort();const f=path.resolve(root,'.'+decodeURIComponent(u.pathname));return f.startsWith(path.resolve(root)+path.sep)&&fs.existsSync(f)&&fs.statSync(f).isFile()?r.fulfill({path:f}):r.fulfill({status:404,body:''});});
  await installSecureAuthMock(ctx,{role:'sup',name:'View',orders:[{id:'GR_QA',name:'QA',status:'done',assignee:'JAM',updatedAt:1}]});
  await ctx.route(/firebaseio\.com\//,async route=>{const q=route.request(),u=new URL(q.url()),p=u.pathname.replace(/^\/|\.json$/g,'');if(!LISTS.includes(p))return route.fallback();
   const cors={'access-control-allow-origin':'*','access-control-expose-headers':'ETag','access-control-allow-headers':'*'};
   assert.equal(u.searchParams.get('auth'),'qa-id-token');const body=JSON.stringify(db[p]),tag=crypto.createHash('sha1').update(body).digest('base64'),h=q.headers();
   if(q.method()==='PUT'){if(h['if-match']&&h['if-match']!==tag)return route.fulfill({status:412,headers:cors,body:''});db[p]=q.postDataJSON();writes.push(p);return route.fulfill({headers:cors,json:db[p]});}
   if(q.method()!=='GET')return route.fulfill({headers:cors,json:null});
   const s=stat[p];s.asked++;if(h['if-none-match']===tag)return route.fulfill({status:304,headers:{...cors,ETag:tag}});s.full++;s.KB+=Buffer.byteLength(body)/1024;return route.fulfill({status:200,contentType:'application/json',headers:h['x-firebase-etag']?{...cors,ETag:tag}:cors,body});});
  const start=async()=>{const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(origin+'/index.html',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>window._rbUser?.role==='sup'&&window._ctCloudRows?.length===1500);await pause(7000);return page;};
  const links=async page=>{await page.evaluate(()=>showTab('team',document.querySelector('.nav-btn')));const find=()=>[...document.querySelectorAll('.gsnav-btn')].find(b=>b.textContent.includes('รวมลิงก์'));await page.waitForFunction(find);await page.evaluate('('+find+')().click()');};
  let page=await start();const first=count();show('first opening',first);
  await links(page);await page.waitForFunction(()=>document.querySelectorAll('#ct-tbody tr').length>5);await pause(4000);const enter=count();show('open the links page',enter);
  await pause(65000);const idle=count();show('65 s without changes',idle);
  // Another device changes a script, a text and a special job: each must appear by itself.
  db.content_tracker_v2.items[0].script='แก้จากเครื่องอื่น';db.content_tracker_v2.updatedAt=2;const at=Date.now();
  await page.waitForFunction(()=>window._ctCloudRows[0].script==='แก้จากเครื่องอื่น',{},{timeout:report?9000:15000}).catch(e=>{if(!report)throw e;});console.log('tracker change visible after',Date.now()-at,'ms');
  db.content_submissions_v1.staff[key('ct1')].text='ข้อความใหม่จากเครื่องอื่น';await page.waitForFunction(()=>window.ctSubmissions.entries('ct1')[0]?.text==='ข้อความใหม่จากเครื่องอื่น',{},{timeout:40000});
  db.specialwork[0].note='งานพิเศษแก้แล้ว';await page.waitForFunction(()=>(localStorage.getItem('rb_specialwork_v1')||'').includes('งานพิเศษแก้แล้ว'),{},{timeout:70000});const changed=count();show('three remote changes',changed);
  // A save from this page keeps every other row and does not disturb later checks.
  if(!report){await page.evaluate(()=>{const rows=window._ctCloudRows.slice();rows[2]={...rows[2],script:'บันทึกจากหน้านี้',updatedAt:new Date().toISOString()};return window.ctPersistContent(rows);});await page.waitForFunction(()=>!window.ctPendingCount());
   assert.equal(db.content_tracker_v2.items.length,1500);assert.equal(db.content_tracker_v2.items[2].script,'บันทึกจากหน้านี้');assert.equal(db.content_tracker_v2.items[0].script,'แก้จากเครื่องอื่น');await pause(12000);assert.equal(await page.evaluate(()=>window._ctCloudRows[2].script),'บันทึกจากหน้านี้');}
  await pause(1000);count();await page.close();page=await start();const reopen=count();show('open the page again',reopen);
  if(!report){
   LISTS.forEach(p=>{assert(first[p].full<=1,p+' is downloaded once');assert.equal(idle[p].full,0,p+' is not repeated while idle');assert.equal(reopen[p].full,0,p+' is not repeated on the next opening');});
   assert.equal(enter.content_tracker_v2.full,0,'the links page uses the list already downloaded');assert.equal(changed.content_tracker_v2.full,1);
   assert.equal(await page.evaluate(()=>window._ctCloudRows[2].script),'บันทึกจากหน้านี้');assert.deepEqual(errors,[]);console.log('shared lists: one copy, live updates and saves PASS');
  }else console.log('errors',errors.length);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
