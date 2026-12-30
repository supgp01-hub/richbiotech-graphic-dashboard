(function(w){
'use strict';
/* Shared lists are read again on every opening and by several timers.  Firebase
   bills every downloaded byte, so ask "still this version?" first: an unchanged
   list is answered with 304 and no content.  The server decides on every read,
   including whether this account may see it, so callers always get current data. */
var DB_NAME='rb_node_cache_v1',STORE='nodes',MIN=2000,MAX_AGE=1209600000,RECHECK_SMALL=600000,READ_LIMIT=1500;
var LISTS=/^\/(?:content_tracker_v2|content_submissions_v1(?:\/[^\/]+)?|order_planner\/drafts|specialwork|specialwork_v2\/(?:items|deleted)|audit_deduction_adjustments_v1|workflow_audit\/deductions_v1|timeline_v1|lv_data|fbpages_manual|listfacebook_(?:base_snapshot|edits|manual|followups))\.json$/;
var memory={},small={},database=null,disabled=false;

function header(options,name){var h=options&&options.headers,found=null;if(!h)return null;if(typeof h.get==='function')return h.get(name);Object.keys(h).forEach(function(k){if(k.toLowerCase()===name.toLowerCase())found=h[k];});return found;}
function open(){
  if(database)return database;
  return database=new Promise(function(done){
    try{
      if(!w.indexedDB){done(null);return;}
      var request=w.indexedDB.open(DB_NAME,1);
      request.onupgradeneeded=function(){request.result.createObjectStore(STORE);};
      request.onsuccess=function(){done(request.result);prune(request.result);};request.onerror=request.onblocked=function(){done(null);};
    }catch(e){done(null);}
  });
}
function prune(db){try{var store=db.transaction(STORE,'readwrite').objectStore(STORE),cursor=store.openCursor();cursor.onsuccess=function(){var c=cursor.result;if(!c)return;var age=Date.now()-Number(c.value&&c.value.at||0);if(age<0||age>MAX_AGE)c.delete();c.continue();};}catch(e){}}
function valid(entry){return !!entry&&typeof entry.etag==='string'&&typeof entry.text==='string'&&entry.text.length===entry.size;}
function recall(key){
  if(memory[key])return Promise.resolve(memory[key]);
  /* A slow or blocked browser database must never hold up the page. */
  return Promise.race([new Promise(function(done){setTimeout(function(){done(null);},READ_LIMIT);}),open().then(function(db){return db?new Promise(function(done){
    try{var request=db.transaction(STORE,'readonly').objectStore(STORE).get(key);request.onsuccess=function(){done(valid(request.result)?request.result:null);};request.onerror=function(){done(null);};}catch(e){done(null);}
  }):null;})]).then(function(entry){if(entry&&!memory[key])memory[key]=entry;return memory[key]||null;},function(){return null;});
}
function forget(key){delete memory[key];return open().then(function(db){if(db)try{db.transaction(STORE,'readwrite').objectStore(STORE).delete(key);}catch(e){}});}
/* Version and content always come from the same answer and are stored together. */
function keep(key,etag,text,order){
  if(memory[key]&&memory[key].order>order)return;
  if(text.length<MIN){small[key]=Date.now();if(memory[key])forget(key);return;}
  var entry=memory[key]={etag:etag,text:text,size:text.length,at:Date.now(),order:order};
  open().then(function(db){if(!db||memory[key]!==entry)return;try{db.transaction(STORE,'readwrite').objectStore(STORE).put({etag:etag,text:text,size:text.length,at:entry.at},key);}catch(e){forget(key);}});
}
function eligible(url,options){
  if(disabled||typeof Response!=='function'||String(options&&options.method||'GET').toUpperCase()!=='GET')return false;
  return !url.search&&LISTS.test(url.pathname)&&!header(options,'if-none-match')&&!header(options,'if-match');
}
var sequence=0;
/* send(options) performs the signed request; the result is always a normal answer. */
function read(url,options,uid,send){
  if(!uid||!eligible(url,options))return send(options);
  var key=uid+'|'+url.pathname;
  if(small[key]&&Date.now()-small[key]<RECHECK_SMALL)return send(options);
  return recall(key).then(function(entry){
    var order=++sequence,headers={'X-Firebase-ETag':'true'},given=options&&options.headers;
    if(given&&typeof given.forEach==='function'&&typeof given.get==='function')given.forEach(function(v,k){headers[k]=v;});else Object.assign(headers,given||{});
    if(entry)headers['If-None-Match']=entry.etag;
    return send(Object.assign({},options,{headers:headers})).then(function(response){
      if(response.status===304&&entry){
        if(entry.at<Date.now()-86400000)keep(key,entry.etag,entry.text,order);
        return new Response(entry.text,{status:200,headers:{'Content-Type':'application/json; charset=utf-8',ETag:entry.etag,'X-RB-Unchanged':'1'}});
      }
      var etag=response.ok&&response.headers&&response.headers.get('ETag');
      /* Saved on the side: the caller receives its answer without waiting. */
      if(etag&&typeof response.clone==='function')try{response.clone().text().then(function(text){keep(key,etag,text,order);},function(){});}catch(e){}
      return response;
    },function(error){
      /* A network that refuses this kind of question gets the plain one. */
      if(!entry||error&&error.name==='AbortError'||options&&options.signal&&options.signal.aborted||w.navigator&&w.navigator.onLine===false)throw error;
      return send(options).then(function(response){disabled=true;return response;});
    });
  });
}
if(w.addEventListener)w.addEventListener('rb:auth-cleared',function(){memory={};small={};});
w.rbConditionalRead={read:read,eligible:eligible,forgetAll:function(){memory={};small={};}};
})(window);
