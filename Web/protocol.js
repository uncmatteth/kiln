'use strict';
const Protocol = (() => {
  function valid(n,min,max) {return Number.isInteger(n) && n>=min && n<=max}
  function decode(b) {
    if(!Array.isArray(b)||b.length!==b[1]||b[0]!==b[b.length-1]||!b.every(n=>valid(n,0,255)))return null;
    const word=i=>b[i]*256+b[i+1];
    if(b[0]===0xa9 && b.length===20 && valid(b[3],1,5) && [12,15].includes(b[12]) && valid(b[16],0,100) && [0,170].includes(b[7]))
      return {kind:'status',preset:b[3],active:b[7]===170,temp:word(10),unit:b[12]===15?'F':'C',left:b[13],battery:b[16],charging:b[17]===170};
    if(!valid(b[2],1,5))return null;
    if(b[0]===0xa3 && b.length===8 && valid(word(3),250,650))return {kind:'target',preset:b[2],value:word(3)};
    if(b[0]===0xa7 && b.length===6 && valid(word(3),10,90))return {kind:'hold',preset:b[2],value:word(3)};
    return null;
  }
  function edit(kind,preset,value) {
    if(!valid(preset,1,5))return null;
    if(kind==='target' && valid(value,250,650)){
      const c=Math.round((value-32)*5/9);
      return [179,8,preset,value>>8,value&255,c>>8,c&255,179];
    }
    if(kind==='hold' && valid(value,10,90))return [183,6,preset,0,value,183];
    return null;
  }
  return {decode,edit};
})();
if(typeof module!=='undefined')module.exports=Protocol;
