self.addEventListener('fetch',e=>{if(e.request.mode==='navigate')e.respondWith(fetch(e.request).catch(()=>new Response('No internet. Please reconnect.',{headers:{'Content-Type':'text/plain'}})))});
