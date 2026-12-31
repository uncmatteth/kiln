const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const P=require('../Web/protocol.js');
const sound=[169,20,0,5,0,1,12,0,15,0,1,114,15,0,170,0,97,170,100,169];
assert.equal(P.decode(sound).temp,370);
assert.equal(P.decode([]),null);
assert.equal(P.decode(sound.slice(0,-1)),null);
assert.equal(P.decode([...sound.slice(0,-1),0]),null);
assert.equal(P.decode([163,8,0,1,204,0,238,163]),null);
for(const kind of ['target','hold']){
 for(const slot of [0,1,2,3,4,5,6]){
  for(let i=-1;i<=660;i++){
   const valid=slot>=1&&slot<=5&&(kind==='target'?i>=250&&i<=650:i>=10&&i<=90);
   assert.equal(!!P.edit(kind,slot,i),valid);
  }
 }
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.BROWSER||undefined});
 try{
 for(const platform of ['Android','iPhone']){
 const page=await browser.newPage({viewport:{width:platform==='Android'?360:393,height:platform==='Android'?760:852},isMobile:true,hasTouch:true});
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('request',r=>{if(!r.url().startsWith('file:'))errors.push(r.url())});
 await page.addInitScript(platform=>{
   window.messages=[];
   const post=json=>messages.push(JSON.parse(json));
   if(platform==='Android')window.Ember={post};else window.webkit={messageHandlers:{ember:{postMessage:post}}};
 },platform);
 await page.goto(pathToFileURL(path.resolve(__dirname,'../Web/index.html')).href);
 assert.equal(await page.title(),'Kiln');
 assert.equal(await page.locator('.word').innerText(),'Kiln');
 assert.equal(await page.locator('body').textContent().then(s=>s.includes('Ember')),false);
 page.setDefaultTimeout(1800);
 const event=(type,data={})=>page.evaluate(o=>receive(o),{type,...data});
 const last=()=>page.evaluate(()=>messages.at(-1));
 const click=id=>page.locator('#'+id).click();
 const shown=id=>page.locator('#'+id).isVisible();
 const label=id=>page.locator('#'+id).innerText();
 const photo=async name=>{if(process.env.SHOTS)await page.screenshot({path:path.join(process.env.SHOTS,platform+name+'.png'),fullPage:true})};
 assert.deepEqual(await last(),{op:'boot'});await event('boot',{saved:''});await photo('Home');
 await click('help');await click('close');
 await click('find');assert.deepEqual(await last(),{op:'scan',auto:false});
 await event('end');assert.equal(await label('headline'),'No Switch found');
 assert.equal(await shown('wide'),true);await click('wide');
 assert.deepEqual(await last(),{op:'scan',auto:false,wide:true});
 await event('found',{id:'g',name:'Custom name',rssi:-53});
 assert.match(await label('devices'),/Custom name · -53 dBm/);
 await click('devices button');assert.deepEqual(await last(),{op:'connect',id:'g'});
 await event('ready',{id:'g',name:'Custom name',model:'SWG',control:false,basic:true});
 await event('battery',{value:68});
 assert.equal(await label('battery'),'68%');
 assert.equal(await shown('controls'),false);assert.equal((await last()).op,'connect');
 await click('forget');await click('remove');await click('find');
 const peer={id:'a',name:'My Switch 2'};
 await event('found',peer);await event('found',peer);assert.equal(await page.locator('#devices button').count(),1);
 await photo('Picker');await click('devices button');assert.equal((await last()).op,'connect');
 await event('ready',{...peer,model:'Switch 2',control:true});assert.equal((await last()).bytes[0],177);assert.equal(await shown('controls'),false);
 const packet=bytes=>event('packet',{bytes});
 await packet(sound);await packet([163,8,5,1,204,0,238,163]);await packet([167,6,5,0,30,167]);
 assert.equal(await label('temp'),'370°F');await photo('Connected');
 await page.locator('#hold').fill('32');await click('save');assert.deepEqual((await last()).bytes,[183,6,5,0,32,183]);
 await packet([167,6,5,0,32,167]);assert.match(await label('notice'),/confirmed/);
 await page.locator('#hold').fill('44');await click('save');
 await page.waitForTimeout(4650);assert.match(await label('notice'),/No confirmation/);
 await packet(sound.map((v,i)=>i===7?170:v));assert.equal(await shown('controls'),false);
 await event('lost');await page.waitForTimeout(1750);assert.deepEqual(await last(),{op:'scan',auto:true});
 await event('found',{...peer,auto:true});assert.deepEqual(await last(),{op:'connect',id:'a'});
 await event('ready',{...peer,model:'Switch GO',control:false});await packet(sound);assert.equal(await shown('controls'),false);
 await click('forget');await click('remove');assert.equal((await last()).op,'forget');
 await event('boot',{saved:'a'});assert.deepEqual(await last(),{op:'scan',auto:true});
 await event('error',{message:'Allow Bluetooth access in Settings and try again.'});
 assert.match(await label('detail'),/Settings/);
 for(const [w,h] of [[320,568],[844,390],[430,932]]){
   await page.setViewportSize({width:w,height:h});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 }
 assert.deepEqual(errors,[]);
 console.log(platform,'simulated bridge passed, offline, scan, error recovery, reconnect, preset confirmation and timeout, read-only mode, forget, narrow & landscape layouts');
 await page.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
