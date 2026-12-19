// PBB: The Takeover - live house server. Run: node server.js  (Node.js 18+, no installs needed)
// Set KUYA_PIN to a secret code. Kuya opens /kuya and types it. Housemates just open the main link.
const http=require('http'),fs=require('fs'),path=require('path'),os=require('os'),crypto=require('crypto');
const PORT=+process.env.PORT||8080,DIR=__dirname,STATE=path.join(DIR,'house-state.json');
const PIN=String(process.env.KUYA_PIN||'').trim();
// Stable across restarts when a code is set, so Kuya's open screen keeps working after the host wakes up again.
const TOKEN=PIN?crypto.createHash('sha256').update('pbb-takeover:'+PIN).digest('hex').slice(0,32):crypto.randomBytes(12).toString('hex');
let state=null;try{state=JSON.parse(fs.readFileSync(STATE,'utf8'))}catch(e){}
let saveT=null;const save=()=>{clearTimeout(saveT);saveT=setTimeout(()=>fs.writeFile(STATE,JSON.stringify(state),()=>{}),500)};
const clients=new Map();// peer -> {res,uid,presence}
const send=(res,ev,data)=>{try{res.write(`event: ${ev}\ndata: ${JSON.stringify(data)}\n\n`)}catch(e){}};
const peerList=()=>[...clients.entries()].map(([peer,c])=>({peer,uid:c.uid,presence:c.presence}));
let pT=null;const bcastPeers=()=>{if(pT)return;pT=setTimeout(()=>{pT=null;const l=peerList();clients.forEach(c=>send(c.res,'peers',l))},60)};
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
 if(req.method==='GET'&&u.pathname==='/practice.html'){res.writeHead(200,{'content-type':'text/html; charset=utf-8'});return fs.createReadStream(path.join(DIR,'practice.html')).pipe(res)}
 if(req.method==='GET'&&u.pathname==='/state'){res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});return res.end(JSON.stringify({state}))}
 if(req.method==='GET'&&u.pathname==='/events'){const peer=String(u.searchParams.get('peer')||'').slice(0,40),uid=String(u.searchParams.get('uid')||'').slice(0,40);if(!peer){res.writeHead(400);return res.end()}
  res.writeHead(200,{'content-type':'text/event-stream','cache-control':'no-store',connection:'keep-alive'});res.write('retry: 2000\n\n');
  const old=clients.get(peer);clients.set(peer,{res,uid,presence:old?old.presence:{}});send(res,'snap',state);bcastPeers();
  const ka=setInterval(()=>res.write(': ka\n\n'),20000);
  req.on('close',()=>{clearInterval(ka);if(clients.get(peer)?.res===res){clients.delete(peer);bcastPeers()}});return}
 if(req.method==='POST'&&u.pathname==='/api'){if(req.headers['content-type']!=='application/json'){res.writeHead(415);return res.end()}const b=await body(req);const c=clients.get(b.peer);const admin=b.token===TOKEN;
  if(b.op==='presence'){if(!c){res.writeHead(409);return res.end('{}')}const p=b.presence;if(!p||typeof p!=='object'||JSON.stringify(p).length>4096){res.writeHead(400);return res.end('{}')}c.presence=p;bcastPeers()}
  else if(b.op==='emit'){if(!admin){res.writeHead(403);return res.end('{}')}const m={topic:String(b.topic).slice(0,48),data:b.data,peer:b.peer,by:b.uid};clients.forEach(x=>send(x.res,'emit',m))}
  else if(b.op==='ping'){}
  else if(b.op==='set'){if(!admin){res.writeHead(403);return res.end('{}')}if(!b.data||typeof b.data!=='object'){res.writeHead(400);return res.end('{}')}state=b.data;save();clients.forEach(x=>send(x.res,'snap',state))}
  res.writeHead(200,{'content-type':'application/json'});return res.end('{}')}
 res.writeHead(404,{'content-type':'text/plain'});res.end('Not found')
 }catch(e){try{res.writeHead(400);res.end()}catch(_){}}
}).listen(PORT,'0.0.0.0',()=>{
 console.log('\n  PBB: The Takeover is running.\n');
 console.log('  KUYA:  http://localhost:'+PORT+'/kuya'+(PIN?'  (code required)':'  (this computer only; set KUYA_PIN to allow it elsewhere)'));
 addrs().forEach(a=>console.log('  HOUSEMATES (phones on the same Wi-Fi):  http://'+a+':'+PORT));
 console.log('\n  Keep this window open during the event. Press Ctrl+C to stop.\n')});
