/* Home Wi-Fi adapter: gives the page the same live calls it uses on claude.ai, served by server.js */
(()=>{const KUYA=!!window.__KUYA_TOKEN,TOKEN=window.__KUYA_TOKEN||'';
const ls=(k,v)=>{try{if(v===undefined)return localStorage.getItem(k);localStorage.setItem(k,v)}catch(e){return null}};
let uid=ls('pbbw-uid');if(!uid){uid='w'+Math.random().toString(36).slice(2,10);ls('pbbw-uid',uid)}
if(KUYA)uid='kuya';
const peer=Math.random().toString(36).slice(2,12);
let me={},peers=Object.freeze([]),peersCb=[],topicCb={},snapCb=[],snap=null,connected=false,sendT=null,dirty=false;
const post=b=>fetch('/api',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({...b,peer,uid,token:TOKEN})}).then(r=>{if(!r.ok)throw{code:r.status===403?'not_permitted':'upstream_error'};return r.json().catch(()=>({}))});
function flush(){sendT=null;if(!dirty)return;dirty=false;post({op:'presence',presence:me}).catch(()=>{})}
function deliverPeers(raw){peers=Object.freeze(raw.map(p=>Object.freeze({peer:p.peer,by:p.uid,isMe:p.uid===uid,sameTab:p.peer===peer,kind:'viewer',guest:false,presence:Object.freeze(p.presence||{}),updatedAt:Date.now()})));peersCb.forEach(f=>{try{f({peers,joined:[],left:[],updated:[]})}catch(e){console.error(e)}})}
function connect(){const es=new EventSource('/events?peer='+peer+'&uid='+encodeURIComponent(uid));
 es.addEventListener('peers',e=>deliverPeers(JSON.parse(e.data)));
 es.addEventListener('snap',e=>{snap=JSON.parse(e.data);if(snap===null&&KUYA){const bk=ls('pbbw-backup');if(bk){try{const d=JSON.parse(bk);post({op:'set',path:'house/state',data:d}).catch(()=>{});return}catch(_){}}}snapCb.forEach(f=>f(mk()))});
 es.addEventListener('emit',e=>{const m=JSON.parse(e.data);(topicCb[m.topic]||[]).forEach(f=>f({...m,isMe:m.peer===peer,sameTab:m.peer===peer,kind:'viewer',guest:false}))});
 es.onopen=()=>{connected=true;dirty=true;flush()};es.onerror=()=>{connected=false}}
const mk=()=>({exists:snap!==null,data:()=>snap&&JSON.parse(JSON.stringify(snap)),metadata:{fromCache:false}});
const room={presence:async p=>{for(const k in p){if(p[k]===null)delete me[k];else me[k]=p[k]}dirty=true;if(!sendT)sendT=setTimeout(flush,90)},
 onPeers:f=>{peersCb.push(f);return()=>{peersCb=peersCb.filter(x=>x!==f)}},
 on:(t,f)=>{(topicCb[t]=topicCb[t]||[]).push(f);return()=>{topicCb[t]=topicCb[t].filter(x=>x!==f)}},
 emit:async(t,d)=>{if(!KUYA)throw{code:'not_permitted'};await post({op:'emit',topic:t,data:d})},
 peers:()=>peers,connected:()=>connected};
const db={doc:path=>({set:async d=>{if(!KUYA)throw{code:'permission_denied'};ls('pbbw-backup',JSON.stringify(d));await post({op:'set',path,data:d})},
 onSnapshot:(f,err)=>{snapCb.push(f);fetch('/state').then(r=>r.json()).then(d=>{snap=d.state;if(snap===null&&KUYA&&ls('pbbw-backup'))return;f(mk())}).catch(e=>err&&err({code:'unavailable'}));return()=>{}}})};
const user={isOwner:async()=>KUYA,canEdit:async()=>KUYA,id:async()=>uid};
window.claude={use:async n=>({room,db,user})[n]||null};
connect();if(KUYA)setInterval(()=>post({op:'ping'}).catch(()=>{}),240000);})();
