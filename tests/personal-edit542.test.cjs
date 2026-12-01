const fs=require('node:fs'),assert=require('node:assert/strict'),{JSDOM}=require('jsdom');
const html='<div id="rb-order-modal"><div id="om-hd"></div><div id="om2-p1-panel"></div></div><div id="om-submit-feedback"></div><div><button id="om-primary-btn"></button><button id="om-save-btn"></button></div><div id="om-audit-btns"></div>'+['name','type','mb','dl','note','fbname','pagename','camp1','camp2','uplink','ad','st'].map(id=>'<input id="om-'+id+'">').join('');
const dom=new JSDOM(html,{runScripts:'outside-only'}),w=dom.window;
w._renderSubmitLinkRows=()=>{};w._renderImageSubmitLinkRows=()=>{};
w.eval(fs.readFileSync('snippets/personal-test-work-v1.js','utf8'));const api=w.rbPersonalWork;
let original={id:'QA',assignee:'JAM',personalTest:true,type:'เทสส่วนตัว',status:'review',deadline:'2026-11-27',personalCampaigns:[{fbName:'JAM A',pageName:'Page A',name:'A',link:'https://example.test/a'}],imageSubmitLinks:['https://example.test/shared'],reviewRounds:{events:[{kind:'submitted'}]}};
let latest=structuredClone(original);w.lpORD=()=>[latest];
for(const [role,name,status,enabled] of [['sup','Mosskito','review',true],['sup','Mosskito','done',true],['graphic','JAM','review',true],['graphic','JAM','revision',true],['graphic','BALL','review',false],['audit','QA','review',false],['graphic','JAM','done',false]]){
 w._rbUser={role,name};original.status=status;latest=structuredClone(original);api.begin(original);api.mount();const field=w.document.querySelector('#rb-personal-work .rb-pt-row input');assert.equal(!field.disabled,enabled,role+' '+name+' '+status);
 if(!enabled){assert.equal(api.prepare(),false);continue;}
 field.value='Edited';field.dispatchEvent(new w.Event('input',{bubbles:true}));
 w.saveOrder=()=>{assert.equal(api.prepare(),true);assert.equal(w.document.getElementById('om-st').value,status);};
 assert.equal(api.footer('info'),true);w.document.getElementById('om-primary-btn').click();
 const saved=structuredClone(original);api.persist(saved);assert.equal(saved.personalCampaigns[0].fbName,'Edited');assert.equal(saved.status,status);assert.equal(saved._rbReviewSubmit,undefined,'editing must not submit another round');assert.equal(saved.reviewRounds.events.length,1);
 latest.personalCampaigns[0].name='Concurrent edit';assert.equal(api.prepare(),false,'keep local draft and reject overwriting changed remote source');
}
dom.window.close();console.log('Personal edit permissions, real input, status preservation and concurrent-source guard passed');
