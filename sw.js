const CACHE='kblz-shell-v73';
const root=new URL('./',self.registration.scope);
const assets=['./','./app.js','./app2.js','./sb.js','./sb-config.js','./manifest.webmanifest','./mqtt-local.js','./quiz.html','./quiz.js','./quiz-data.js'];
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(CACHE).then(async cache=>{
    await Promise.all(assets.map(async path=>{
      try{const request=new Request(new URL(path,root),{cache:'reload'});const response=await fetch(request);if(response.ok)await cache.put(new URL(path,root),response);}catch{}
    }));
    await self.skipWaiting();
  }));
});
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    await Promise.all((await caches.keys()).filter(k=>k.startsWith('kblz-shell-')&&k!==CACHE).map(k=>caches.delete(k)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch',event=>{
  const req=event.request,url=new URL(req.url);
  if(req.method!=='GET'||url.origin!==root.origin||!url.pathname.startsWith(root.pathname))return;
  const isApp=req.mode==='navigate'&&(url.pathname===root.pathname||url.pathname===new URL('index.html',root).pathname);
  const isAsset=assets.slice(1).some(path=>new URL(path,root).pathname===url.pathname);
  if(!isApp&&!isAsset)return;
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE),key=isApp?root.href:new URL(url.pathname,root).href;
    try{
      const response=await fetch(req,{cache:'no-cache'});
      if(!response.ok)throw new Error('App shell unavailable');
      try{await cache.put(key,response.clone());}catch{}
      return response;
    } catch {
      return (await cache.match(key))|| (isApp&&((await caches.match(req))||(await caches.match(root.href))))||Response.error();
    }
  })());
});

// webhook-check 1909

// v61 sync 1951

// v63 deploy trigger 0049
