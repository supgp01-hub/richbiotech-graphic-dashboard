const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync('snippets/conditional-read-v1.js','utf8'),DB='https://db.example';
const tick=()=>new Promise(r=>setTimeout(r,5));
function store(){const data=new Map();const req=(run,after)=>{const r={};setTimeout(()=>{r.result=run();(r.onsuccess||(()=>{}))();},0);return r;};
 return {data,indexedDB:{open:()=>{const r={};setTimeout(()=>{r.result={transaction:()=>({objectStore:()=>({get:k=>req(()=>data.get(k)),put:(v,k)=>req(()=>data.set(k,v)),delete:k=>req(()=>data.delete(k)),openCursor:()=>req(()=>null)})})};r.onsuccess();},0);return r;}}};}
function page(disk,server){const listeners={},window={indexedDB:disk&&disk.indexedDB,navigator:{onLine:true},addEventListener:(n,f)=>listeners[n]=f};
 vm.runInNewContext(source,{window,Response,setTimeout,Promise,Object,Date,Number,String});
 const read=(path,options={},uid='u1')=>window.rbConditionalRead.read(new URL(DB+path),options,uid,opts=>server(path,opts||{}));return {window,read,listeners};}
function backend(){const s={value:{a:'x'.repeat(3000)},rev:1,log:[],deny:false,refuse:false,hold:null};
 s.fetch=async(path,o)=>{const h=o.headers||{};s.log.push({path,h});if(s.refuse&&h['If-None-Match'])throw new TypeError('Failed to fetch');if(s.deny)return new Response('{"error":"Permission denied"}',{status:401});
  const tag='t'+s.rev,body=JSON.stringify(s.value);if(s.hold)await s.hold;if(h['If-None-Match']===tag)return new Response(null,{status:304,headers:{ETag:tag}});return new Response(body,{status:200,headers:h['X-Firebase-ETag']?{ETag:tag}:{}});};return s;}
(async()=>{
 const disk=store(),b=backend(),p=page(disk,b.fetch),path='/content_tracker_v2.json';
 let r=await p.read(path);assert.deepEqual(await r.json(),b.value);assert.equal(r.headers.get('X-RB-Unchanged'),null);await tick();
 r=await p.read(path);assert.equal(r.status,200);assert.equal(r.ok,true);assert.equal(r.headers.get('X-RB-Unchanged'),'1');assert.deepEqual(await r.json(),b.value,'an unchanged list has the same content');
 b.value={a:'y'.repeat(3000)};b.rev=2;r=await p.read(path);assert.deepEqual(await r.json(),b.value,'a change is delivered at once');await tick();
 // Opening the page again uses the saved copy, only after the server confirms it.
 const again=page(disk,b.fetch);b.log.length=0;r=await again.read(path);assert.equal(b.log.length,1);assert.equal(b.log[0].h['If-None-Match'],'t2');assert.deepEqual(await r.json(),b.value);
 // Another account never receives this account's copy, and a refusal stays a refusal.
 b.log.length=0;await again.read(path,{},'u2');assert.equal(b.log[0].h['If-None-Match'],undefined);
 b.deny=true;r=await again.read(path);assert.equal(r.status,401);b.deny=false;
 // Writes, conditional saves, filtered reads and other lists pass untouched.
 for(const [url,o] of [[path,{method:'PUT',body:'1'}],[path,{headers:{'if-match':'q'}}],[path+'?orderBy=%22a%22',{}],['/orders.json',{}],['/orders/x.json',{}],['/auth_users/u.json',{}]]){b.log.length=0;await again.read(url,o);assert.equal(b.log[0].h['X-Firebase-ETag'],undefined,url);}
 // A save flow that asks for the version receives it, also when unchanged.
 r=await again.read(path,{headers:{'X-Firebase-ETag':'true'}});assert.equal(r.headers.get('ETag'),'t2');
 // An older answer finishing late must not replace a newer copy.
 const late=page(null,b.fetch);let release;b.hold=new Promise(f=>release=f);const old=late.read(path);await tick();b.hold=null;b.value={a:'z'.repeat(3000)};b.rev=3;await late.read(path);await tick();release();await old;await tick();
 r=await late.read(path);assert.deepEqual(await r.json(),b.value);assert.equal(r.headers.get('X-RB-Unchanged'),'1');
 // A damaged saved copy is ignored.
 disk.data.forEach(v=>v.text=v.text.slice(5));b.log.length=0;r=await page(disk,b.fetch).read(path);assert.equal(b.log[0].h['If-None-Match'],undefined);assert.deepEqual(await r.json(),b.value);
 // A network refusing the question falls back to the plain read; no browser storage still works.
 b.refuse=true;r=await late.read(path);assert.deepEqual(await r.json(),b.value);b.log.length=0;await late.read(path);assert.equal(b.log.length,1);assert.equal(b.log[0].h['X-Firebase-ETag'],undefined);b.refuse=false;
 // Offline is reported, never answered from the copy.
 const off=page(null,b.fetch);await off.read(path);await tick();const failing=page(disk,async()=>{throw new TypeError('offline');});failing.window.navigator.onLine=false;await assert.rejects(failing.read(path));
 // Tiny lists are not worth a version question.
 const s=backend();s.value={a:1};const small=page(null,s.fetch);await small.read(path);await tick();s.log.length=0;await small.read(path);assert.equal(s.log[0].h['X-Firebase-ETag'],undefined);
 console.log('conditional reads: current data, account scope, fallback and ordering PASS');process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
