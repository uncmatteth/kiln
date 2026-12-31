'use strict';
const $=id=>document.getElementById(id);
const send=(op,data={})=>{
  const json=JSON.stringify({op,...data});
  if(window.Ember) window.Ember.post(json);
  else if(window.webkit?.messageHandlers?.ember) window.webkit.messageHandlers.ember.postMessage(json);
  else receive({type:'error',message:'Open Kiln on an iPhone or Android phone to use Bluetooth.'});
};
let wide=false,automatic=false,saved='',phase='idle',attempts=0,timer,poll,expiry,queueTimer,selected=1,live=null,last=0,editable=false;
let profiles={},changes={},pending=[],seen=new Set();
const text=(id,value)=>$(id).textContent=value;
for(let i=0;i<28;i++){
  const shape=document.createElementNS('http://www.w3.org/2000/svg','ellipse');
  const t=i/27;
  for(const [k,v] of Object.entries({cx:170+22*Math.sin(t*5),cy:127-11*Math.cos(t*4),rx:38+99*t,ry:26+71*t,transform:'rotate('+(-51+t*80)+' 170 127)',fill:'none',stroke:'hsl('+(19+t*19)+',100%,'+(66-t*22)+'%)','stroke-width':2.4-t,'stroke-opacity':1-t*.62}))shape.setAttribute(k,v);
  $('waves').append(shape);
}
function stopTimers(){clearTimeout(timer);clearTimeout(poll);clearTimeout(expiry);clearTimeout(queueTimer)}
function pair(title,detail,button){
  $('desk').hidden=true;$('pair').hidden=false;
  text('headline',title);text('detail',detail);text('find',button);
  $('wide').hidden=true;$('change').hidden=!saved;$('foot').hidden=!!saved;
  $('devices').replaceChildren();seen.clear();document.querySelector('main').classList.remove('found');
}
function scan(auto=false,more=false){
  wide=more;
  stopTimers();automatic=auto;phase='scan';
  pair(auto?'Reconnecting…':'Looking nearby…',auto?'Wake your saved Switch and keep it close.':'Keep your Switch awake with pairing turned on.','Stop searching');
  if(wide)text('detail','Checking for renamed devices. Choose only your own Switch.');
  send('scan',wide?{auto,wide:true}:{auto});
}
function leave(forget=false){
  stopTimers();phase='idle';send(forget?'forget':'stop');
  if(forget)saved='';
  pair(saved?'Disconnected':'Find your Switch',saved?'Your Switch is saved on this phone.':'Turn on your Dr. Dabber and keep it close. Pick it once and Kiln will remember it on this phone.',saved?'Reconnect':'Find nearby devices');
}
function connect(id){
  stopTimers();phase='connecting';pair('Connecting…','Checking the device and its Bluetooth services.','Cancel');send('connect',{id});
}
function refresh(){
  if(phase!=='ready'||!editable||pending.length)return;
  const d=new Date(),y=d.getUTCFullYear();
  send('write',{bytes:[177,9,y>>8,y&255,d.getUTCMonth()+1,d.getUTCDate(),d.getUTCHours(),d.getUTCMinutes(),177]});
  clearTimeout(poll);poll=setTimeout(()=>{if(phase==='ready'&&!pending.length)send('write',{bytes:[178,4,255,178]})},1000);
}
function renderEditor(){
  const p=profiles[selected]||{};
  $('controls').hidden=!editable||!live||live.active;
  for(const el of $('slots').children)el.setAttribute('aria-pressed',String(Number(el.textContent)===selected));
  for(const [key,out,unit] of [['target','degrees','°F'],['hold','seconds',' s']]){
    const value=changes[key]??p[key];
    $(key).disabled=value==null||pending.length>0;
    if(value!=null)$(key).value=value;
    text(out,value==null?'Waiting':value+unit);
  }
  $('save').disabled=!live||live.active||pending.length>0||!Object.keys(changes).length;
  for(const el of $('slots').children)el.disabled=!!pending.length||!!Object.keys(changes).length;
  $('discard').hidden=!!pending.length||!Object.keys(changes).length;
  text('save',pending.length?'Waiting for confirmation…':'Save preset '+selected);
}
function nextWrite(){
  clearTimeout(queueTimer);
  if(!pending.length){text('notice','Preset '+selected+' confirmed by your Switch.');renderEditor();return}
  if(!live||live.active||Date.now()-last>15000){pending=[];text('notice','Save paused. Refresh while the device is idle.');renderEditor();return}
  const {kind,value}=pending[0],bytes=Protocol.edit(kind,selected,value);
  if(!bytes)return;
  send('write',{bytes});
  queueTimer=setTimeout(()=>{pending=[];text('notice','No confirmation. Refresh and check the preset before trying again.');renderEditor()},4500);
}
function packet(bytes){
  const event=Protocol.decode(bytes);if(!event)return;
  if(event.kind==='status'){
    if(!live) {if(!Object.keys(changes).length)selected=event.preset;text('notice',editable?'Choose a preset to edit. Use the device button to start.':'Read-only connection. This model has no verified control commands.')}
    live=event;last=Date.now();
    text('battery',(event.charging?'Charging · ':'')+event.battery+'%');
    text('temp',event.temp+'°'+event.unit);
    text('activity',(event.active?'Heating · '+event.left+'s left':'Idle')+' · Preset '+event.preset);
    clearTimeout(expiry);
    expiry=setTimeout(()=>{live=null;text('temp','—');text('activity','Status expired');text('battery','');text('notice',editable?'Wake your device and refresh for new readings.':'Wake your device and reconnect for new readings.');renderEditor()},15000);
  } else {
    (profiles[event.preset]??={})[event.kind]=event.value;
    if(event.preset===selected && pending[0]?.kind===event.kind && pending[0].value===event.value){
      delete changes[event.kind];pending.shift();nextWrite();
    }
  }
  renderEditor();
}
function receive(e){
  switch(e.type){
  case 'boot':
    saved=e.saved||'';if(saved)scan(true);break;
  case 'found':
    if(phase!=='scan'||seen.has(e.id)||(automatic&&e.id!==saved))return;
    seen.add(e.id);
    if(automatic&&e.id===saved){connect(e.id);return}
    document.querySelector('main').classList.add('found');
    $('change').hidden=true;text('headline',wide?'Nearby Bluetooth devices':'Choose your Switch');text('detail',wide?'Choose your own Switch. Kiln will check its identity before saving it.':'Tap your device to connect.');const b=document.createElement('button');
    b.textContent=(e.name||'Nearby device')+(wide&&Number.isFinite(e.rssi)?' · '+e.rssi+' dBm':'');const label=document.createElement('span');label.textContent='Connect';b.append(label);b.onclick=()=>connect(e.id);$('devices').append(b);break;
  case 'end':
    if(phase!=='scan')return;
    phase='idle';
    if(!seen.size)pair('No Switch found','Disconnect LabLink and wake your Switch. Hold + and − together for 3 seconds while idle to toggle pairing, then scan again.','Try again');
    else text('find','Search again');
    $('wide').hidden=wide;break;
  case 'ready':
    if(phase!=='connecting')return;
    phase='ready';saved=e.id;attempts=0;profiles={};changes={};pending=[];live=null;editable=e.control;
    $('pair').hidden=true;$('desk').hidden=false;
    text('name',e.name||e.model);text('meta',e.model+' · Bluetooth');text('link','Connected');text('battery','');text('temp','—');text('activity','Waiting for readings');
    text('notice',editable?'Waiting for device status. If this takes a while, wake your Switch and refresh.':'Read-only connection. This model has no verified control commands.');
    if(e.basic){text('activity','Bluetooth connected');text('notice','Your Switch GO is linked. This firmware does not expose the expected live data service. Controls are off.')}
    $('refresh').hidden=!editable;renderEditor();refresh();break;
  case 'battery':
    if(phase==='ready'&&Number.isInteger(e.value)&&e.value>=0&&e.value<=100)text('battery',e.value+'%');
    break;
  case 'packet':if(phase==='ready')packet(e.bytes);break;
  case 'lost':
    stopTimers();phase='idle';
    if(saved && attempts++<2){pair('Connection lost','Trying your saved device again…','Reconnect');timer=setTimeout(()=>scan(true),1600);break}
    pair('Connection lost','Wake your Switch and try connecting again.','Reconnect');break;
  case 'error':
    stopTimers();phase='idle';pair('Couldn’t connect',e.message,'Try again');break;
  case 'resume':if(phase==='ready')refresh();break;
  }
}
for(let i=1;i<=5;i++){
  const button=document.createElement('button');button.textContent=i;button.setAttribute('aria-label','Edit preset '+i);
  button.onclick=()=>{selected=i;renderEditor()};$('slots').append(button);
}
for(const key of ['target','hold'])$(key).oninput=()=>{
  const v=Number($(key).value);
  if(v===profiles[selected]?.[key])delete changes[key];else changes[key]=v;
  renderEditor();
};
$('find').onclick=()=>{attempts=0;if(['scan','connecting'].includes(phase))leave();else scan(!!saved)};
$('wide').onclick=()=>{attempts=0;scan(false,true)};
$('change').onclick=()=>{leave();scan(false)};
$('discard').onclick=()=>{changes={};renderEditor()};
$('save').onclick=()=>{pending=Object.entries(changes).map(([kind,value])=>({kind,value}));renderEditor();nextWrite()};
$('refresh').onclick=refresh;$('disconnect').onclick=()=>leave();
$('help').onclick=()=>$('info').showModal();$('close').onclick=()=>$('info').close();
$('forget').onclick=()=>$('confirm').showModal();$('cancel').onclick=()=>$('confirm').close();
$('remove').onclick=()=>{$('confirm').close();leave(true)};
send('boot');
