export async function control(req,env,path,session,json){
 const db=env.DB,now=Math.floor(Date.now()/1000)
 if(path==='/api/control/poll'){
  if(!env.POLL_KEY||req.headers.get('Authorization')!=='Bearer '+env.POLL_KEY)return json({},403)
  if(req.method!=='POST')return json({},405)
  const {boot,nonce}=await req.json().catch(()=>null)??{}
  if(!/^[a-f0-9]{32}$/.test(boot)||!/^[a-f0-9]{32}$/.test(nonce))return json({},400)
  const [,claim]=await db.batch([
   db.prepare(`INSERT INTO control(id,boot,seen) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET
   requested=CASE WHEN boot=excluded.boot THEN requested ELSE 0 END,
   claimed=CASE WHEN boot=excluded.boot THEN claimed ELSE 0 END,boot=excluded.boot,seen=excluded.seen`).bind(boot,now),
   db.prepare('UPDATE control SET claimed=? WHERE id=1 AND boot=? AND requested>? AND claimed=0 RETURNING requested').bind(now,boot,now-60)
  ])
  return json({nonce,boot,action:claim.results.length?'restart':'idle'})
 }
 if(!session)return json({},403)
 if(req.method==='GET'){
  const row=await db.prepare('SELECT seen,requested,claimed FROM control WHERE id=1').first()
  const ready=!!row&&now-row.seen<45
  return json({ready,state:row?.claimed>now-120?'claimed':row?.requested>now-60?'queued':ready?'ready':'unreachable'})
 }
 if(req.method!=='POST'||req.headers.get('Content-Type')!=='application/json'||req.headers.get('Origin')!==new URL(req.url).origin)return json({},403)
 if(!(await env.LOGIN_LIMIT.limit({key:req.headers.get('CF-Connecting-IP')||'local'})).success)return json({},429)
 const {proof,confirm}=await req.json().catch(()=>null)??{}
 if(confirm!=='restart ouroboros'||!env.LOGIN_HASH||typeof proof!=='string'||proof.length!==64)return json({},403)
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(proof))
 if(Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('')!==env.LOGIN_HASH)return json({},403)
 const queued=await db.prepare('UPDATE control SET requested=?,claimed=0 WHERE id=1 AND seen>? AND requested<=? AND claimed<=? RETURNING requested').bind(now,now-45,now-60,now-120).first()
 return queued?json({queued:true},202):json({},409)
}
