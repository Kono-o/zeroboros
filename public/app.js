const $=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)]
const time=t=>new Date(t*1000).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
const day=t=>new Date(t*1000).toLocaleDateString([],{month:'short',day:'numeric'})
const duration=s=>s<60?s+'s':s<3600?Math.floor(s/60)+'m':s<86400?Math.floor(s/3600)+'h '+Math.floor(s%3600/60)+'m':Math.floor(s/86400)+'d '+Math.floor(s%86400/3600)+'h'
let last=0,samples=[],now=0,hours=1,busy=false,checked=false
const clock=()=>$('#clock').textContent=day(Date.now()/1000)+' · '+time(Date.now()/1000)
clock();setInterval(clock,15000)
sessionStorage.removeItem('keyBoros')
let active=true
$('#lock').onclick=async()=>{
 try{await api('logout',{});location.reload()}
 catch{$('#notice').textContent='Could not sign out. Check your connection and try again.'}
}
async function passwordProof(password){
  const {salt}=await api('salt')
  if(!salt)throw Error('Sign-in is not ready yet.')
  const enc=new TextEncoder()
  const secret=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveBits'])
  const bits=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',iterations:600000,salt:enc.encode(salt)},secret,256)
  const proof=Array.from(new Uint8Array(bits),n=>n.toString(16).padStart(2,'0')).join('')
  return proof
}
$('#gate').onsubmit=async e=>{
 e.preventDefault()
 const btn=$('#gate button')
 btn.disabled=true
 try{
  const proof=await passwordProof($('#key').value)
  await api('login',{proof})
  active=true
  await load()
 }catch(err){$('#notice').textContent=err.message}
 finally{btn.disabled=false}
}
async function api(name,data){
 const r=await fetch('/api/'+name,{headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(12000),method:data?'POST':'GET',body:JSON.stringify(data)})
 if(r.status===401&&name!=='login'){
  active=false
  $('main').hidden=$('#lock').hidden=true
  $('#gate').hidden=false
  throw Error('')
 }
 if(!r.ok)throw Error(r.status===401?'Incorrect password.':r.status===429?'Too many attempts. Try again in a minute.':'Request failed. Try again.')
 return r.json()
}
const c=$('canvas')
function plot(fraction){
 if(!now)return
 const w=c.width=c.clientWidth*2,h=c.height=c.clientHeight*2,g=c.getContext('2d')
 const start=now-hours*3600,points=samples.filter(m=>m.t>=start)
 const x=t=>4+(w-8)*(t-start)/(now-start),y=v=>6+(h-12)*(1-v/100)
 g.strokeStyle='#222a38';g.lineWidth=2;g.setLineDash([5,6])
 for(let i=0;i<=4;i++){g.beginPath();g.moveTo(0,y(i*25));g.lineTo(w,y(i*25));g.stroke()}
 g.setLineDash([])
 for(const [field,color] of [['ram','#b0a0ff'],['cpu','#7be6ff']]){
  g.strokeStyle=g.fillStyle=color;g.lineWidth=3;g.beginPath()
  let prev=0
  for(const m of points){
   if(m.t-prev>90){g.moveTo(x(m.t),y(m[field]));g.fillRect(x(m.t)-4,y(m[field])-4,8,8)}else g.lineTo(x(m.t),y(m[field]))
   prev=m.t
  }
  g.stroke()
  const p=points.at(-1)
  if(p)g.fillRect(x(p.t)-5,y(p[field])-5,10,10)
 }
 $('#point').textContent=points.length?'Usage %':'No samples'
 if(fraction!=null&&points.length){
  const target=start+fraction*(now-start)
  const p=points.reduce((a,b)=>Math.abs(b.t-target)<Math.abs(a.t-target)?b:a)
  g.fillStyle='#dadaf8';g.fillRect(x(p.t),0,2,h)
  $('#point').textContent=time(p.t)+' · '+p.cpu+'% / '+p.ram+'%'
 }
 $('#axis').replaceChildren(...[start,(start+now)/2,now].map(t=>{const el=document.createElement('span');el.textContent=t===now?'Now':time(t);return el}))
}
for(const b of all('[data-hours]'))b.onclick=()=>{
 hours=+b.dataset.hours
 all('[data-hours]').forEach(el=>el.setAttribute('aria-pressed',el===b))
 plot()
}
c.onpointerdown=c.onpointermove=e=>plot(e.offsetX/c.clientWidth)
c.onpointerleave=()=>plot()
new ResizeObserver(()=>plot()).observe(c)
function cells(el,count,status){
 el.replaceChildren(...Array.from({length:count},(_,i)=>{const cell=document.createElement('i');cell.className=status(i);return cell}))
}
function state(s){$('#state').textContent=$('#state').dataset.state=s}
function readings(m){
 now=m.now;state(m.status)
 $('#seen').textContent=m.last_seen?'Last seen '+(m.age_seconds<60?m.age_seconds+'s':duration(m.age_seconds))+' ago':'Waiting for PC'
 const u=m.uptime_seconds
 const values=[m.cpu_percent+'%',m.ram_percent+'%',m.temperature_c==null?'—':m.temperature_c+'°C',duration(u)]
 all('output').forEach((o,i)=>o.textContent=m.last_seen?values[i]:'—')
 all('.meter').forEach((el,i)=>cells(el,16,j=>j<Math.round([m.cpu_percent,m.ram_percent,m.temperature_c][i]*.16)?'active':''))
 $('#boot').textContent=m.last_seen?'Boot '+time(m.last_seen-u):'—'
}
function outages(a,events){
 $('#availability').textContent=a.availability_percent==null?'—':a.availability_percent+'%'
 cells($('#timeline'),48,i=>{
  const end=now-(47-i)*1800
  return end<=a.since?'':events.some(e=>e.start<end&&(e.stop??now)>end-1800)?'down':'ok'
 })
 $('#period').textContent='24h · '+duration(a.observed_seconds)+' tracked · '+duration(a.offline_seconds)+' offline'
 incidents=events.slice(0,16)
}
let incidents=[],list='outages'
const stamp=t=>day(t)+' · '+time(t)
function renderHistory(){
 const el=$('#events')
 el.replaceChildren()
 const down=list==='outages'
 const rows=down?incidents:samples.slice(-16).reverse()
 if(!rows.length){el.textContent=down?'No outages recorded':'No readings in the last 24 hours';return}
 const line=(values,cls)=>{
  const row=document.createElement('div')
  row.className=cls
  for(const text of values){
   const span=document.createElement('span')
   span.textContent=text
   row.append(span)
  }
  el.append(row)
 }
 line(down?['Offline','Recovered','Duration']:['Time','CPU','RAM','Temp'],'columns')
 for(const m of rows){
  if(down)line([stamp(m.start),m.stop?stamp(m.stop):'Ongoing',duration((m.stop??now)-m.start)],m.stop?'ended':'ongoing')
  else line([new Date(m.t*1000).toLocaleTimeString([],{hourCycle:'h23'}),m.cpu+'%',m.ram+'%',m.temp==null?'—':m.temp+'°C'],'reading')
 }
}
for(const b of all('[data-list]'))b.onclick=()=>{
 list=b.dataset.list
 all('[data-list]').forEach(el=>el.setAttribute('aria-pressed',el===b))
 renderHistory()
}
async function load(){
 if(!active||busy||document.hidden)return
 busy=true;$('#refresh').disabled=true
 try{
  const m=await api('metrics')
  $('#key').value='';$('#gate').hidden=true;$('main').hidden=$('#lock').hidden=false
  $('#notice').textContent=m.status==='offline'?'Offline · Showing last known readings.':''
  readings(m)
  updatePower()
  if(!checked){checked=true;syncPush(false)}
  const [a,events,h]=await Promise.all([api('uptime'),api('outages'),(now-last>=300||now-(samples.at(-1)?.t??0)>60)?api('history'):null])
  outages(a,events)
  if(h){samples=h;last=now}
  if(m.last_seen && m.last_seen>(samples.at(-1)?.t??0))samples.push({t:m.last_seen,cpu:m.cpu_percent,ram:m.ram_percent,temp:m.temperature_c})
  renderHistory()
  plot()
 }catch(e){$('#notice').textContent=e instanceof TypeError||e.name==='TimeoutError'||!navigator.onLine?'Cannot reach Boros · Live PC status unavailable.':e.message;state('unknown')}
 finally{busy=false;$('#refresh').disabled=false}
}
async function syncPush(prompt){
 const btn=$('#alerts'),msg=$('#pushStatus')
 btn.disabled=true
 try{
  if(!window.PushManager||!navigator.serviceWorker)throw Error('Open in Chrome on Android to enable alerts.')
  if(prompt&&await Notification.requestPermission()!=='granted')throw Error('Allow notifications in Chrome site settings first.')
  if(!prompt&&Notification.permission!=='granted')return
  await navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'})
  const reg=await navigator.serviceWorker.ready
  let sub=await reg.pushManager.getSubscription()
  if(!sub&&!prompt)return
  if(!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:(await api('push-key')).key})
  await api('subscribe',sub)
  msg.textContent='Enabled on this device for outages and recoveries.'
  btn.hidden=true
  $('#testPush').hidden=false
 }catch(e){msg.textContent=e.message}
 finally{btn.disabled=false}
}
$('#alerts').onclick=()=>syncPush(true)
$('#refresh').onclick=load
document.addEventListener('visibilitychange',load)
let installEvent
const install=$('#install')
window.addEventListener('beforeinstallprompt',e=>{
 e.preventDefault()
 installEvent=e
 install.hidden=matchMedia('(display-mode: standalone)').matches
})
install.onclick=async()=>{
 if(!installEvent)return
 install.hidden=true
 await installEvent.prompt()
 installEvent=null
}
window.addEventListener('appinstalled',()=>{install.hidden=true})
navigator.serviceWorker?.addEventListener('message',e=>{if(e.data==='refresh')load()})
if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'}).catch(()=>{})
window.addEventListener('online',()=>{if(active)load();else $('#notice').textContent=''})
window.addEventListener('offline',()=>{state('unknown');$('#notice').textContent='Phone offline · Live PC status unavailable.'})
load();setInterval(load,30000)
const restart=$('#restart'),dialog=$('#confirm'),power=$('#powerStatus')
async function updatePower(){
 try{
  const {state}=await api('control')
  restart.disabled=state!=='ready'
  power.textContent=({queued:'Restart pending. Expires after 60 seconds.',claimed:'Restart accepted. Waiting for Linux to reconnect.',ready:'PC connected · Password required',unreachable:'Restart agent unreachable.'})[state]||'Restart unavailable.'
 } catch{restart.disabled=true;power.textContent='Restart unavailable.'}
}
restart.onclick=()=>{
 $('#restartError').textContent=''
 dialog.showModal()
 $('#repeat').focus()
}
$('#cancel').onclick=()=>dialog.close()
dialog.onclose=()=>$('#restartForm').reset()
$('#restartForm').onsubmit=async e=>{
 e.preventDefault()
 const btn=$('#restartForm button[type=submit]')
 btn.disabled=true
 try{
  const proof=await passwordProof($('#repeat').value)
  if(!dialog.open)return
  const r=await fetch('/api/control',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({proof,confirm:'restart ouroboros'}),signal:AbortSignal.timeout(10000)})
  if(r.status!==202)throw Error(({403:'Check your password and sign-in.',409:'PC unavailable or already restarting.',429:'Try again in one minute.'})[r.status]||'Restart request failed.')
  dialog.close()
  restart.disabled=true
  power.textContent='Restart pending. Expires after 60 seconds.'
  setTimeout(updatePower,17000)
 }catch(err){$('#restartError').textContent=err.message}
 finally{btn.disabled=false;$('#repeat').value=''}
}
$('#testPush').onclick=async()=>{
 try{
  const reg=await navigator.serviceWorker.ready
  await reg.showNotification('Boros · Test',{body:'Ouroboros notifications are enabled.',icon:'/icon-192.png',badge:'/badge.png',tag:'boros-test'})
 }catch{$('#pushStatus').textContent='Check notification permissions for Boros.'}
}
