import {buildPushPayload} from '@block65/webcrypto-web-push'

// Seconds without a heartbeat before the PC counts as offline. schema.sql uses the same value.
export const LIMIT=75

async function deliver(env,subscription,message,send=fetch){
 const payload=await buildPushPayload({data:JSON.stringify(message),options:{ttl:3600,urgency:'high'}},
  subscription,{subject:env.VAPID_SUBJECT||'https://github.com/Kono-o/zeroboros',publicKey:env.VAPID_PUBLIC,privateKey:env.VAPID_PRIVATE})
 // Workers reject redirect:'error'. With 'manual', a redirect counts as a failed delivery.
 return send(subscription.endpoint,{...payload,redirect:'manual',signal:AbortSignal.timeout(10000)})
}

export async function testPush(env,send=fetch){
 const {results}=await env.DB.prepare('SELECT subscription FROM phones').bind().all()
 for(const row of results){
  try{
   const r=await deliver(env,JSON.parse(row.subscription),{state:'test',time:Math.floor(Date.now()/1000)},send)
   console.log('Test push',r.status)
  }catch(e){console.error('Test push failed',e.message)}
 }
}

export async function subscribe(req,env,json){
 if(req.method!=='POST')return json({},405)
 const sub=await req.json().catch(()=>null)
 if(!/^https:\/\/fcm\.googleapis\.com\/(fcm|wp)\/[^\s]{8,1500}$/.test(sub?.endpoint) ||
    !/^[\w-]{87}$/.test(sub?.keys?.p256dh)||!/^[\w-]{22}$/.test(sub?.keys?.auth)) return json({error:'Use Chrome on Android'},400)
 const row=await env.DB.prepare(`INSERT INTO phones(endpoint,subscription)
 SELECT ?,? WHERE (SELECT count(*) FROM phones)<5 OR EXISTS(SELECT 1 FROM phones WHERE endpoint=?)
 ON CONFLICT(endpoint) DO UPDATE SET subscription=excluded.subscription RETURNING sent`)
 .bind(sub.endpoint,JSON.stringify({endpoint:sub.endpoint,keys:sub.keys}),sub.endpoint).first()
 return json({enabled:!!row},row?200:409)
}

export async function check(env,send=fetch){
 const db=env.DB,now=Math.floor(Date.now()/1000)
 const last=await db.prepare('SELECT t FROM samples ORDER BY t DESC LIMIT 1').first()
 if(!last)return
 const offline=now-last.t>=LIMIT
 const {results}=await db.prepare(`UPDATE phones SET lease=? WHERE sent<? AND (sent>0 OR ?=1) AND lease<=?
 AND (SELECT max(t) FROM samples)=? RETURNING endpoint,subscription,sent`).bind(now+60,last.t,Number(offline),now,last.t).all()
 for(const row of results){
  try{
   const recovery=row.sent>0
   const stop=recovery?(await db.prepare('SELECT stop FROM gaps WHERE start=?').bind(row.sent+LIMIT).first())?.stop:null
   const message=recovery?{state:'online',time:stop??last.t,since:row.sent}:{state:'offline',time:last.t}
   const r=await deliver(env,JSON.parse(row.subscription),message,send)
   if(r.ok)await db.prepare('UPDATE phones SET sent=?,lease=0 WHERE endpoint=?').bind(recovery?0:last.t,row.endpoint).run()
   else if([404,410].includes(r.status))await db.prepare('DELETE FROM phones WHERE endpoint=?').bind(row.endpoint).run()
   else console.error('Push delivery failed',r.status)
  }catch(e){console.error('Push delivery failed',e.message)}
 }
}
