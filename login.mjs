const name='__Host-boros'
const hex=a=>Array.from(new Uint8Array(a),v=>v.toString(16).padStart(2,'0')).join('')
const hash=async value=>hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)))
const issue=(token,ttl)=>Response.json({ok:true},{headers:{
 'Cache-Control':'no-store','Set-Cookie':name+'='+token+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+ttl
}})
export async function login(req,env,path,json){
 const now=Math.floor(Date.now()/1000)
 const cookie=req.headers.get('Cookie')?.match(/(?:^|; *)__Host-boros=([a-f0-9]{64})(?:;|$)/)?.[1]
 if(path==='/api/salt')return json({salt:env.LOGIN_SALT})
 if(path==='/api/login'||path==='/api/logout'){
  if(req.method!=='POST'||req.headers.get('Content-Type')!=='application/json'||req.headers.get('Origin')!==new URL(req.url).origin)return json({},403)
  if(path==='/api/logout'){
   if(cookie)await env.DB.prepare('DELETE FROM sessions WHERE id=?').bind(await hash(cookie)).run()
   return issue('',0)
  }
  const {success}=await env.LOGIN_LIMIT.limit({key:req.headers.get('CF-Connecting-IP')||'local'})
  if(!success)return json({},429)
  if(Number(req.headers.get('Content-Length'))>1024)return json({},413)
  const proof=(await req.json().catch(()=>null))?.proof
  if(!env.LOGIN_HASH||typeof proof!=='string'||!/^[0-9a-f]{64}$/.test(proof)||await hash(proof)!==env.LOGIN_HASH)return json({},401)
  const token=hex(crypto.getRandomValues(new Uint8Array(32))),ttl=30*86400
  await env.DB.batch([env.DB.prepare('DELETE FROM sessions WHERE expires<=? OR generation<>?').bind(now,env.LOGIN_SALT),
    env.DB.prepare('INSERT INTO sessions VALUES(?,?,?)').bind(await hash(token),now+ttl,env.LOGIN_SALT)])
  return issue(token,ttl)
 }
 if(!cookie||!env.LOGIN_SALT||req.headers.has('Authorization'))return false
 if(req.method!=='GET'&&req.headers.get('Origin')!==new URL(req.url).origin)return false
 return !!await env.DB.prepare('SELECT 1 FROM sessions WHERE id=? AND expires>? AND generation=?').bind(await hash(cookie),now,env.LOGIN_SALT).first()
}
