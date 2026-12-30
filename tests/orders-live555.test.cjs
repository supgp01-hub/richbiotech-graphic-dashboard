const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('node:assert/strict');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8'),tick=ms=>new Promise(r=>setTimeout(r,ms||30));
const same=(a,b)=>assert.deepEqual(JSON.parse(JSON.stringify(a)),b);
function page({indexed=true}={}){
 const p={sources:[],store:{},now:1e12,changed:[],fallback:0,gets:[],server:{},ready:true};
 class FakeDate extends Date{static now(){return p.now;}}
 class Source{constructor(url){this.url=url;this.readyState=1;this.on={};p.sources.push(this);}addEventListener(n,f){this.on[n]=f;}close(){this.readyState=2;}emit(type,data){this.on[type]({type,data:JSON.stringify(data)});}}
 const auth={ready:Promise.resolve(),urlWithAuth:u=>u+'&auth=qa',fetch:async url=>{const u=new URL(url),from=u.searchParams.get('startAt'),one=u.pathname.match(/orders\/(.+)\.json/);p.gets.push(u.pathname+(from===null?'':'?from='+from));
  if(from!==null&&!indexed)return{ok:false,status:400,json:async()=>({error:'Index not defined'})};
  const body=one?p.server[one[1]]||null:from===null?p.server:Object.fromEntries(Object.entries(p.server).filter(([,o])=>o.updatedAt>=Number(from)));return{ok:true,status:200,json:async()=>JSON.parse(JSON.stringify(body))};}};
 const c={window:{rbFirebaseAuth:auth,rbOnlineConsistency:{touch(){},lastRead:()=>1}},navigator:{onLine:true},localStorage:{getItem:k=>p.store[k]??null,setItem:(k,v)=>p.store[k]=v,removeItem:k=>delete p.store[k]},EventSource:Source,Date:FakeDate,setTimeout:(f,ms)=>setTimeout(f,ms>20000?ms:Math.min(ms,5)),clearTimeout,setInterval:()=>0,clearInterval(){},AbortController,encodeURIComponent,console};
 vm.createContext(c);vm.runInContext(read('snippets/orders-live-v1.js'),c);p.live=c.window.rbOrdersLive;
 p.start=()=>p.live.start({auth:()=>Promise.resolve(auth),allowed:()=>true,changed:f=>p.changed.push(f),fallback:()=>p.fallback++});
 p.full=()=>p.gets.filter(x=>x==='/orders.json').length;return p;
}
(async()=>{
 let p=page(),live=p.live;p.server={a:{id:'A',n:1,updatedAt:p.now},b:{id:'B',list:['x'],updatedAt:1},old:{id:'OLD',updatedAt:2}};
 assert.equal(live.gate(false),'wait','a page that does not yet know its role waits instead of downloading');
 p.start();assert.equal(live.gate(true),'wait');let served;live.read((e,d)=>served=d);await tick();assert.equal(p.sources.length,1);
 let s=p.sources[0];s.onopen();s.emit('put',{path:'/',data:p.server});assert.equal(live.gate(true),'fresh');same(p.changed,[true]);same(served,p.server);assert.equal(p.full(),0,'readers share the opening stream');
 s.emit('patch',{path:'/a',data:{n:2,'deep/child':3}});s.emit('put',{path:'/b/list',data:null});s.emit('put',{path:'/c',data:{id:'C',updatedAt:p.now}});
 same(live.data(),{a:{id:'A',n:2,deep:{child:3},updatedAt:p.now},b:{id:'B',updatedAt:1},c:{id:'C',updatedAt:p.now},old:{id:'OLD',updatedAt:2}});
 s.emit('put',{path:'/c',data:null});assert.equal(live.data().c,undefined,'server deletions propagate');
 const copy=live.data();copy.a.deep.child=99;assert.equal(live.data().a.deep.child,3,'callers cannot corrupt the live copy');
 p.start();assert.equal(p.sources.length,1,'an existing connection is reused');
 live.read((e,d)=>served=d);await tick();assert.equal(served.a.n,2);assert.equal(p.gets.length,0,'a live copy answers every reader');
 assert.equal(live.gate(false),'fresh');p.now+=76000;assert.equal(live.gate(true),'','silence means the caller must read');assert.equal(live.gate(false),'');
 s.emit('keep-alive',null);assert.equal(live.gate(true),'fresh');

 // Token renewal asks only for changes; older records stay.
 p.server={a:{id:'A',n:5,updatedAt:p.now},b:{id:'B',updatedAt:1},old:{id:'OLD',updatedAt:2}};
 s.emit('auth_revoked','expired');assert.equal(live.live(),false);assert.equal(p.fallback,0);await tick(60);assert.equal(p.sources.length,2);
 s.emit('put',{path:'/',data:{}});assert.equal(live.live(),false,'a closed connection cannot change data');
 s=p.sources[1];const from=Number(new URL(s.url).searchParams.get('startAt'));assert(from>0&&p.now-from>=43200000,'looks back for devices with a slow clock');
 s.emit('put',{path:'/',data:{a:p.server.a}});same(live.data(),p.server);assert.equal(p.full(),0);
 // A partial change to a record not yet seen on this connection reads that record.
 p.server.old={id:'OLD',status:'done',updatedAt:p.now};s.emit('put',{path:'/old/status',data:'done'});await tick();same(live.data().old,p.server.old);
 // Leaving the query window is not a deletion.
 s.emit('put',{path:'/a',data:null});await tick();same(live.data().a,p.server.a);
 // A record dated in the future must not hide changes made while this page was away.
 s.emit('put',{path:'/future',data:{id:'F',updatedAt:p.now+9e9}});const left=p.now;p.now+=3*86400000;p.server.future={id:'F',updatedAt:left+9e9};s.onerror();await tick(60);
 s=p.sources[p.sources.length-1];assert(Number(new URL(s.url).searchParams.get('startAt'))<=left-43200000,'asks from the last confirmed moment');s.emit('put',{path:'/',data:{}});
 // Repeated failure uses the fallback, still without a full download.
 p.server.b={id:'B',n:9,updatedAt:p.now};s.onerror();p.sources.length=0;live.read((e,d)=>served=d);await tick(60);
 if(p.sources[0]){p.sources[0].emit('put',{path:'/',data:{b:p.server.b}});await tick();}assert.equal(served.b.n,9);assert.equal(p.full(),0);live.stop();

 // Rules without the index: one full stream, never a query stream.
 p=page({indexed:false});p.server={a:{id:'A',updatedAt:p.now}};p.start();await tick();p.sources[0].emit('put',{path:'/',data:p.server});
 p.sources[0].emit('auth_revoked','expired');await tick(60);assert(!/orderBy/.test(p.sources[1].url),'full copy when the server cannot answer by date');
 p.sources[1].emit('put',{path:'/',data:{b:{id:'B'}}});same(p.live.data(),{b:{id:'B'}});p.live.stop();

 // First connection fails twice: only then the caller falls back.
 p=page();p.start();await tick();p.sources[0].onerror();assert.equal(p.fallback,0);await tick(60);p.sources[1].onerror();assert.equal(p.fallback,1);p.live.stop();

 const html=read('index.html'),planner=read('snippets/order-planner-v1.js');
 assert(html.includes("if(document.hidden){if(!window.rbOrdersLive.gate(true))fbStopNetwork();return;}"),'switching windows must not discard a download in progress');
 assert(html.includes("path==='/orders'&&window.rbOrdersLive&&window.rbOrdersLive.read(cb)"),'every reader of the whole list shares one copy');
 const c={window:{_rbUser:{}},document:{hidden:false},n:0,Date:{now:()=>c.t},t:1e12};vm.createContext(c);const at=planner.indexOf('function runBackgroundWorker(){');vm.runInContext('function runWorker(){n++}'+planner.slice(at,planner.indexOf('\n',at)),c);
 for(let i=0;i<60;i++){c.runBackgroundWorker();c.t+=60000;}assert.equal(c.n,12,'planner drafts are read every five minutes');

 // A save that waited offline is dated when it arrives, so other devices notice it.
 const w={window:{},Response,setTimeout};vm.createContext(w);vm.runInContext(read('snippets/safe-order-write-v1.js'),w);let put;
 await w.window.rbSafeOrderWrite.write('/orders/x',{method:'PUT',body:JSON.stringify({id:'X',updatedAt:5})},async(u,o)=>{if(o.method==='PUT'){put=JSON.parse(o.body);return new Response('{}');}return new Response('null',{headers:{ETag:'e'}});});
 assert(Date.now()-put.updatedAt<5000);
 console.log('PASS orders live connection: shared copy, deltas, resume by date, partial changes, missing index, token renewal and fallback');
})().catch(e=>{console.error(e);process.exitCode=1});
