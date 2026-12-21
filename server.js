// PBB: The Takeover - live house server. Run: node server.js  (Node.js 18+, no installs needed)
// Set KUYA_PIN to a secret code. Kuya opens /kuya and types it. Housemates just open the main link.
const http=require('http'),fs=require('fs'),path=require('path'),os=require('os'),crypto=require('crypto');
const PORT=+process.env.PORT||8080,DIR=__dirname,STATE=path.join(DIR,'house-state.json');
const PIN=String(process.env.KUYA_PIN||'').trim();
// Stable across restarts when a code is set, so Kuya's open screen keeps working after the host wakes up again.
const TOKEN=PIN?crypto.createHash('sha256').update('pbb-takeover:'+PIN).digest('hex').slice(0,32):crypto.randomBytes(12).toString('hex');
let state=null;try{state=JSON.parse(fs.readFileSync(STATE,'utf8'))}catch(e){}
let saveT=null;const save=()=>{clearTimeout(saveT);saveT=setTimeout(()=>fs.writeFile(STATE,JSON.stringify(state),()=>{}),500)};
const clients=new Map();// peer -> {res,uid,presence,seen}. res is null for screens that poll instead of streaming.
// Counters start at the boot time, so screens left open across a restart (a deploy, or the host waking up) still see new messages as newer.
// Task photos live in memory only: a restart clears them. Up to 300 KB each, the latest 200 kept.
const photos=new Map();
let seq=Date.now(),sv=Date.now();const log=[];// recent Kuya messages, for polling screens
const sendAll=(ev,data)=>clients.forEach(c=>c.res&&send(c.res,ev,data));
function touch(peer,uid){let c=clients.get(peer);if(!c){c={res:null,uid,presence:{},seen:Date.now()};clients.set(peer,c);bcastPeers()}c.seen=Date.now();if(uid)c.uid=uid;return c}
setInterval(()=>{const t=Date.now();let ch=false;clients.forEach((c,p)=>{if(!c.res&&t-c.seen>15000){clients.delete(p);ch=true}});if(ch)bcastPeers()},5000);
const send=(res,ev,data)=>{try{res.write(`event: ${ev}\ndata: ${JSON.stringify(data)}\n\n`)}catch(e){}};
const peerList=()=>[...clients.entries()].map(([peer,c])=>({peer,uid:c.uid,presence:c.presence}));
let pT=null;const bcastPeers=()=>{if(pT)return;pT=setTimeout(()=>{pT=null;const l=peerList();sendAll('peers',l)},60)};
const isLocal=req=>{const a=req.socket.remoteAddress||'';return a==='127.0.0.1'||a==='::1'||a==='::ffff:127.0.0.1'};
function addrs(){const out=[];Object.values(os.networkInterfaces()).flat().forEach(i=>{if(i&&i.family==='IPv4'&&!i.internal)out.push(i.address)});return out}
function page(kuya){let h=fs.readFileSync(path.join(DIR,'index.html'),'utf8');
 const inject=`<script>window.__KUYA_TOKEN=${kuya?JSON.stringify(TOKEN):'null'};window.__JOIN=${JSON.stringify(addrs().map(a=>`http://${a}:${PORT}`))};</script><script>${fs.readFileSync(path.join(DIR,'adapter.js'),'utf8')}</script>`;
 return h.replace('<head>','<head>'+inject)}
function body(req){return new Promise((ok,no)=>{let b='';req.on('data',c=>{b+=c;if(b.length>300000){no();req.destroy()}});req.on('end',()=>{try{ok(JSON.parse(b))}catch(e){no(e)}})})}
http.createServer(async(req,res)=>{const u=new URL(req.url,'http://x');
 try{
 if(req.method==='GET'&&(u.pathname==='/'||u.pathname==='/index.html')){res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store'});return res.end(page(false))}
 if(u.pathname==='/kuya'){const ck=/(?:^|;\s*)kuya=([a-f0-9]+)/.exec(req.headers.cookie||'');let ok=(isLocal(req)&&!PIN)||(ck&&ck[1]===TOKEN);
  if(!ok&&req.method==='POST'){let b='';for await(const c of req){b+=c;if(b.length>2000)break}const pin=new URLSearchParams(b).get('pin')||'';ok=!!PIN&&pin.length===PIN.length&&crypto.timingSafeEqual(Buffer.from(pin),Buffer.from(PIN));if(!ok)await new Promise(r=>setTimeout(r,800));else{res.writeHead(303,{location:'/kuya','set-cookie':`kuya=${TOKEN}; HttpOnly; SameSite=Strict; Path=/kuya; Max-Age=172800`});return res.end()}}
  if(!ok){res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store'});return res.end(`<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><title>Kuya</title><body style="font:18px system-ui;background:#c8102e;color:#fff;display:grid;place-items:center;height:100vh;margin:0"><form method=post style="background:#111;padding:24px;border-radius:14px;display:grid;gap:10px;width:min(320px,90vw)"><b style="font-size:22px;color:#ffc72c">Kuya's control room</b>${PIN?'':'<span>Set KUYA_PIN on the server first.</span>'}${req.method==='POST'?'<span>Wrong code.</span>':''}<label>Kuya code <input name=pin type=password autofocus style="width:100%;font-size:18px;padding:8px;box-sizing:border-box"></label><button style="font-size:18px;padding:10px;background:#ffc72c;border:0;border-radius:8px">Enter</button></form>`)}res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store'});return res.end(page(true))}
 if(req.method==='GET'&&u.pathname==='/state'){res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});return res.end(JSON.stringify({state}))}
 if(req.method==='GET'&&u.pathname==='/sync'){const peer=String(u.searchParams.get('peer')||'').slice(0,40),uid=String(u.searchParams.get('uid')||'').slice(0,40);if(!peer){res.writeHead(400);return res.end()}
  touch(peer,uid);const since=+u.searchParams.get('since')||0,have=+u.searchParams.get('sv');
  res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});return res.end(JSON.stringify({seq,sv,peers:peerList(),emits:log.filter(e=>e.seq>since),...(have===sv?{}:{state})}))}
 if(req.method==='GET'&&u.pathname==='/events'){const peer=String(u.searchParams.get('peer')||'').slice(0,40),uid=String(u.searchParams.get('uid')||'').slice(0,40);if(!peer){res.writeHead(400);return res.end()}
  res.writeHead(200,{'content-type':'text/event-stream; charset=utf-8','cache-control':'no-cache, no-transform','x-accel-buffering':'no',connection:'keep-alive'});res.flushHeaders?.();res.write(':'+' '.repeat(2048)+'\nretry: 2000\n\n');
  const old=clients.get(peer);clients.set(peer,{res,uid,presence:old?old.presence:{},seen:Date.now()});send(res,'snap',{sv,state});send(res,'peers',peerList());bcastPeers();
  const ka=setInterval(()=>{res.write(': ka\n\n');const c=clients.get(peer);if(c&&c.res===res)c.seen=Date.now()},15000);
  req.on('close',()=>{clearInterval(ka);if(clients.get(peer)?.res===res){clients.delete(peer);bcastPeers()}});return}
 if(req.method==='POST'&&u.pathname==='/photo'){if(req.headers['content-type']!=='application/json'){res.writeHead(415);return res.end()}
  let raw='';for await(const c of req){raw+=c;if(raw.length>450000){res.writeHead(413);return res.end('{}')}}
  let b;try{b=JSON.parse(raw)}catch(e){res.writeHead(400);return res.end('{}')}
  const m=/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(b.data||''));if(!m){res.writeHead(400);return res.end('{}')}
  const buf=Buffer.from(m[2],'base64');if(!buf.length||buf.length>300*1024){res.writeHead(413);return res.end('{}')}
  const id=crypto.randomBytes(9).toString('hex');photos.set(id,{buf,type:m[1],ts:Date.now(),uid:String(b.uid||'').slice(0,40)});while(photos.size>200)photos.delete(photos.keys().next().value);
  res.writeHead(200,{'content-type':'application/json'});return res.end(JSON.stringify({id}))}
 if(req.method==='GET'&&u.pathname.startsWith('/photo/')){const id=u.pathname.slice(7).replace(/[^a-f0-9]/g,'');const ph=photos.get(id);
  if(u.searchParams.get('k')!==TOKEN){res.writeHead(403);return res.end()}
  if(!ph){res.writeHead(404,{'content-type':'text/plain'});return res.end('This photo is gone (the server restarted).')}
  res.writeHead(200,{'content-type':ph.type,'cache-control':'private, max-age=86400'});return res.end(ph.buf)}
 if(req.method==='POST'&&u.pathname==='/api'){if(req.headers['content-type']!=='application/json'){res.writeHead(415);return res.end()}const b=await body(req);const admin=b.token===TOKEN;if(b.peer&&clients.has(b.peer))clients.get(b.peer).seen=Date.now();
  if(b.op==='presence'){const c=touch(String(b.peer||'').slice(0,40),String(b.uid||'').slice(0,40));const p=b.presence;if(!p||typeof p!=='object'||JSON.stringify(p).length>4096){res.writeHead(400);return res.end('{}')}c.presence=p;bcastPeers()}
  else if(b.op==='emit'){if(!admin){res.writeHead(403);return res.end('{}')}const m={seq:++seq,topic:String(b.topic).slice(0,48),data:b.data,peer:b.peer,by:b.uid};log.push(m);if(log.length>60)log.shift();sendAll('emit',m)}
  else if(b.op==='ping'){}
  else if(b.op==='set'){if(!admin){res.writeHead(403);return res.end('{}')}if(!b.data||typeof b.data!=='object'){res.writeHead(400);return res.end('{}')}state=b.data;sv++;save();sendAll('snap',{sv,state})}
  res.writeHead(200,{'content-type':'application/json'});return res.end('{}')}
 res.writeHead(404,{'content-type':'text/plain'});res.end('Not found')
 }catch(e){try{res.writeHead(400);res.end()}catch(_){}}
}).listen(PORT,'0.0.0.0',()=>{
 console.log('\n  PBB: The Takeover is running.\n');
 console.log('  KUYA:  http://localhost:'+PORT+'/kuya'+(PIN?'  (code required)':'  (this computer only; set KUYA_PIN to allow it elsewhere)'));
 addrs().forEach(a=>console.log('  HOUSEMATES (phones on the same Wi-Fi):  http://'+a+':'+PORT));
 console.log('\n  Keep this window open during the event. Press Ctrl+C to stop.\n')});
