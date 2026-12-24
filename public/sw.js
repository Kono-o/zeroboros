const version='boros-shell-8'
const shell=['/','/app.js?v=8','/style.css?v=8','/mono.woff2','/mark.svg','/manifest.webmanifest','/icon-192.png','/icon-512.png']
self.addEventListener('install',e=>e.waitUntil((async()=>{
 const cache=await caches.open(version)
 await cache.addAll(shell)
 await self.skipWaiting()
})()))
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 for(const key of await caches.keys())if(key.startsWith('boros-shell-')&&key!==version)await caches.delete(key)
 await self.clients.claim()
})()))
self.addEventListener('fetch',event=>{
 const req=event.request,url=new URL(req.url)
 if(req.method!=='GET'||url.origin!==self.location.origin||url.pathname.startsWith('/api/'))return
 const path=url.pathname==='/'?'/':url.pathname+url.search
 if(!shell.includes(path))return
 event.respondWith(fetch(req).catch(()=>caches.match(path)))
})
self.addEventListener('push',event=>{
 const data=event.data.json()
 if(data.state==='test')return event.waitUntil(self.registration.showNotification('Boros · Test',{
  body:'Real alerts will arrive like this, even with the app closed.',icon:'/icon-192.png',badge:'/badge.png',tag:'boros-test'
 }))
 const up=data.state==='online',time=data.time??data
 const stamp=new Date(time*1000).toLocaleString()
 event.waitUntil(self.registration.showNotification(up?'Boros · Ouroboros back online':'Boros · Ouroboros offline',{
  body:up?'Heartbeat resumed at '+stamp+'.':'Last heartbeat at '+stamp+'.',
  icon:'/icon-192.png',badge:'/badge.png',tag:(up?'online-':'offline-')+time
 }))
})
self.addEventListener('notificationclick',event=>{
 event.notification.close()
 event.waitUntil((async()=>{
  const [existing]=await self.clients.matchAll({type:'window'})
  if(existing){existing.postMessage('refresh');return existing.focus()}
  return self.clients.openWindow('/')
 })())
})
