import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import worker from './worker.mjs'
const db=new DatabaseSync(':memory:')
db.exec(readFileSync('schema.sql','utf8'))
const env={WRITE_KEY:'w',READ_KEY:'r',DB:{prepare(sql){
 const s=db.prepare(sql);let args=[]
 return {bind(...v){args=v;return this},first:()=>s.get(...args),all:()=>({results:s.all(...args)}),run:()=>s.run(...args)}
},batch:q=>q.map(s=>s.run())}}
let t=1700000000
Date.now=()=>t*1000
const call=(p,k='r',data)=>worker.fetch(new Request('https://example.com/api/'+p,{headers:{Authorization:'Bearer '+k},method:data?'POST':'GET',body:JSON.stringify(data)}),env)
const get=async p=>(await call(p)).json()
const send=()=>call('heartbeat','w',{cpu:10,ram:30,temp:50,uptime:100})
assert.equal((await call('status','w')).status,401)
assert.equal((await call('heartbeat','r',{})).status,401)
assert.equal((await call('heartbeat','w',{})).status,400)
assert.equal((await get('status')).status,'unknown')
assert.equal((await send()).status,201)
t+=30;await send()
assert.equal((await get('status')).status,'online')
t+=120
assert.equal((await get('status')).status,'offline')
assert.equal((await get('uptime')).offline_seconds,45)
assert.equal((await get('outages'))[0].stop,null)
await send()
assert.equal((await get('outages'))[0].stop,t)
assert.equal((await get('metrics')).cpu_percent,10)
assert.equal((await get('history')).length,3)
assert.equal((await get('uptime')).availability_percent,70)
t+=9*86400
assert.equal((await get('uptime')).availability_percent,0)
await send()
assert.equal((await get('history')).length,1)
console.log('API, auth, timeout, recovery and history OK')
import {check} from './alerts.mjs'
import {createECDH,randomBytes} from 'node:crypto'
const server=createECDH('prime256v1'),phone=createECDH('prime256v1')
env.VAPID_PUBLIC=server.generateKeys().toString('base64url')
env.VAPID_PRIVATE=server.getPrivateKey().toString('base64url')
const sub={endpoint:'https://fcm.googleapis.com/fcm/send/test-device',keys:{p256dh:phone.generateKeys().toString('base64url'),auth:randomBytes(16).toString('base64url')}}
assert.equal((await call('subscribe','r',{...sub,endpoint:'https://example.com'})).status,400)
assert.equal((await call('subscribe','r',sub)).status,200)
let pushes=0
const tick=()=>check(env,async(url,opts)=>{assert.equal(url,sub.endpoint);assert.ok(['follow','manual'].includes(opts.redirect),'Workers reject redirect:error');assert.ok(opts.body.byteLength);pushes++;return new Response(null,{status:201})})
t+=74;await tick();assert.equal(pushes,0)
t++;await tick();assert.equal(pushes,1)
t+=180;await tick();assert.equal(pushes,1)
await send();await tick();await tick();assert.equal(pushes,2)
t+=91;await tick();assert.equal(pushes,3)
await send();await tick();await tick();assert.equal(pushes,4)
console.log('Push: one per outage and one per recovery')
