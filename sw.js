// Newest version when online, saved copy when offline.
const CACHE='calorie-tracker-v3';
const FILES=['./','index.html','app.js','foods.js','manifest.webmanifest','vendor/figtree.woff2','vendor/zxing.min.js','icons/icon-192.png','icons/icon-512.png','icons/apple-touch-icon.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting())));
// Other sites on the same github.io address share this cache list, so only this app's old caches are cleared.
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('calorie-tracker-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url);
 if(e.request.method!=='GET'||u.origin!==location.origin)return;
 e.respondWith(caches.open(CACHE).then(async c=>{
  try{const r=await fetch(e.request);if(r.ok)c.put(e.request,r.clone());return r}
  catch(x){return (await c.match(e.request,{ignoreSearch:true}))||(e.request.mode==='navigate'?c.match('./'):Response.error())}
 }));
});
