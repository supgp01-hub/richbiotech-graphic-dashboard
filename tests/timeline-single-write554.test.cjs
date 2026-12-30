const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('node:assert/strict');
{
 class Storage{constructor(){this.m={}}getItem(k){return k in this.m?this.m[k]:null}setItem(k,v){if(this.limit&&String(v).length>this.limit){const e=new Error('q');e.name='QuotaExceededError';throw e}this.m[k]=String(v)}removeItem(k){delete this.m[k]}}
 const ls=new Storage(),puts=[],gets=[];
 const cloud={};for(let i=0;i<300;i++){const ts=1798193859604-i*60000;cloud[ts]={ts,sec:'x',act:'y',det:'z',user:'u',_syncId:String(ts)}}
 const w={localStorage:ls,_rbUser:{name:'A'},addEventListener(){},setTimeout(){},fbGet(p,cb){gets.push(p);cb(null,p==='/timeline_v1'?JSON.parse(JSON.stringify(cloud)):null)},fbSet(p,d){puts.push({p,d});return Promise.resolve(true)}};
 w.window=w;const ctx=vm.createContext(Object.assign(w,{Storage,document:{addEventListener(){},documentElement:{setAttribute(){}},getElementById(){return null},hidden:false},navigator:{onLine:true},setTimeout(f,ms){if(ms===800)f();return 0},clearTimeout(){}}));
 for(const f of ['storage-resilience-v1.js','shared-business-sync-v1.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../snippets',f),'utf8'),ctx);
 const log=()=>{const tl=JSON.parse(ls.getItem('rb_timeline_v1')||'[]');tl.unshift({ts:Date.now(),sec:'s',act:'a',det:'',user:'u'});w.rbStorageResilience.storeTimeline(tl.slice(0,300),'rb_timeline_v1')};
 const check=()=>{assert.equal(puts.filter(x=>x.d).length,1,'one log entry writes one record, not the whole history: '+puts.length);assert(puts.filter(x=>x.d===null).length<=1,'only the entry beyond the 300-row limit is removed');};
 w.rbSharedBusinessSync.pull(true);puts.length=0;log();check();
 w.rbSharedBusinessSync.pull(true);puts.length=0;log();check();
 // A full browser shortens only its own copy; the shared log stays online.
 puts.length=0;ls.limit=200000;w.rbStorageResilience.storeOrders([{id:'A',images:[{data:'x'.repeat(300000)}]}],'rb_orders_v1');
 assert(JSON.parse(ls.getItem('rb_timeline_v1')).length<300,'the local copy was shortened');assert.equal(puts.filter(x=>x.d===null).length,0,'freeing browser storage must not delete shared history');
 console.log('PASS one timeline entry causes one write');
}
