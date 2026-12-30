(function(w){
'use strict';
/* One live connection per browser keeps the orders list current.  Firebase bills
   every downloaded byte, so after the first full copy only changed records are
   transferred.  The copy is kept in IndexedDB, so opening the page again asks
   only for records changed since then.  That question needs ".indexOn":"updatedAt"
   in the database rules; without it every opening is one full read. */
var STALE=75000,OPEN_LIMIT=25000,FIRST_COPY_LIMIT=300000,KEY='rb_orders_stream_alive_v1',OPENING_KEY='rb_orders_stream_opening_v1',RETRY=[1000,5000,15000,30000,60000];
/* Device clocks differ, so look back well before the newest known change. */
var OVERLAP=43200000,FULL_AGE=604800000,DB_NAME='rb_orders_cache_v1',DB='https://richbiotech-c4e41-default-rtdb.firebaseio.com';
var bornAt=Date.now(),raw=null,fullAt=0,syncedAt=0,synced=false,partial=false,known={},lastActivity=0,cacheOk=true,stampedAt=0;
var indexed=null,indexedAt=0,limit=OPEN_LIMIT,openingBeat=null,readers=[],reading=null,lastRead=0;
var es=null,generation=0,openingAt=0,openTimer=null,retryTimer=null,failures=0,host=null;

function online(){return typeof navigator==='undefined'||navigator.onLine!==false;}
/* Copies structure but shares strings: some records carry large images. */
function clone(v){
  if(v==null||typeof v!=='object')return v;
  if(Array.isArray(v))return v.map(clone);
  var out={};Object.keys(v).forEach(function(k){if(v[k]!==undefined)out[k]=clone(v[k]);});return out;
}
function split(path){return String(path||'').split('/').filter(Boolean);}
function empty(v){return v==null||typeof v==='object'&&!Object.keys(v).length;}
/* Same meaning as the server: null removes a child and empty parents vanish. */
function assign(node,parts,value){
  if(!parts.length)return empty(value)?null:clone(value);
  var key=parts[0];
  if(!node||typeof node!=='object')node={};
  if(Array.isArray(node)&&!/^\d+$/.test(key))node=Object.assign({},node);
  var child=assign(node[key],parts.slice(1),value);
  if(child==null)delete node[key];else node[key]=child;
  return empty(node)?null:node;
}
/* ---- Saved copy ---- */
var SAVED_KEY='rb_orders_saved_alive_v1',database=null,dirty={},saveTimer=null,saveAll=false,saved=false,savedStampAt=0;
/* Tells other tabs that the saved copy matches the live connection. */
function vouch(){if(saved&&!saveTimer&&live()&&Date.now()-savedStampAt>10000){savedStampAt=Date.now();try{localStorage.setItem(SAVED_KEY,String(savedStampAt));}catch(e){}}}
function vouched(){var at=0;try{at=Number(localStorage.getItem(SAVED_KEY)||0);}catch(e){}return online()&&at<=Date.now()&&Date.now()-at<STALE;}
function unvouch(){saved=false;savedStampAt=0;try{localStorage.removeItem(SAVED_KEY);}catch(e){}}
function openDatabase(){
  if(database)return database;
  return database=new Promise(function(done){
    try{
      if(!w.indexedDB){done(null);return;}
      var request=w.indexedDB.open(DB_NAME,1);
      request.onupgradeneeded=function(){request.result.createObjectStore('rows');request.result.createObjectStore('meta');};
      request.onsuccess=function(){done(request.result);};request.onerror=request.onblocked=function(){done(null);};
    }catch(e){done(null);}
  });
}
function save(){
  clearTimeout(saveTimer);saveTimer=null;var all=saveAll,keys=Object.keys(dirty),rows=raw,at=fullAt;
  if(!rows||!at||!all&&!keys.length)return Promise.resolve();
  saveAll=false;dirty={};
  return openDatabase().then(function(db){if(!db)return;return new Promise(function(done){
    try{
      var tx=db.transaction(['rows','meta'],'readwrite'),store=tx.objectStore('rows');
      if(all)store.clear();
      (all?Object.keys(rows):keys).forEach(function(k){if(rows[k]==null)store.delete(k);else store.put(rows[k],k);});
      var meta=tx.objectStore('meta'),until=syncedAt;
      if(all)meta.put({fullAt:at,syncedAt:until},'state');
      else{var state=meta.get('state');state.onsuccess=function(){if(state.result&&state.result.fullAt===at)meta.put({fullAt:at,syncedAt:Math.max(until,state.result.syncedAt||0)},'state');};}
      tx.oncomplete=function(){saved=true;vouch();done();};
      /* A copy that could not be saved completely must not be trusted later. */
      tx.onerror=tx.onabort=function(){forget(db);done();};
    }catch(e){forget(db);done();}
  });});
}
function forget(db){unvouch();try{db.transaction('meta','readwrite').objectStore('meta').delete('state');}catch(e){}}
function remember(keys){if(keys)keys.forEach(function(k){dirty[k]=1;});else saveAll=true;if(!saveTimer)saveTimer=setTimeout(save,1000);}
function restore(force){
  if(raw&&fullAt&&!force)return Promise.resolve(Date.now()-fullAt<FULL_AGE);
  return openDatabase().then(function(db){return db?new Promise(function(done){
    try{
      var tx=db.transaction(['rows','meta'],'readonly'),state=tx.objectStore('meta').get('state'),rows=tx.objectStore('rows'),keys=rows.getAllKeys(),values=rows.getAll();
      tx.oncomplete=function(){
        var at=state.result&&state.result.fullAt||0,age=Date.now()-at;
        if(!at||age<0||age>=FULL_AGE||!keys.result.length){done(false);return;}
        if(!raw||force&&!live()){raw={};keys.result.forEach(function(k,i){raw[k]=values.result[i];});fullAt=at;syncedAt=Number(state.result.syncedAt||0);saved=true;}
        done(true);
      };
      tx.onerror=tx.onabort=function(){done(false);};
    }catch(e){done(false);}
  }):false;});
}
/* ---- Server reads ---- */
function get(url,time){
  var controller=typeof AbortController==='function'?new AbortController():null,timer=controller&&setTimeout(function(){controller.abort();},time);
  return Promise.resolve(w.rbFirebaseAuth.fetch(url,controller?{signal:controller.signal}:{})).then(function(r){return r.json().then(function(data){if(!r.ok){var e=new Error('HTTP '+r.status);e.status=r.status;throw e;}return data;});}).then(function(v){clearTimeout(timer);return v;},function(e){clearTimeout(timer);throw e;});
}
function base(){return DB+'/orders';}
function query(from){return '.json?orderBy=%22updatedAt%22&startAt='+from;}
function canQuery(){
  if(indexed!==null&&(indexed||Date.now()-indexedAt<600000))return Promise.resolve(indexed);
  /* No record is dated this far ahead: an indexed server answers with nothing. */
  return get(base()+query('9000000000000000')+'&limitToFirst=1',20000).then(function(data){indexed=empty(data);indexedAt=Date.now();return indexed;},function(e){if(e.status===400){indexed=false;indexedAt=Date.now();return false;}throw e;});
}
function since(){
  var newest=0;Object.keys(raw||{}).forEach(function(k){var at=Number(raw[k]&&raw[k].updatedAt||0);if(at>newest)newest=at;});
  return Math.max(0,Math.min(newest,syncedAt||fullAt,Date.now())-OVERLAP);
}
function canResume(){return restore().then(function(ok){return ok?canQuery():false;});}
function merge(rows){var keys=Object.keys(rows||{});keys.forEach(function(k){if(rows[k]!=null){raw[k]=clone(rows[k]);known[k]=1;}});remember(keys);}
function replace(rows){raw=clone(rows)||{};fullAt=syncedAt=Date.now();known={};remember();}
function finish(error){readers.splice(0).forEach(function(fn){try{fn(error||null,error||empty(raw)?null:clone(raw));}catch(e){}});}
/* Serves every reader of the whole list from the copy plus recent changes. */
function read(cb){
  if(typeof EventSource==='undefined'||!w.rbFirebaseAuth)return false;
  if(live()){var now=empty(raw)?null:clone(raw);setTimeout(function(){cb(null,now);},0);return true;}
  readers.push(cb);
  if(opening()||reading)return true;
  if(raw&&indexed===false&&Date.now()-lastRead<300000){setTimeout(function(){finish();},0);return true;}
  reading=Promise.resolve(w.rbFirebaseAuth.ready).then(function(){return !synced&&vouched()?restore(true):false;}).then(function(current){return current?null:canResume();}).then(function(ok){
    if(live()||ok===null)return;
    var askedAt=Date.now();
    return ok?get(base()+query(since()),60000).then(function(rows){merge(rows);syncedAt=askedAt;}):get(base()+'.json',FIRST_COPY_LIMIT).then(function(rows){if(!live())replace(rows);});
  }).then(function(){lastRead=Date.now();reading=null;finish();},function(e){reading=null;finish(e);});
  return true;
}
/* One record whose change arrived without the rest of it, or that left the query. */
function fetchOne(key){
  var ticket=generation;known[key]=1;
  get(base()+'/'+encodeURIComponent(key)+'.json',20000).then(function(row){if(ticket!==generation)return;if(row==null)delete raw[key];else raw[key]=row;remember([key]);host.changed(false);}).catch(function(){if(ticket===generation)failed();});
}
function accept(type,event){
  if(!event||typeof event.path!=='string'||!('data' in event))return false;
  var parts=split(event.path);
  if(type!=='put'&&type!=='patch')return false;
  if(type==='put'&&!parts.length){if(partial)merge(event.data);else replace(event.data);synced=true;return true;}
  if(!synced)return false;
  (type==='put'?[[parts,event.data]]:Object.keys(event.data||{}).map(function(key){return [parts.concat(split(key)),event.data[key]];})).forEach(function(change){
    var key=change[0][0];
    if(partial&&(change[0].length===1?change[1]==null:!known[key])){fetchOne(key);return;}
    raw=assign(raw,change[0],change[1])||{};known[key]=1;remember([key]);
  });
  return true;
}
function active(){
  lastActivity=Date.now();if(!synced)return;syncedAt=lastActivity;vouch();
  if(w.rbOnlineConsistency&&w.rbOnlineConsistency.touch)w.rbOnlineConsistency.touch();
  /* Other tabs read the shared local copy, so vouch only for a copy that was saved. */
  if(cacheOk&&lastActivity-stampedAt>10000){stampedAt=lastActivity;try{localStorage.setItem(KEY,String(lastActivity));}catch(e){}}
}
function live(){return synced&&!!es&&es.readyState===1&&online()&&Date.now()-lastActivity<STALE;}
function followerFresh(){
  var at=0;try{at=Number(localStorage.getItem(KEY)||0);}catch(e){}
  var read=w.rbOnlineConsistency&&w.rbOnlineConsistency.lastRead?w.rbOnlineConsistency.lastRead():0;
  return read>0&&online()&&at<=Date.now()&&Date.now()-at<STALE;
}
function opening(){return !!openingAt&&!synced&&online()&&Date.now()-openingAt<limit;}
/* A new page needs a moment to learn which tab owns the connection, and other
   tabs wait while the owner downloads the first copy. */
function settling(){
  if(typeof EventSource==='undefined'||!online())return false;
  var at=0;try{at=Number(localStorage.getItem(OPENING_KEY)||0);}catch(e){}
  return Date.now()-bornAt<3000||at<=Date.now()&&Date.now()-at<15000;
}
function stampOpening(on){
  clearInterval(openingBeat);openingBeat=null;
  try{if(on)localStorage.setItem(OPENING_KEY,String(Date.now()));else localStorage.removeItem(OPENING_KEY);}catch(e){}
  if(on)openingBeat=setInterval(function(){if(opening())try{localStorage.setItem(OPENING_KEY,String(Date.now()));}catch(e){}},5000);
}
/* 'fresh': nothing to download. 'wait': the live connection is about to deliver
   the full list. '': the caller must read the list itself. */
function gate(leader){
  if(!leader){if(!followerFresh())return settling()?'wait':'';if(w.rbOnlineConsistency.touch)w.rbOnlineConsistency.touch();return 'fresh';}
  return live()?'fresh':opening()?'wait':'';
}
function reset(){generation++;clearTimeout(openTimer);clearTimeout(retryTimer);if(es){try{es.close();}catch(e){}}es=null;synced=false;known={};if(openingAt||openingBeat)stampOpening(false);openingAt=0;lastActivity=0;}
function stop(){reset();failures=0;if(readers.length&&!reading)finish(new Error('หยุดเชื่อมต่อชั่วคราว'));}
function failed(){
  var wait=RETRY[Math.min(failures,RETRY.length-1)];failures++;reset();
  var ticket=generation;
  retryTimer=setTimeout(function(){if(ticket===generation&&host&&host.allowed()&&online())open();},wait);
  /* One retry first: reading the whole list beside a reconnection doubles it. */
  if(host&&failures>1){var waiting=readers.splice(0);waiting.forEach(read);host.fallback();}
}
function open(){
  reset();var ticket=generation;openingAt=Date.now();limit=OPEN_LIMIT;stampOpening(true);
  function guard(){clearTimeout(openTimer);openTimer=setTimeout(function(){if(ticket===generation&&!synced){failures++;failed();}},limit);}
  guard();
  /* The signed-in handler restarts the connection once; the short pause keeps
     that restart from downloading the list twice. */
  host.auth().then(function(auth){return new Promise(function(done){setTimeout(done,150);}).then(function(){return ticket===generation?canResume().catch(function(){return false;}):false;}).then(function(ok){if(ticket!==generation)return null;partial=!!ok;return auth.urlWithAuth(base()+(ok?query(since())+'&':'.json?')+'accept=text%2Fevent-stream');});}).then(function(url){
    if(ticket!==generation||!url)return;
    if(!host.allowed()){reset();return;}
    var source=es=new EventSource(url);
    /* The server answered: a slow line may need minutes for the first copy. */
    source.onopen=function(){if(ticket===generation&&!synced){limit=FIRST_COPY_LIMIT;guard();}};
    function on(name,fn){source.addEventListener(name,function(e){if(ticket===generation&&source===es)fn(e);});}
    function change(e){
      var ok=false,first=!synced;try{ok=accept(e.type,JSON.parse(e.data||'{}'));}catch(error){}
      if(!ok){failed();return;}
      if(first){failures=0;stampOpening(false);openingAt=0;clearTimeout(openTimer);finish();}
      active();host.changed(first);
    }
    on('put',change);on('patch',change);on('keep-alive',active);
    /* The access token lasts about an hour.  Reconnect with a new one instead of
       leaving this page on repeated full reads for the rest of the day. */
    on('auth_revoked',failed);on('cancel',failed);
    source.onerror=function(){if(ticket===generation&&source===es)failed();};
  }).catch(function(){if(ticket===generation)failed();});
}
function start(options){
  host=options;
  if(es&&es.readyState!==2&&(!lastActivity||Date.now()-lastActivity<STALE)||!es&&opening())return;
  open();
}
/* Field names and sizes only, for finding what makes records large. */
function sizes(){
  var fields={},total=0,big=0;Object.keys(raw||{}).forEach(function(k){var n=0;Object.keys(raw[k]||{}).forEach(function(f){var b=JSON.stringify(raw[k][f]).length;n+=b;(fields[f]=fields[f]||{field:f,MB:0,records:0}).MB+=b;fields[f].records++;});total+=n;if(n>100000)big++;});
  var rows=Object.keys(fields).map(function(f){return fields[f];}).sort(function(a,b){return b.MB-a.MB;}).slice(0,12);rows.forEach(function(x){x.MB=+(x.MB/1048576).toFixed(2);});
  console.table(rows);return 'orders '+Object.keys(raw||{}).length+' · '+(total/1048576).toFixed(1)+' MB · over 100 KB: '+big+' · index '+indexed;
}
w.rbOrdersLive={sizes:sizes,start:start,stop:stop,live:live,gate:gate,accept:accept,read:read,save:save,clone:clone,indexed:function(){return indexed;},data:function(){return clone(raw);},cached:function(ok){cacheOk=ok!==false;}};
})(window);
