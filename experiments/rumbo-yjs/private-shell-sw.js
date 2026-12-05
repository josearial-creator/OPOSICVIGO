// Only cache the public synthetic lab shell; never API responses or records.
const CACHE='rumbo-private-shell-v167';
const PAGE='/private-link.html',SCRIPT='/private-link.bundle.mjs?v=167';
const ASSETS=[PAGE,SCRIPT];
self.addEventListener('install',event=>{
 event.waitUntil((async()=>{
  const cache=await caches.open(CACHE);
  await cache.addAll(ASSETS.map(path=>new Request(path,{cache:'reload'})));
 })());
});
self.addEventListener('activate',event=>{
 event.waitUntil((async()=>{
  for(const name of await caches.keys())if(name.startsWith('rumbo-private-shell-v')&&name!==CACHE)await caches.delete(name);
  await self.clients.claim();
 })());
});
self.addEventListener('fetch',event=>{
 const req=event.request,url=new URL(req.url);
 if(req.method!=='GET'||url.origin!==self.location.origin)return;
 if(req.mode==='navigate'&&url.pathname===PAGE){
  event.respondWith((async()=>{
   try{const response=await fetch(req);if(response.ok)return response;throw Error('Network unavailable');}
   catch{const cached=await caches.match(PAGE,{cacheName:CACHE});return cached??Response.error();}
  })());
 }else if(url.pathname==='/private-link.bundle.mjs'&&url.search==='?v=167'){
  event.respondWith((async()=>{
   const cached=await caches.match(SCRIPT,{cacheName:CACHE});
   return cached??fetch(req);
  })());
 }
});
