/* Connects the page to server.js with the same live calls it uses on claude.ai.
   Live updates come over a stream; if a network or host holds the stream back, the page polls instead. */
(()=>{const KUYA=!!window.__KUYA_TOKEN,TOKEN=window.__KUYA_TOKEN||'';
const ls=(k,v)=>{try{if(v===undefined)return localStorage.getItem(k);localStorage.setItem(k,v)}catch(e){return null}};
let uid=ls('pbbw-uid');if(!uid){uid='w'+Math.random().toString(36).slice(2,10);ls('pbbw-uid',uid)}
if(KUYA)uid='kuya';
const peer=Math.random().toString(36).slice(2,12);
let me={},peers=Object.freeze([]),peersKey='',peersCb=[],topicCb={},snapCb=[],snap=null,sv=-1,lastSeq=-1,connected=false,sendT=null,dirty=false,lastLive=0,polling=false;
// A request that hangs (for example while the host restarts) is cut after 12 s, so Kuya's saves never get stuck.
const post=b=>{const ac=typeof AbortController==='function'?new AbortController():null;const tm=ac?setTimeout(()=>ac.abort(),12000):0;return fetch('/api',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({...b,peer,uid,token:TOKEN}),signal:ac?.signal}).finally(()=>clearTimeout(tm)).then(r=>{if(!r.ok)throw{code:r.status===403?'not_permitted':'upstream_error'};return r.json().catch(()=>({}))})};
function flush(){sendT=null;if(!dirty)return;dirty=false;post({op:'presence',presence:me}).catch(()=>{dirty=true;if(!sendT)sendT=setTimeout(flush,1000)})}
const mk=()=>({exists:snap!==null,data:()=>snap&&JSON.parse(JSON.stringify(snap)),metadata:{fromCache:false}});
function gotPeers(raw){const key=JSON.stringify(raw);if(key===peersKey)return;peersKey=key;
 peers=Object.freeze(raw.map(p=>Object.freeze({peer:p.peer,by:p.uid,isMe:p.uid===uid,sameTab:p.peer===peer,kind:'viewer',guest:false,presence:Object.freeze(p.presence||{}),updatedAt:Date.now()})));
 peersCb.forEach(f=>{try{f({peers,joined:[],left:[],updated:[]})}catch(e){console.error(e)}})}
function gotSnap(v,st){if(v===sv)return;sv=v;snap=st;
 // A blank house from a restart (no epoch) is replaced by Kuya's saved copy.
 if(KUYA&&st&&typeof st==='object'&&!st.epoch&&!Object.keys(st.members||{}).length){const bk=ls('pbbw-backup');if(bk){try{const d=JSON.parse(bk);if(d&&d.epoch){post({op:'set',path:'house/state',data:d}).catch(()=>{});return}}catch(_){}}}
 if(snap===null&&KUYA){const bk=ls('pbbw-backup');if(bk){try{post({op:'set',path:'house/state',data:JSON.parse(bk)}).catch(()=>{});return}catch(_){}}}
 snapCb.forEach(f=>f(mk()))}
function gotEmit(m){if(typeof m.seq==='number'){if(m.seq<=lastSeq)return;lastSeq=m.seq}
 (topicCb[m.topic]||[]).forEach(f=>{try{f({...m,isMe:m.peer===peer,sameTab:m.peer===peer,kind:'viewer',guest:false})}catch(e){console.error(e)}})}
function live(){lastLive=Date.now();connected=true}
function connect(){let es;try{es=new EventSource('/events?peer='+peer+'&uid='+encodeURIComponent(uid))}catch(e){return}
 es.addEventListener('peers',e=>{live();gotPeers(JSON.parse(e.data))});
 es.addEventListener('snap',e=>{live();const d=JSON.parse(e.data);gotSnap(d.sv,d.state)});
 es.addEventListener('emit',e=>{live();gotEmit(JSON.parse(e.data))});
 es.onopen=()=>{dirty=true;flush()};es.onerror=()=>{}}
async function poll(){if(polling)return;polling=true;try{
 const r=await fetch('/sync?peer='+peer+'&uid='+encodeURIComponent(uid)+'&since='+Math.max(lastSeq,0)+'&sv='+sv,{cache:'no-store'});const d=await r.json();
 connected=true;if(lastSeq<0)lastSeq=d.seq;else d.emits.forEach(gotEmit);gotPeers(d.peers);if('state' in d)gotSnap(d.sv,d.state)}catch(e){connected=false}polling=false}
// The stream is expected to say something at least every 15 s. If it goes quiet, poll every 1.5 s until it speaks again.
setInterval(()=>{if(Date.now()-lastLive>6000)poll()},1500);
setInterval(()=>{if(Date.now()-lastLive>6000){dirty=true;flush()}},10000);
const room={presence:async p=>{for(const k in p){if(p[k]===null)delete me[k];else me[k]=p[k]}dirty=true;if(!sendT)sendT=setTimeout(flush,90)},
 onPeers:f=>{peersCb.push(f);if(peers.length)setTimeout(()=>f({peers,joined:peers,left:[],updated:[]}),0);return()=>{peersCb=peersCb.filter(x=>x!==f)}},
 on:(t,f)=>{(topicCb[t]=topicCb[t]||[]).push(f);return()=>{topicCb[t]=topicCb[t].filter(x=>x!==f)}},
 emit:async(t,d)=>{if(!KUYA)throw{code:'not_permitted'};await post({op:'emit',topic:t,data:d})},
 peers:()=>peers,connected:()=>connected};
const db={doc:path=>({set:async d=>{if(!KUYA)throw{code:'permission_denied'};ls('pbbw-backup',JSON.stringify(d));await post({op:'set',path,data:d})},
 onSnapshot:(f,err)=>{snapCb.push(f);if(sv>=0&&!(snap===null&&KUYA&&ls('pbbw-backup')))setTimeout(()=>f(mk()),0);else if(sv<0)poll();return()=>{snapCb=snapCb.filter(x=>x!==f)}}})};
const user={isOwner:async()=>KUYA,canEdit:async()=>KUYA,id:async()=>uid};
window.claude={use:async n=>({room,db,user})[n]||null};
// Task photos: players upload a shrunk photo; only Kuya can view them.
window.pbbPhoto={upload:async d=>{const r=await fetch('/photo',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({peer,uid,data:d})});if(!r.ok)throw new Error(r.status===413?'too_big':'upload_failed');return (await r.json()).id},url:id=>KUYA?'/photo/'+encodeURIComponent(id)+'?k='+TOKEN:null};
connect();if(KUYA)setInterval(()=>post({op:'ping'}).catch(()=>{}),240000);})();