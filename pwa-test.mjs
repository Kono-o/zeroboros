import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
const url=process.env.BOROS_URL
if(!url)throw Error('Set BOROS_URL to your deployed dashboard')
const browser=await chromium.launchPersistentContext('',{viewport:{width:393,height:830},isMobile:true,hasTouch:true,executablePath:'/usr/bin/google-chrome',headless:true})
try {
 const context=browser
 const p=await context.newPage()
 p.on('pageerror',e=>console.log(e.message))
 p.on('response',r=>console.log(r.url().split('/').pop(),r.status(),r.fromServiceWorker()))
 const session=await context.newCDPSession(p)
 await session.send('Page.enable')
 await p.goto(url,{waitUntil:'networkidle'})
 console.log('manifest',await p.locator('link[rel=manifest]').count())
 assert.deepEqual((await session.send('Page.getInstallabilityErrors')).installabilityErrors,[]);console.log('Chrome installability OK')
 await p.waitForFunction(()=>navigator.serviceWorker.controller!=null,null,{timeout:10000})
 const urls=await p.evaluate(async()=> (await (await caches.open('boros-shell-8')).keys()).map(r=>new URL(r.url).pathname))
 console.log('cached',urls)
 assert.equal(urls.length,8)
 await context.setOffline(true)
 await p.reload({waitUntil:'domcontentloaded'})
 await p.waitForTimeout(1200);console.log(await p.evaluate(()=>[navigator.onLine,document.body.innerText.slice(0,300),document.querySelector('script')?.src]))
 await p.waitForFunction(()=>document.querySelector('#notice')?.textContent.includes('unavailable'),null,{timeout:5000})
 console.log('Offline launch OK')
}finally{await browser.close()}
