'use strict';
// The only cached response is a public, data-free fallback. Never cache case data or auth requests.
const CACHE='intercom-public-offline-v1';
const OFFLINE=new URL('offline.html',self.registration.scope).href;
self.addEventListener('install',event=>{event.waitUntil((async()=>{
 const cache=await caches.open(CACHE);
 await cache.add(new Request(OFFLINE,{cache:'reload'}));
 await self.skipWaiting();
})());});
self.addEventListener('activate',event=>{event.waitUntil((async()=>{
 for(const name of await caches.keys())if(name.startsWith('intercom-public-offline-')&&name!==CACHE)await caches.delete(name);
 await self.clients.claim();
})());});
self.addEventListener('fetch',event=>{
 const req=event.request,url=new URL(req.url);
 if(req.method!=='GET'||req.mode!=='navigate'||url.origin!==self.location.origin||!req.url.startsWith(self.registration.scope))return;
 event.respondWith(fetch(req).catch(async()=>await caches.match(OFFLINE,{cacheName:CACHE})??
  new Response('Intercom necesita conexión para consultar y guardar cambios.',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}})));
});
