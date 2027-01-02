const C='autopark-v3';
const V='https://www.gstatic.com/firebasejs/10.12.2/firebase-';
const CORE=['./','qr.js','guide.html','pay.html','manifest.json','icon-192.png',V+'app.js',V+'auth.js',V+'firestore.js'];
const save=async(key,res)=>{if(res.ok)await (await caches.open(C)).put(key,res.clone());return res};

self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(Promise.allSettled(CORE.map(async u=>save(u,await fetch(u,{cache:'no-cache'})))))});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==C).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));

self.addEventListener('fetch',e=>{
  const r=e.request, u=new URL(r.url);
  // Only app files and libraries. Login and database requests are never cached here.
  const lib=u.hostname==='www.gstatic.com'||u.hostname==='cdn.jsdelivr.net';
  if(r.method!=='GET'||u.pathname.endsWith('.mp4')||(!lib&&u.origin!==location.origin))return;
  if(r.mode==='navigate'&&!/(\/|index\.html)$/.test(u.pathname))return;
  const page=r.mode==='navigate', key=page?'./':r;
  const net=fetch(r).then(res=>save(key,res));
  e.waitUntil(net.catch(()=>{}));
  e.respondWith((async()=>{
    const old=await caches.match(key);
    if(!old)return net;
    if(!page)return old;
    // Page: try the new version for 3 seconds, then open the saved one.
    return Promise.race([net.then(res=>res.ok?res:old,()=>old),new Promise(ok=>setTimeout(()=>ok(old),3000))]);
  })());
});
