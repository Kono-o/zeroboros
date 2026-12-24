import {control} from './control.mjs'
import {login} from './login.mjs'
import {subscribe,check,testPush,LIMIT} from './alerts.mjs'
const day=86400
const sleep=s=>new Promise(done=>setTimeout(done,s*1000))
const json=(body,status=200)=>Response.json(body,{status,headers:{
  'Cache-Control':'no-store','Access-Control-Allow-Origin':'*',
  'Access-Control-Allow-Headers':'Authorization, Content-Type','Access-Control-Allow-Methods':'GET, OPTIONS'
}})
export default {async scheduled(event,env){
 // Cron runs once a minute at most, so check every 15 seconds within each run.
 for(let i=0;i<4;i++){
  if(i)await sleep(15)
  await check(env).catch(e=>console.error('Check failed',e.message))
 }
},async fetch(req,env,ctx){
 const path=new URL(req.url).pathname
 if(path==='/api/identity'&&req.method==='GET'){
  const {hostname,searchParams}=new URL(req.url)
  const nonce=searchParams.get('nonce')
  if(!/^[a-f0-9]{32}$/.test(nonce))return json({},400)
  const encoder=new TextEncoder()
  const proofKey=await crypto.subtle.importKey('raw',encoder.encode(env.WRITE_KEY),{name:'HMAC',hash:'SHA-256'},false,['sign'])
  const signature=await crypto.subtle.sign('HMAC',proofKey,encoder.encode('boros-host:'+hostname+':'+nonce))
  return json({proof:btoa(String.fromCharCode(...new Uint8Array(signature)))})
 }
 const write=path==='/api/heartbeat'
 if(req.method==='OPTIONS')return json({})
 if(path==='/api/control/poll')return control(req,env,path,false,json)
 const key=write?env.WRITE_KEY:env.READ_KEY
 const session=write?false:await login(req,env,path,json)
 if(session instanceof Response)return session
 if(path==='/api/control')return control(req,env,path,session,json)
 if(!session&&(!key||req.headers.get('Authorization')!=='Bearer '+key))return json({error:'Unauthorized'},401)
 if(path==='/api/subscribe')return subscribe(req,env,json)
 if(path==='/api/test-push'){
  if(req.method!=='POST')return json({},405)
  if(!(await env.LOGIN_LIMIT.limit({key:'test-push'})).success)return json({error:'Wait a minute and try again.'},429)
  ctx.waitUntil(sleep(10).then(()=>testPush(env)))
  return json({queued:true},202)
 }
 if(path==='/api/push-key')return json({key:env.VAPID_PUBLIC})
 const now=Math.floor(Date.now()/1000),db=env.DB
 if(write){
   if(req.method!=='POST')return json({},405)
   const m=await req.json().catch(()=>null)
   const valid=(x,min,max)=>Number.isFinite(x)&&x>=min&&x<=max
   if(!m||!valid(m.cpu,0,100)||!valid(m.ram,0,100)||!(m.temp===null||valid(m.temp,-50,160))||!valid(m.uptime,0,1e10))return json({error:'Invalid metrics'},400)
   await db.batch([db.prepare('INSERT OR IGNORE INTO samples VALUES(?,?,?,?,?)').bind(now,m.cpu,m.ram,m.temp,m.uptime),
   db.prepare('DELETE FROM samples WHERE t<?').bind(now-day*7)])
   return json({received:now},201)
 }
 if(req.method!=='GET')return json({},405)
 if(path==='/api/history'){
   const {results}=await db.prepare('SELECT t,cpu,ram,temp,uptime FROM samples WHERE t>=? ORDER BY t').bind(now-day).all()
   return json(results)
 }
 const m=await db.prepare('SELECT * FROM samples ORDER BY t DESC LIMIT 1').first()
 const age=m?now-m.t:null,status=!m?'unknown':age>=LIMIT?'offline':'online'
 const state={device:'ouroboros',status,last_seen:m?.t??null,age_seconds:age,now}
 if(path==='/api/status')return json(state)
 if(path==='/api/metrics')return json({...state,cpu_percent:m?.cpu??null,ram_percent:m?.ram??null,temperature_c:m?.temp??null,uptime_seconds:m?.uptime??null})
 if(path==='/api/outages'){
   const {results}=await db.prepare('SELECT start,stop FROM gaps ORDER BY start DESC LIMIT 100').all()
   if(status==='offline')results.unshift({start:m.t+LIMIT,stop:null})
   return json(results)
 }
 if(path==='/api/uptime'){
   const start=Math.max(now-day,(await db.prepare('SELECT first FROM origin').first())?.first??now)
   const {lost}=await db.prepare('SELECT coalesce(sum(stop-max(start,?)),0) lost FROM gaps WHERE stop>?').bind(start,start).first()
   const down=lost+Math.max(0,now-Math.max(start,(m?.t??now)+LIMIT))
   return json({since:start,observed_seconds:now-start,offline_seconds:down,availability_percent:start<now?+(100*(1-down/(now-start))).toFixed(3):null})
 }
 return json({error:'Unknown endpoint'},404)
}}
