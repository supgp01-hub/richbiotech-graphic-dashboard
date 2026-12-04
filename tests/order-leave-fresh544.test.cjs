const fs=require('fs'),vm=require('vm'),assert=require('assert');
const callbacks=[],store=new Map();let timeout;
const window={LV_DATA:{'2026-12-5':[{empId:'jam',type:'hol'}]},LV_UID:1,lvSaveLS(){},lvSaveDay(){},addEventListener(){},fbGet(p,cb){callbacks.push(cb);},document:{hidden:false,documentElement:{setAttribute(){}},getElementById(){return null;}},localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)}};
const ctx={window,document:window.document,localStorage:window.localStorage,setTimeout:f=>(timeout=f,1),clearTimeout(){},setInterval:()=>1,clearInterval(){},console,Date,JSON,Promise};vm.createContext(ctx);vm.runInContext(fs.readFileSync('snippets/leave-persistence-v2.js','utf8'),ctx);
(async()=>{
 const p=window.rbLeavePersistence.verifyAssignment();callbacks.pop()(null,{d:{'2026-12-5':[{empId:'dom',type:'vac'}]},t:100,u:1});const data=await p;
 assert(!data['2026-12-5'].some(x=>x.empId==='jam'),'removed JAM leave must not block assignment');assert(data['2026-12-5'].some(x=>x.empId==='dom'));
 const p2=window.rbLeavePersistence.verifyAssignment();callbacks.pop()(new Error('offline'));await assert.rejects(p2);
 const p3=window.rbLeavePersistence.verifyAssignment();timeout();await assert.rejects(p3);
 const p4=window.rbLeavePersistence.verifyAssignment();callbacks.pop()(null,{d:{'2026-12-5':[{empId:'jam',type:'sick'}]},t:200});assert((await p4)['2026-12-5'].some(x=>x.empId==='jam'),'real leave still blocks');
 const index=fs.readFileSync('index.html','utf8');assert(index.includes('data:leaveCheck&&leaveCheck.data'));assert(index.includes('saveOM2(confirmed,{data:data})'));console.log('fresh leave assignment passed');
})().catch(e=>{console.error(e);process.exitCode=1});
