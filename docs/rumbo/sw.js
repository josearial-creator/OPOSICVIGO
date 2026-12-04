/* Aplicación pública: solo se guarda en caché el código estático, nunca datos personales o respuestas de API. */
const CACHE='rumbo-shell-v66';
const ASSETS=['./','./index.html','./styles.css','./xunta-seguimiento.css','./seguimiento-prioritario.css','./ajustes.css','./ajustes.js','./actualizaciones.js','./actualizaciones.css','./chat-flotante.js','./chat-flotante.css','./portada-navegacion.css','./acabado-premium.css','./studio-premium.css','./preparacion-studio.css','./navegacion-rapida.css','./cuaderno-inspirador.css','./observatorio-personal.css','./motor-psicologia.js','./observatorio-personal.js','./navegacion-rapida.js','./favoritos-nube.js','./redisenio.css','./producto-profesional.css','./rutinas-hoy.css','./historial-importado.css','./boveda-historial.js','./historial-importado.js','./historial-nube.js','./asistente.css','./estudio.css','./evolucion.css','./organizacion.css','./sync-chatgpt.css','./hoy.js','./rutinas-hoy.js','./mi-camino.js','./mi-camino.css','./app.js','./estudio.js','./preparacion.js','./evolucion.js','./evolucion-nube.js','./practicas-sencillas.js','./entrenamiento-rutinas.js','./sesion-recordada.js','./sesion.js','./voz-ia.js','./balance-semanal.js','./sync-chatgpt.js','./asistente.js','./agenda-semanal.js','./organizacion.js','./mi-espacio.js','./mi-espacio.css','./mobile.js','./bloque-presente.js','./copias.js','./migration-preview.js','./modulos-nube.js','./manifest.webmanifest','./icon.svg','./icon-192.png','./icon-512.png'];
const paths=new Set(ASSETS.map(p=>new URL(p,self.registration.scope).pathname));
self.addEventListener('install',event=>{event.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)).then(()=>self.skipWaiting()));});
self.addEventListener('activate',event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('rumbo-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',event=>{
  const req=event.request,url=new URL(req.url);
  if(req.method!=='GET'||url.origin!==self.location.origin||!paths.has(url.pathname))return;
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    if(req.mode==='navigate'){
      try{const res=await fetch(req);if(res.ok)await cache.put(new URL('./index.html',self.registration.scope),res.clone());return res;}
      catch{return await cache.match(new URL('./index.html',self.registration.scope))||Response.error();}
    }
    const cached=await cache.match(req);if(cached)return cached;
    const res=await fetch(req);if(res.ok)await cache.put(req,res.clone());return res;
  })());
});
