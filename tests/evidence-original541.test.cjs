const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync('snippets/order-audit-version-workflow-v1.js','utf8');
const start=source.indexOf('  function compress(file,done){'),end=source.indexOf('  function renderImages(',start);
let alerts=[],renders=0,target=[],reads=[];
class Reader{readAsDataURL(file){reads.push(()=>file.fail?this.onerror():this.onload({target:{result:file.data}}));}}
const context={FileReader:Reader,Date,actor:()=> 'Audit',window:{alert:x=>alerts.push(x)}};
vm.createContext(context);vm.runInContext(source.slice(start,end)+';this.addFiles=addFiles;',context);
const originals=[{name:'wide.png',type:'image/png',size:1600000,data:'data:image/png;base64,ORIGINAL_SCREENSHOT'},{name:'photo.jpg',type:'image/jpeg',size:900000,data:'data:image/jpeg;base64,ORIGINAL_JPEG'}];
context.addFiles(originals,target,()=>renders++);reads.splice(0).reverse().forEach(fn=>fn());
assert.equal(renders,1);assert.equal(target.length,2);
for(const file of originals){const saved=target.find(x=>x.name===file.name);assert.equal(saved.data,file.data,'preserve exact original data without canvas resampling');assert.equal(saved.type,file.type);assert.equal(saved.size,file.size);assert.equal(saved.by,'Audit');}
context.addFiles([{name:'unreadable.png',fail:true},originals[0]],target,()=>renders++);reads.splice(0).forEach(fn=>fn());
assert.equal(renders,2);assert.equal(target.length,3,'failed upload must not insert corrupt evidence or lose valid evidence');assert.equal(alerts.length,1);assert.match(alerts[0],/unreadable.png/);
console.log('Original evidence bytes, mixed-file completion and read failure passed');
