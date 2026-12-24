import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {resolve} from 'node:path'
const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',headless:true})
try {
const p=await browser.newPage({hasTouch:true,isMobile:true})
const errors=[]
p.on('pageerror',err=>errors.push(err.message))
const now=1780000000
let status='online',signed=false
await p.route('**/*',route=>{
 const path=new URL(route.request().url()).pathname
 if(!path.startsWith('/api/'))return route.fulfill({path:resolve('public',path==='/'?'index.html':path.slice(1))})
 if(path==='/api/login')signed=true
 if(path==='/api/logout')signed=false
 if(!signed&&path==='/api/metrics')return route.fulfill({status:401,json:{}})
 const mock={control:{state:'ready'},login:{ok:true},logout:{ok:true},salt:{salt:'test'},metrics:{now,status,last_seen:now-20,age_seconds:20,uptime_seconds:12100,cpu_percent:19.5,ram_percent:47.1,temperature_c:57.2},uptime:{availability_percent:99.8,since:now-86400,observed_seconds:86400,offline_seconds:170},outages:Array.from({length:20},(_,i)=>({start:now-4000-i*9000,stop:now-3830-i*9000})),history:Array.from({length:120},(_,i)=>({cpu:19+8*Math.sin(i*.6)+i%7,ram:46+4*Math.cos(i*.13),t:now-3600+i*30}))}
 return route.fulfill({json:mock[path.split('/').at(-1)]})
})
await p.setViewportSize({width:320,height:700})
await p.goto('https://boros.test/')
await p.fill('#key','test')
await p.tap('.primary')
await p.waitForSelector('#timeline i')
await p.evaluate(()=>document.fonts.ready)
for(const width of [320,360,393,430,768,1280]){
 await p.setViewportSize({width,height:850})
 await p.tap('[data-list="samples"]')
 assert.equal(await p.locator('#events .reading').count(),16)
 await p.tap('[data-list="outages"]')
 assert.equal(await p.locator('#events .ended').count(),16)
 await p.tap('[data-hours="6"]')
 await p.tap('[data-hours="1"]')
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width)
 assert.equal(await p.evaluate(()=>[...document.querySelectorAll('button')].every(el=>!el.offsetHeight||el.offsetHeight>=44)),true)
 if(width===393||width===1280)await p.screenshot({path:'/tmp/boros-'+width+'.png',fullPage:true})
 console.log(width,'OK')
}
await p.tap('#restart')
await p.waitForSelector('#confirm[open]')
await p.tap('#cancel')
status='offline'
await p.tap('#refresh')
await p.waitForSelector('[data-state=offline]')
await p.tap('#lock')
await p.waitForSelector('#gate')
assert.deepEqual(errors,[])
} finally {await browser.close()}
