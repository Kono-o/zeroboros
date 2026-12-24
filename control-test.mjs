import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import worker from './worker.mjs'
import assert from 'node:assert/strict'
const db=new DatabaseSync(':memory:')
db.exec(readFileSync('schema.sql','utf8'))
const proof='a'.repeat(64)
const env={LOGIN_HASH:createHash('sha256').update(proof).digest('hex'),LOGIN_SALT:'local',LOGIN_LIMIT:{limit:async()=>({success:true})},POLL_KEY:'p',READ_KEY:'r',WRITE_KEY:'w',DB:{prepare(sql){
 const s=db.prepare(sql);let args=[]
 return {bind(...v){args=v;return this},first:()=>s.get(...args),run:()=>({results:s.all(...args)})}
},batch:q=>q.map(s=>s.run())}}
let t=1790000000
Date.now=()=>t*1000
let cookie=''
const post=(p,b,k)=>worker.fetch(new Request('https://example.com/api/'+p,{method:'POST',headers:{Origin:'https://example.com',Cookie:cookie,'Content-Type':'application/json',...(k?{Authorization:'Bearer '+k}:{})},body:JSON.stringify(b)}),env)
const command={proof,confirm:'restart ouroboros'}
const poll=async(boot='a')=>(await post('control/poll',{nonce:'c'.repeat(32),boot:boot.repeat(32)},'p')).json()
assert.equal((await poll()).action,'idle')
for(const k of ['r','w','p',null])assert.equal((await post('control',command,k)).status,403)
cookie=(await post('login',{proof})).headers.get('set-cookie').split(';')[0]
assert.equal((await post('control',{...command,proof:'b'.repeat(64)})).status,403)
assert.equal((await post('control',command)).status,202)
assert.equal((await post('control',command)).status,409)
assert.equal((await poll()).action,'restart')
assert.equal((await poll()).action,'idle')
t+=130
assert.equal((await post('control',command)).status,409)
await poll()
await post('control',command)
t+=61
assert.equal((await poll()).action,'idle')
await post('control',command)
assert.equal((await poll('b')).action,'idle')
console.log('Restart authorization, duplicate requests, offline, expiry and boot change passed')
