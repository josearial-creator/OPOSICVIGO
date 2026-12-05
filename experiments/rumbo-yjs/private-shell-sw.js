// Only cache the public synthetic lab shell; never API responses or records.
const CACHE='rumbo-private-shell-v170';
const PAGE='/private-link',SCRIPT='/private-link.bundle.mjs?v=170';
const ASSETS=[PAGE,SCRIPT];
self.addEventListener('install',event=>{
 event.waitUntil((async()=>{
  const cache=await caches.open(CACHE);
  await cache.addAll(ASSETS.map(path=>new Request(new URL(path,self.location.origin),{cache:'reload'})));
  await self.skipWaiting();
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
 if(req.mode==='navigate'&&(url.pathname===PAGE||url.pathname===PAGE+'.html')){
  event.respondWith((async()=>{
   try{const response=await fetch(req);if(response.ok)return response;throw Error('Network unavailable');}
   catch{const cached=await caches.match(PAGE,{cacheName:CACHE});if(!cached)return new Response('Abre el laboratorio con Internet para preparar la copia local.',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}});
    return new Response(cached.body,{status:200,headers:cached.headers});}
  })());
 }else if(url.pathname==='/private-link.bundle.mjs'&&url.search==='?v=170'){
  event.respondWith((async()=>{
   const cached=await caches.match(SCRIPT,{cacheName:CACHE});
   return cached??fetch(req);
  })());
 }
});
