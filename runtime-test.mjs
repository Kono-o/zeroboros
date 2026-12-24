import {unstable_dev} from 'wrangler'
import assert from 'node:assert/strict'
import {pbkdf2Sync,createHash} from 'node:crypto'
const proof=pbkdf2Sync('test password','local',600000,32,'sha256').toString('hex')
const hash=createHash('sha256').update(proof).digest('hex')
const mf=await unstable_dev('worker.mjs',{local:true,ip:'127.0.0.1',port:0,vars:{READ_KEY:'read',WRITE_KEY:'write',LOGIN_SALT:'local',LOGIN_HASH:hash},experimental:{disableExperimentalWarning:true}})
try {
 const api=(name,key='read',body)=>mf.fetch('/api/'+name,{headers:{Authorization:'Bearer '+key},method:body?'POST':'GET',body})
 assert.equal((await api('heartbeat','write',JSON.stringify({cpu:23,ram:42,temp:null,uptime:120}))).status,201)
 assert.equal((await (await api('status')).json()).status,'online')
 for(const p of ['metrics','history','outages','uptime'])assert.equal((await api(p)).status,200)
 const headers={'Content-Type':'application/json',Origin:'http://localhost'}
 const post=(path,body,cookie='')=>mf.fetch('http://localhost/api/'+path,{method:'POST',headers:{...headers,Cookie:cookie},body:JSON.stringify(body)})
 assert.equal((await post('login',{proof:'0'.repeat(64)})).status,401)
 const res=await post('login',{proof})
 assert.equal(res.status,200)
 const cookie=res.headers.get('set-cookie').split(';')[0]
 const read=()=>mf.fetch('/api/metrics',{headers:{Cookie:cookie}})
 assert.equal((await read()).status,200)
 assert.equal((await post('heartbeat',{},cookie)).status,401)
 assert.equal((await post('logout',{},cookie)).status,200)
 assert.equal((await read()).status,401)
 console.log('Cloudflare runtime test passed')
}finally{await mf.stop()}
