const $=id=>document.getElementById(id);
let worker;
async function ensureWorker(){
 if(worker)return worker;
 const bytes=b=>Uint8Array.from(atob(b),c=>c.charCodeAt(0));
 const src=URL.createObjectURL(new Blob([bytes('WORKER_HERE')],{type:'text/javascript'}));
 worker=await Tesseract.createWorker('eng',1,{workerPath:src,workerBlobURL:false,cacheMethod:'none',gzip:false});
 URL.revokeObjectURL(src);
 await worker.setParameters({tessedit_pageseg_mode:'6'});
 return worker;
}
async function recognize(canvas){await ensureWorker();return (await worker.recognize(canvas)).data.text}
// Single-line read (titles, levels). Restores the block mode afterwards.
async function recognizeLine(canvas,whitelist=''){
 await ensureWorker();
 await worker.setParameters({tessedit_pageseg_mode:'7',tessedit_char_whitelist:whitelist});
 try{return (await worker.recognize(canvas)).data.text}finally{await worker.setParameters({tessedit_pageseg_mode:'6',tessedit_char_whitelist:''})}
}
function canvas(w,h){const a=document.createElement('canvas');a.width=Math.round(w);a.height=Math.round(h);return a}
function ctx(a){return a.getContext('2d',{willReadFrequently:true})}
function locate(a){
 const {width:w,height:h}=a,p=ctx(a).getImageData(0,0,w,h).data;
 let best;
 for(let y=h-1;y>=0;y-=2){
  let left=-1,x=0;
  while(x<w){
   let i=4*(w*y+x),r=p[i],g=p[i+1],b=p[i+2];
   if(r>208&&g<115&&b<128){if(left<0)left=x}
   else if(left>=0){
    const len=x-left,sc=len/258;
    if(len>70&&left+len*2.22<=w+4&&y>525*sc){
     let n=0;
     for(let k=0;k<10;k++){const j=4*(w*y+Math.round(x+len*(.24+.095*k))); if(p[j]<55&&p[j+1]>117&&p[j+1]<205&&p[j+2]>207)n++}
     if(n>=9&&(!best||best.len<len))best={x:left-55*sc,y:y-600*sc,s:sc,len,row:y}
    }
    left=-1;
   }
   x++;
  }
 }
 if(!best)return null;
 const col=Math.round(best.x+94*best.s);
 let y=best.row;
 while(y>0){const i=((y-1)*w+col)*4;if(!(p[i]>208&&p[i+1]<115&&p[i+2]<128))break;y--}
 best.y=y-566*best.s;
 return best;
}
function crop(a,box,isNew,scale=1.5){
 let {x,y,s}=box,b=canvas(452*scale,122*scale),g=ctx(b);
 g.fillStyle='white';g.fillRect(0,0,b.width,b.height);
 g.drawImage(a,x+194*s,y+(isNew?365:136)*s,452*s,122*s,0,0,b.width,b.height);
 const arr=g.getImageData(0,0,b.width,b.height);
 for(let i=0;i<arr.data.length;i+=4){
  const [r,g,b]=[arr.data[i],arr.data[i+1],arr.data[i+2]];
  let v=Math.max(r,g,b)-Math.min(r,g,b)>65?255:Math.max(0,Math.min(255,(g-128)*3.9));
  arr.data[i]=arr.data[i+1]=arr.data[i+2]=v;
 }
 g.putImageData(arr,0,0);return b;
}
const E=window.ForgeEngine,Inv=window.Inventory,CP=window.CardParse,GD=window.GameData;
const labels=GD.STAT_LABELS,caps=GD.STAT_CAPS,slots=Inv.SLOT_NAMES;
// Start profile: the build read from the game on 17 Dec 2026 (all cards checked against screenshots).
const seed=[
 ['Top Hat',0,92900,{dc:16.1,as:27.4},95],['ArmorSkirt',0,43600,{cd:47.9,as:34.6},19],
 ['Gauntlet',1190,0,{cc:6.31,me:49.5},6],['Clock',13500,0,{me:47,ls:11},112],['Emerald',12800,0,{dc:19.6,as:25},107],
 ['Rapier',21700,0,{ls:15.5,cd:40.7},109],['Riding Boots',0,84900,{as:38.3,d:14.5},86],['Harness',0,40700,{me:40.4,dc:7.79},14],
 ['Droid',3920000,31300000,{as:9.39,cc:10.5},1,'Ultimate'],['Enchanted Elk',855000,6960000,{ls:19.6,dc:14.8},1,'Ultimate'],
 ['Spectral Tiger',2730000,7420000,{h:11.8,me:38.6},1,'Mythic'],['Genie',912000,22200000,{cd:32.2,as:32.3},1,'Mythic']
].map(([name,d,h,stats,level,rarity],i)=>Inv.normalizeItem({id:'seed_'+i,name,species:i>=8?name:undefined,d,h,stats,level,rarity},Inv.kindForSlot(i)));
function parseItem(text,one=false){
 let lines=text.trim().split(/\n+/).map(l=>l.trim().replace(/,/g,'.')).filter(Boolean);
 if(lines.length!==(one?2:3))return null;
 const m=lines[0].match(/^([0-9]+(?:\.[0-9]+)?)\s*([kmbt]?)\s*(health|damage)\b/i);
 if(!m)return null;
 let item={name:'Nytt utstyr',d:0,h:0,stats:{}};
 item[m[3].toLowerCase()==='health'?'h':'d']=+m[1]*({'':1,k:1e3,m:1e6,b:1e9,t:1e12}[m[2].toLowerCase()]);
 if(!(item.d+item.h>0))return null;
 for(let l of lines.slice(1)){
  let z=l.match(/^[+−–-]?\s*([0-9]+(?:\.[0-9]+)?)\s*%\s*(.+?)$/);if(!z)return null;
  let t=z[2].replace(/[^a-z]/gi,'').toLowerCase().replace('critdamage','criticaldamage').replace('critchance','criticalchance').replace('healthregeneration','healthregen');
  let k=Object.keys(labels).find(k=>labels[k].replace(/ /g,'').toLowerCase()===t);
  if(!k||item.stats[k]||+z[1]>caps[k]||+z[1]<1)return null;
  item.stats[k]=+z[1];
 }
 return item;
}
const signature=a=>Inv.statSignature(a);
const match=(a,b)=>!!a&&!!b&&signature(a)===signature(b);
const stats=E.stats,speed=E.interval;
const fmt=(v,n=2)=>Number(v).toLocaleString('nb-NO',{maximumFractionDigits:n});
const pct=v=>v===Infinity?'Ny heling':(v>1e-7?'+':'')+fmt(Math.abs(v)<1e-7?0:100*v)+' %';
const unit=v=>v>=1e9?fmt(v/1e9,3)+'b':v>=1e6?fmt(v/1e6,3)+'m':v>=1000?fmt(v/1e3,3)+'k':fmt(v);
const sign=v=>v>1e-6?'up':v< -1e-6?'down':'';
const odds=[[100,0,0,0,0,0],[99.5,0.5,0,0,0,0],[99,1,0,0,0,0],[98,2,0,0,0,0],[95,5,0,0,0,0],[90,10,0,0,0,0],[79.664,20,0.336,0,0,0],[77.64,21.8,0.56,0,0,0],[75.305,23.762,0.933,0,0,0],[72.544,25.901,1.555,0,0,0],[69.176,28.232,2.592,0,0,0],[64.908,30.772,4.32,0,0,0],[59.258,33.542,7.2,0,0,0],[51.439,36.561,12,0,0,0],[40.149,39.851,20,0,0,0],[35.862,43.438,20.7,0,0,0],[31.228,47.347,21.425,0,0,0],[26.217,51.609,22.174,0,0,0],[20.796,56.253,22.95,0,0,0],[15,61.246,23.754,0,0,0],[15,60.415,24.585,0,0,0],[15,59.554,25.446,0,0,0],[15,58.664,26.336,0,0,0],[15,57.742,27.258,0,0,0],[15,56.788,28.212,0,0,0],[15,55.801,29.199,0,0,0],[15,54.779,30.221,0,0,0],[15,53.648,31.279,0.073,0,0],[15,52.505,32.374,0.121,0,0],[15,51.291,33.507,0.202,0,0],[15,49.984,34.68,0.336,0,0],[15,48.547,35.894,0.56,0,0],[15,46.917,37.15,0.933,0,0],[15,44.995,38.45,1.555,0,0],[15,42.612,39.796,2.592,0,0],[15,39.491,41.189,4.32,0,0],[15,35.17,42.63,7.2,0,0],[15,28.878,44.122,12,0,0],[15,19.333,45.667,20,0,0],[15,15,49.5,20.5,0,0],[15,15,48.988,21.013,0,0],[15,15,48.462,21.538,0,0],[15,15,47.924,22.076,0,0],[15,15,47.372,22.628,0,0],[15,15,46.806,23.194,0,0],[15,15,46.154,23.774,0.073,0],[15,15,45.511,24.368,0.121,0],[15,15,44.821,24.977,0.202,0],[15,15,44.062,25.602,0.336,0],[15,15,43.198,26.242,0.56,0],[15,15,42.169,26.898,0.933,0],[15,15,40.875,27.57,1.555,0],[15,15,39.149,28.259,2.592,0],[15,15,36.714,28.966,4.32,0],[15,15,33.11,29.69,7.2,0],[15,15,27.568,30.432,12,0],[15,15,18.807,31.193,20,0],[15,15,15,34.84,20.16,0],[15,15,15,34.679,20.321,0],[15,15,15,34.516,20.484,0],[15,15,15,34.352,20.648,0],[15,15,15,34.187,20.813,0],[15,15,15,34.021,20.979,0],[15,15,15,33.853,21.147,0],[15,15,15,33.684,21.316,0],[15,15,15,33.513,21.487,0],[15,15,15,33.341,21.659,0],[15,15,15,33.168,21.832,0],[15,15,15,32.993,22.007,0],[15,15,15,32.817,22.183,0],[15,15,15,32.567,22.36,0.073],[15,15,15,32.34,22.539,0.121],[15,15,15,32.079,22.719,0.202],[15,15,15,31.763,22.901,0.336],[15,15,15,31.356,23.084,0.56],[15,15,15,30.798,23.269,0.933],[15,15,15,29.99,23.455,1.555],[15,15,15,28.765,23.643,2.592],[15,15,15,26.848,23.832,4.32],[15,15,15,23.777,24.023,7.2],[15,15,15,18.785,24.215,12],[15,15,15,15,20,20],[15,15,15,15,19.74,20.26],[15,15,15,15,19.477,20.523],[15,15,15,15,19.21,20.79],[15,15,15,15,18.94,21.06],[15,15,15,15,18.666,21.334],[15,15,15,15,18.388,21.612],[15,15,15,15,18.107,21.893],[15,15,15,15,17.823,22.177],[15,15,15,15,17.535,22.465],[15,15,15,15,17.243,22.757],[15,15,15,15,16.947,23.053],[15,15,15,15,16.647,23.353],[15,15,15,15,16.343,23.657],[15,15,15,15,16.036,23.964],[15,15,15,15,15.724,24.276],[15,15,15,15,15.409,24.591],[15,15,15,15,15.089,24.911],[15,15,15,15,15,25]],cost=[2,2,3,3,4,4,5,5,6,6,7,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,0];
const mountOdds=[[100,0,0,0,0,0],[99.99,0.01,0,0,0,0],[99.983,0.017,0,0,0,0],[99.971,0.029,0,0,0,0],[99.951,0.049,0,0,0,0],[99.916,0.084,0,0,0,0],[99.858,0.142,0,0,0,0],[99.759,0.241,0,0,0,0],[99.59,0.41,0,0,0,0],[99.302,0.698,0,0,0,0],[98.814,1.186,0,0,0,0],[97.984,2.016,0,0,0,0],[96.573,3.427,0,0,0,0],[94.174,5.826,0,0,0,0],[90.095,9.905,0,0,0,0],[83.162,16.838,0,0,0,0],[80,20,0,0,0,0],[75,25,0,0,0,0],[68.75,31.25,0,0,0,0],[60.938,39.063,0,0,0,0],[51.172,48.828,0,0,0,0],[38.892,61.035,0.073,0,0,0],[23.585,76.294,0.121,0,0,0],[15,84.798,0.202,0,0,0],[15,84.664,0.336,0,0,0],[15,84.44,0.56,0,0,0],[15,84.067,0.933,0,0,0],[15,83.445,1.555,0,0,0],[15,82.408,2.592,0,0,0],[15,80.68,4.32,0,0,0],[15,77.8,7.2,0,0,0],[15,73,12,0,0,0],[15,65,20,0,0,0],[15,61,24,0,0,0],[15,56.2,28.8,0,0,0],[15,50.44,34.56,0,0,0],[15,43.528,41.472,0,0,0],[15,35.161,49.766,0.073,0,0],[15,25.159,59.72,0.121,0,0],[15,15,69.798,0.202,0,0],[15,15,69.664,0.336,0,0],[15,15,69.44,0.56,0,0],[15,15,69.067,0.933,0,0],[15,15,68.445,1.555,0,0],[15,15,67.408,2.592,0,0],[15,15,65.68,4.32,0,0],[15,15,62.8,7.2,0,0],[15,15,58,12,0,0],[15,15,50,20,0,0],[15,15,48.5,21.5,0,0],[15,15,46.888,23.113,0,0],[15,15,45.154,24.846,0,0],[15,15,43.291,26.709,0,0],[15,15,41.287,28.713,0,0],[15,15,39.061,30.866,0.073,0],[15,15,36.698,33.181,0.121,0],[15,15,34.129,35.67,0.202,0],[15,15,31.319,38.345,0.336,0],[15,15,28.219,41.221,0.56,0],[15,15,24.755,44.312,0.933,0],[15,15,20.809,47.636,1.555,0],[15,15,15,52.408,2.592,0],[15,15,15,50.68,4.32,0],[15,15,15,47.8,7.2,0],[15,15,15,43,12,0],[15,15,15,35,20,0],[15,15,15,34.26,20.74,0],[15,15,15,33.493,21.507,0],[15,15,15,32.697,22.303,0],[15,15,15,31.872,23.128,0],[15,15,15,30.943,23.984,0.073],[15,15,15,30.008,24.872,0.121],[15,15,15,29.007,25.792,0.202],[15,15,15,27.918,26.746,0.336],[15,15,15,26.704,27.736,0.56],[15,15,15,25.305,28.762,0.933],[15,15,15,23.619,29.826,1.555],[15,15,15,21.478,30.93,2.592],[15,15,15,18.606,32.074,4.32],[15,15,15,15,32.8,7.2],[15,15,15,15,28,12],[15,15,15,15,20,20],[15,15,15,15,19.74,20.26],[15,15,15,15,19.477,20.523],[15,15,15,15,19.21,20.79],[15,15,15,15,18.94,21.06],[15,15,15,15,18.666,21.334],[15,15,15,15,18.388,21.612],[15,15,15,15,18.107,21.893],[15,15,15,15,17.823,22.177],[15,15,15,15,17.535,22.465],[15,15,15,15,17.243,22.757],[15,15,15,15,16.947,23.053],[15,15,15,15,16.647,23.353],[15,15,15,15,16.343,23.657],[15,15,15,15,16.036,23.964],[15,15,15,15,15.724,24.276],[15,15,15,15,15.409,24.591],[15,15,15,15,15.089,24.911],[15,15,15,15,15,25]], trees=[{"names":["Forge Timer","Forge Upgrade Cost","Equipment Sell Price","Hammer Thief Hammer Bonus","Hammer Thief Coin Bonus","Auto Forge","Free Forge Chance","Max Offline Time","Coin Offline Reward","Hammer Offline Reward"],"nodes":[[0,[],1],[1,[],1],[2,[0,1],1],[3,[2],1],[4,[2],1],[5,[3,4],1],[6,[5],1],[7,[6],1],[8,[7],1],[9,[7],1],[0,[8],2],[1,[9],2],[2,[10,11],2],[3,[12],2],[4,[12],2],[5,[13,14],2],[6,[15],2],[7,[16],2],[8,[17],2],[9,[17],2],[0,[18],3],[1,[19],3],[2,[20,21],3],[3,[22],3],[4,[22],3],[5,[23,24],3],[6,[25],3],[7,[26],3],[8,[27],3],[9,[27],3],[0,[28],4],[1,[29],4],[2,[30,31],4],[3,[32],4],[4,[32],4],[5,[33,34],4],[6,[35],4],[7,[36],4],[8,[37],4],[9,[37],4],[0,[38],5],[1,[39],5],[2,[40,41],5],[3,[42],5],[4,[42],5],[5,[43,44],5],[6,[45],5],[7,[46],5],[8,[47],5],[9,[47],5],[0,[48],6],[1,[49],6],[2,[50,51],6],[3,[52],6],[4,[52],6],[8,[53],6],[9,[54],6]]},{"names":["Tech Research Timer","Skill Damage Mastery","Skill Passive Damage","Skill Passive Health","Tech Node Upgrade Cost","Pet Damage Mastery","Pet Health Mastery","Skill Summon Cost","Common Egg Timer","Rare Egg Timer","Epic Egg Timer","Legendary Egg Timer","Ultimate Egg Timer","Mythic Egg Timer","Extra Egg Chance","Ghost Town Skill Ticket Bonus","Zombie Rush Tech Potion Bonus","Heroic Egg Timer","Infinite Egg Timer","Eternal Egg Timer"],"nodes":[[0,[],1],[1,[0],1],[2,[1],1],[3,[1],1],[4,[2,3],1],[5,[4],1],[6,[4],1],[7,[5,6],1],[8,[7],1],[9,[7],1],[10,[8],1],[11,[9],1],[12,[10],1],[13,[11],1],[14,[12,13],1],[15,[14],1],[16,[14],1],[0,[15,16],2],[1,[17],2],[2,[18],2],[3,[18],2],[4,[19,20],2],[5,[21],2],[6,[21],2],[7,[22,23],2],[8,[24],2],[9,[24],2],[10,[25],2],[11,[26],2],[12,[27],2],[13,[28],2],[14,[29,30],2],[15,[31],2],[16,[31],2],[0,[32,33],3],[1,[34],3],[2,[35],3],[3,[35],3],[4,[36,37],3],[5,[38],3],[6,[38],3],[7,[39,40],3],[8,[41],3],[9,[41],3],[10,[42],3],[11,[43],3],[12,[44],3],[13,[45],3],[14,[46,47],3],[15,[48],3],[16,[48],3],[0,[49,50],4],[1,[51],4],[2,[52],4],[3,[52],4],[4,[53,54],4],[5,[55],4],[6,[55],4],[7,[56,57],4],[8,[58],4],[9,[58],4],[10,[59],4],[11,[60],4],[12,[61],4],[13,[62],4],[14,[63,64],4],[15,[65],4],[16,[65],4],[0,[66,67],5],[1,[68],5],[2,[69],5],[3,[69],5],[4,[70,71],5],[5,[72],5],[6,[72],5],[7,[73,74],5],[8,[75],5],[9,[75],5],[10,[76],5],[11,[77],5],[12,[78],5],[13,[79],5],[14,[80,81],5],[15,[82],5],[16,[82],5],[1,[83,84],6],[2,[85],6],[3,[85],6],[4,[86,87],6],[5,[88],6],[6,[88],6],[7,[89,90],6],[8,[91],6],[9,[91],6],[10,[92],6],[11,[93],6],[12,[94],6],[13,[95],6],[17,[96],6],[18,[97],6],[19,[98,99],6],[15,[100],6],[16,[100],6]]},{"names":["Weapon Mastery","Helmet Mastery","Glove Mastery","Body Mastery","Necklace Mastery","Shoe Mastery","Ring Mastery","Belt Mastery","Mount Damage Mastery","Mount Health Mastery","Weapon Level Up","Helmet Level Up","Glove Level Up","Body Level Up","Necklace Level Up","Shoe Level Up","Ring Level Up","Belt Level Up","Mount Summon Cost","Extra Mount Chance"],"nodes":[[0,[],1],[1,[],1],[2,[0],1],[3,[1],1],[4,[2],1],[5,[3],1],[6,[4],1],[7,[5],1],[8,[6,7],1],[9,[8],1],[10,[9],1],[11,[9],1],[12,[10],1],[13,[11],1],[14,[12],1],[15,[13],1],[16,[14],1],[17,[15],1],[18,[16,17],1],[19,[18],1],[0,[19],2],[1,[19],2],[2,[20],2],[3,[21],2],[4,[22],2],[5,[23],2],[6,[24],2],[7,[25],2],[8,[26,27],2],[9,[28],2],[10,[29],2],[11,[29],2],[12,[30],2],[13,[31],2],[14,[32],2],[15,[33],2],[16,[34],2],[17,[35],2],[18,[36,37],2],[19,[38],2],[0,[39],3],[1,[39],3],[2,[40],3],[3,[41],3],[4,[42],3],[5,[43],3],[6,[44],3],[7,[45],3],[8,[46,47],3],[9,[48],3],[10,[49],3],[11,[49],3],[12,[50],3],[13,[51],3],[14,[52],3],[15,[53],3],[16,[54],3],[17,[55],3],[18,[56,57],3],[19,[58],3],[0,[59],4],[1,[59],4],[2,[60],4],[3,[61],4],[4,[62],4],[5,[63],4],[6,[64],4],[7,[65],4],[8,[66,67],4],[9,[68],4],[10,[69],4],[11,[69],4],[12,[70],4],[13,[71],4],[14,[72],4],[15,[73],4],[16,[74],4],[17,[75],4],[18,[76,77],4],[19,[78],4],[0,[79],5],[1,[79],5],[2,[80],5],[3,[81],5],[4,[82],5],[5,[83],5],[6,[84],5],[7,[85],5],[8,[86,87],5],[9,[88],5],[10,[89],5],[11,[89],5],[12,[90],5],[13,[91],5],[14,[92],5],[15,[93],5],[16,[94],5],[17,[95],5],[18,[96,97],5],[19,[98],5],[0,[99],6],[1,[99],6],[2,[100],6],[3,[101],6],[4,[102],6],[5,[103],6],[6,[104],6],[7,[105],6],[8,[106,107],6],[9,[108],6],[18,[109],6]]}];
const trinity={name:'Trinity',d:12700,h:0,stats:{rg:1.33,as:15.9}};
const nowOpts={kind:'me',extra:20,dmg:31.2e6,hp:95.6e6,weight:50,te:15,tp:12,uptime:80,usable:55,fifth:60,enemy:5,skills:[],profile:'balanced',customAttack:60};
const sum=(g,k)=>g.reduce((a,t)=>a+((t&&t[k])||0),0);
const change=E.change,anchor=E.anchor;
const build=(gear,o,base,kind=o.kind,skills=o.skills)=>E.evaluate(gear,o,base,kind,skills);
const compare=(gear,slot,item,opt,kind=opt.kind)=>E.compareSwap(gear,slot,item,opt,kind);
function verdict(gain){return gain>0.000001?'BYTT':'SELG'}
function forecast(gear,opt){
 const base=anchor(gear,opt),a=build(gear,opt,base);
 return Object.keys(labels).filter(k=>!['sd','sc','ra','me'].includes(k)||k===opt.kind).map(k=>{
 const extra={d:0,h:0,stats:{[k]:caps[k]}};
 return [k,change(build(gear.concat(extra),opt,base).score,a.score)]
 }).sort((a,b)=>b[1]-a[1])
}
function optimize(g,o,pool,skills,base=anchor(g,o),kind=o.kind){return E.optimizeTeam(g,pool,o,base,kind)}
const rarities=['Common','Rare','Epic','Legendary','Ultimate','Mythic'],hours=[.5,2,4,8,16,32],xp=[100,500,7000,150000,750000,1600000],petBase=[100,500,15000,150000,750000,1600000];
const examples=[
 {id:'ex_genie44',kind:'pet',role:'pet',name:'Genie',species:'Genie',rarity:'Mythic',level:44,d:1390000,h:34100000,stats:{as:24.4,h:3.66}},
 {id:'ex_dragon46',kind:'mount',role:'mount',name:'Mini Dragon',species:'Mini Dragon',rarity:'Ultimate',level:46,d:5130000,h:41000000,stats:{me:4.73,d:2.24}},
 {id:'ex_dragon1',kind:'mount',role:'mount',name:'Mini Dragon',species:'Mini Dragon',rarity:'Ultimate',level:1,d:3920000,h:31300000,stats:{cc:11.4,sd:18.4}}
];
const initialEgg=()=>({lv:86,progress:5,shells:17,slots:3,free:0,bonus:12,timer:0,stock:[0,0,4,49,28,0],done:[0,0,0,0,0,2],asc:0});
function projection(z){
 let l=z.lv-1,from=z.progress,paid=Math.floor(z.shells/100),n=paid+Math.round(paid*z.bonus/100),est=Array(6).fill(0),none=1,spent=0;
 if(l<0)return null;
 while(n&&l<99){
  const m=Math.min(n,cost[l]-from);if(m<=0)break;
  odds[l].forEach((q,i)=>est[i]+=m*q/100);
  none*=Math.pow(1-odds[l][5]/100,m);
  n-=m;spent+=m;from+=m;
  if(from===cost[l]){l++;from=0}
 }
 return {l:l+1,from,est,spent,none,paid,extra:n,remain:cost.slice(z.lv-1).reduce((a,b)=>a+b,0)-z.progress}
}
function eggPlan(g,o,z){
 const base=anchor(g,o),before=build(g,o,base),out=[];
 let rnd=3799;
 const rng=()=>((rnd=(Math.imul(rnd,1664525)+1013904223)>>>0)/4294967296);
 for(let i=0;i<6;i++){
  let gain=0,good=0,peak=0;
  const keys=Object.keys(labels);
  for(let v=0;v<180;v++){
   const r=[.5,1,1.5][v%3],stats={},n=i>=3||z.asc?2:1;
   for(let j=0;j<n;j++){
    let k;do{k=keys[Math.floor(rng()*keys.length)]}while(stats[k]||(k==='me'&&stats.ra)||(k==='ra'&&stats.me));
    stats[k]=1+rng()*(caps[k]-1);
   }
   const scale=petBase[i]*50**z.asc,pet={d:scale*r*1.14,h:scale*(2-r)*8*1.16,stats};
   let best=0;
   for(let j=9;j<=11;j++){const set=g.slice();set[j]=pet;best=Math.max(best,build(set,o,base).score/before.score-1)}
   if(best>0)good++;gain+=best;peak=Math.max(peak,best);
  }
  const time=hours[i]/(1+(z.timer+(z.speeds?.[i]||0))/100);
  out.push({i,gain:gain/180,good,peak,time,priority:gain/180/time});
 }
 return out.sort((a,b)=>b.priority-a.priority||b.i-a.i)
}
function findSlot(item,gear){return gear.findIndex((a,i)=>i<8&&match(item,a))}
function fingerprint(buffers){
 const a=canvas(226,122),g=ctx(a);
 buffers.forEach((b,i)=>g.drawImage(b,0,61*i,226,61));
 return g.getImageData(0,0,226,122).data;
}
function sameFrame(a,b){
 if(!a||!b||a.length!==b.length)return false;
 let diff=0;
 for(let i=0;i<a.length;i+=4)if(Math.abs(a[i]-b[i])>65&&++diff>7)return false;
 return true
}
async function readPair(frame,box){
 let pairs=[],raw=[];
 for(let zoom of [1.5,2,1]){
  const lines=[];
  for(let j of [false,true])lines.push(await recognize(crop(frame,box,j,zoom)));
  raw.push(lines.join('\n'));
  const [old,neo]=lines.map(l=>parseItem(l));
  if(!old||!neo||!!old.h!==!!neo.h)continue;
  if(pairs.some(([a,b])=>match(a,old)&&match(b,neo)))return {old,neo,raw};
  pairs.push([old,neo]);
 }
 return {raw};
}
// UI START
const firstLevels=[[5,5,5,2,1,1,5,5,5,5,5,5,5,1,1,1,5,5,3,1,4,2,4,1,1,1,4,1,1,2,2,2,1,1,1,1,1,1,1,1,2,1,1,1,1,1,1,3,1,1],[5,5,5,5,5,5,5,4,5,5,5,5,5,5,5,3,4,4,1,1,1,2,2,3,1,2,2,3,4,5,5,1,1,1,5,1,0,1],[5,5,5,5,5,5,5,5,5,5,5,5,5,5,5,5,5,5,2,2,3,2,2,2,1,2,1,1,1,1,3,3,2,1,2,2,1,1,1,0]];
const costs=[[30,42,59,82,115],[161,226,316,443,620],[868,1007,1168,1354,1571],[1823,2114,2452,2845,3300],[3828,4441,5151,5975,6931],[15000,17000,20000,25000,30000]];
const durations=[[5,10,20,40,80],[160,320,640,1280,1408],[1500,1680,1860,2040,2220],[2460,2700,3000,3300,3600],[3960,4380,4860,5340,5880],[6420,7080,7800,8580,9420]];
const coeff=[[2,-1,1,1,1,0,1,16,1,1],[4,2,2,2,-2,2,2,-1,10,10,10,10,10,10,2,1,2,60,60,60],[...Array(18).fill(2),-1,2]];
const numerals=['','I','II','III','IV','V','VI'];
function mod(b,x,tier){return b===0&&x===5?tier:coeff[b][x]}
function shown(b,x,n){return (n>0?'+':'')+fmt(n)+(b===0&&x===5?' hammere':b===2&&x>=10&&x<18?' nivåer':' %')}
function totalEffect(b,x){
 return trees[b].nodes.reduce((total,[k,,t],j)=>total+(k===x?mod(b,x,t)*data.tech.levels[b][j]:0),0)
}
function minutes(n){n=Math.floor(n+1e-7);return (n>=1440?Math.floor(n/1440)+' d ':'')+(n>=60?Math.floor(n%1440/60)+' t ':'')+(n%60||n<60?n%60+' min':'')}
function priceTime(tier,step,rate=totalEffect(1,0),rebate=-totalEffect(1,4)){
 return {mins:durations[tier-1][step]/(1+rate/100),price:Math.round(costs[tier-1][step]*(1-rebate/100))}
}
function detail(b,i){
 const [x,,tier]=trees[b].nodes[i],v=data.tech.levels[b][i],max=b===0&&x===5?1:5,unit=mod(b,x,tier),sum=totalEffect(b,x),node=trees[b].names[x];
 const d=document.createElement('details');d.className='steps';
 let html='<summary>'+node+' · '+v+'/'+max+'</summary>'+row('Fra denne noden',shown(b,x,v*unit))+row('Totalt i alle tiers',shown(b,x,sum));
 for(let s=0;s<max;s++){
  const q=priceTime(tier,s);
  html+='<div class="minirow"><span class="'+(s===v?'gold':s<v?'up':'')+'">'+(s<v?'✓ ':'')+s+' → '+(s+1)+'<small>'+shown(b,x,unit*(s+1))+' i noden</small></span><span>'+minutes(q.mins)+'<small>'+fmt(q.price)+' potions</small></span></div>'
 }
 d.innerHTML=html;return d
}
function techSummary(){
 const t=data.tech;
 $('progression').innerHTML=trees.map((u,j)=>{const done=t.levels[j].reduce((a,b)=>a+b),total=[265,515,555][j];return '<div class="rank">'+row(branches[j],done+' / '+total+' · '+fmt(100*done/total,1)+' %')+'<div class="bar"><i style="width:'+100*done/total+'%"></i></div></div>'}).join('')+note('Fart +'+totalEffect(1,0)+' % · rabatt '+(-totalEffect(1,4))+' %. Tid og pris for alle nivåer vises med disse bonusene, også for fullført forskning. Historisk forbruk er ukjent.');
 $('balance').value=t.balance;
 $('totEffects').innerHTML=trees.map((u,b)=>'<details><summary>'+branches[b]+'</summary>'+u.names.map((name,x)=>row(name,shown(b,x,totalEffect(b,x)))).join('')+'</details>').join('');
}
function rerank(r){
 const q=priceTime(r.tier,r.v),target=data.tech.goal,many=data.tech.balance>2500;
 let priority=r.val/(1+.105*Math.log(1+q.mins/100)+.055*Math.log(1+q.price/100));
 if(target==='auto'||target==='econ'){
  if(r.name==='Tech Research Timer')priority=180+(many?10:0)-q.mins/1000;
  if(r.name==='Tech Node Upgrade Cost')priority=185-q.mins/1000;
 }
 if(target==='combat'&&r.gain>0)priority=100+1e5*r.gain/Math.pow(q.mins,.45);
 if(target==='forge'&&r.name==='Forge Timer')priority=200-q.mins/1000;
 if(target==='pets'&&['Extra Egg Chance','Extra Mount Chance','Mount Summon Cost','Pet Damage Mastery','Pet Health Mastery'].includes(r.name))priority+=65;
 if(q.price>data.tech.balance)priority*=.1;
 return priority
}
function planned(open){
 const t=data.tech;
 let left=t.balance,rate=totalEffect(1,0),rebate=-totalEffect(1,4),n=0,mins=0,output='';
 
 
 for(const r of open){
  if(n>=4)break;
  const [x]=trees[r.b].nodes[r.i],q=priceTime(r.tier,r.v,rate,rebate);
  if(q.price>left)continue;
  const unit=mod(r.b,x,r.tier);
  left-=q.price;mins+=q.mins;n++;
  const sum=totalEffect(r.b,x);
  const benefit=shown(r.b,x,sum)+' → '+shown(r.b,x,sum+unit);
  const max=r.name==='Auto Forge'?1:5;
  output+='<button class="stepLink" type="button" data-b="'+r.b+'" data-tier="'+r.tier+'" data-i="'+r.i+'"><span><small class="category">'+branches[r.b]+' · Technology '+r.tier+'</small><b class="'+(n===1?'up':'')+'">'+n+'. '+r.name+' '+numerals[r.tier]+'</b><small>Delnivå '+r.v+'/'+max+' → '+(r.v+1)+'/'+max+' · '+benefit+'</small></span><span>'+minutes(q.mins)+'<small>'+fmt(q.price)+' potions</small><small class="jump">Vis node ↗</small></span></button>';
  if(r.name==='Tech Research Timer')rate+=unit;
  if(r.name==='Tech Node Upgrade Cost')rebate-=unit;
 }
 $('road').innerHTML=output+(n?row('Samlet tid',minutes(mins))+row('Potions etterpå',fmt(left)):'<p>Ingen tilgjengelig oppgradering innenfor budsjettet.</p>')+'<p>Forslaget viser ett steg per node og tar med rabatt og fart fra tidligere steg i listen. Oppdater nivåer og beholdning når du er ferdig for å få en ny prioritering.</p>'
}

const key='forge.local.v2';
// The 24.9% screenshot follows completion of Skill Summon Cost I.
firstLevels[1][7]=5;
const fresh=()=>({gear:structuredClone(seed),opt:structuredClone(nowOpts),history:[],pool:structuredClone(examples),egg:initialEgg(),mount:{ml:78,mp:7,keys:268,price:49},tech:{balance:15400,levels:trees.map((t,b)=>t.nodes.map((_,j)=>firstLevels[b][j]||0)),goal:'auto',forge:6,known:[true,true,true]}});
let data=fresh(),page=0,region=null,snap=null,petPick=null;
try{
 const raw=localStorage.getItem(key),d=JSON.parse(raw);
 if(d?.gear?.length===12&&d.opt.hp>0&&d.tech&&d.egg){
  if(!d.schema&&!localStorage.getItem(key+'.backup'))localStorage.setItem(key+'.backup',raw);// keep the pre-v4 profile untouched
  data=d;
 }else{const old=JSON.parse(localStorage.getItem('forge.local.v1'));if(old?.gear?.length===12){data.gear=old.gear;Object.assign(data.opt,old.opt)}}
}catch{}
// Mastery from the Tech Tree, used to read levels from shown values (verified 14/16 % pets, 12/12 % mounts).
function masteryPct(kind){
 if(!data?.tech)return null;
 return kind==='mount'?{d:2*nodeTotal(2,'Mount Damage Mastery'),h:2*nodeTotal(2,'Mount Health Mastery')}:{d:2*nodeTotal(1,'Pet Damage Mastery'),h:2*nodeTotal(1,'Pet Health Mastery')};
}
// Give older entries an id, kind, species and level. Never changes the numbers.
function migrate(){
 Inv.ensure(data);
 const known=seed.concat(examples);
 for(const a of Inv.all(data)){
  if(a.kind==='gear')continue;
  const k=known.find(z=>z.kind===a.kind&&Inv.statSignature(z)===Inv.statSignature(a));
  if(k){a.name=a.name&&!/^(Pet|Mount) /.test(a.name)?a.name.replace(/ · Lv\. ?\d+$/,''):k.name;a.species??=k.species||k.name;a.rarity??=k.rarity;a.level??=k.level}
  const lv=/Lv\. ?(\d+)/.exec(a.name||'');if(lv&&!a.level)a.level=+lv[1];
  a.name=(a.name||'').replace(/ · Lv\. ?\d+$/,'');
  const cat=a.kind==='mount'?GD.MOUNTS:GD.PETS,sp=cat[a.species]||cat[a.name];
  if(sp){a.species=sp.name;a.rarity??=sp.rarity}
  if(!a.level&&a.species){const r=E.inferLevel(a.kind,a.species,a.d,a.h,masteryPct(a.kind));if(r&&r.candidates.length===1)a.level=r.level}
 }
 data.opt.profile??='balanced';data.opt.customAttack??=60;data.log??=[];
}
const esc=x=>String(x).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const row=(name,value)=>'<div class="line"><span>'+name+'</span><b>'+value+'</b></div>';
const note=v=>'<div class="note">'+v+'</div>';
const decision=(action,gain,title='Samlet råd')=>'<div class="decision '+(gain<=.000001?'sell':'')+'"><div><small>'+title+'</small><br><strong>'+action+'</strong></div><div><b>'+pct(gain)+'</b><br><small>Samlet poengsum</small></div></div>';
if(!data.v3){
 for(const a of examples)if(!data.pool.concat(data.gear).some(z=>match(a,z)))data.pool.push(structuredClone(a));
 if(data.tech.levels[1][7]===4&&data.tech.levels[1].reduce((a,b)=>a+b,0)===127)data.tech.levels[1][7]=5;
 data.v3=true;
}
data.egg.done??=[0,0,0,0,0,2];
data.opt.weight=50;migrate();let manualSlot=null,unhatched=false;
let miniView=null,lastGear=null,lastCall=null,pair=null,undoStack=[],stream=null,epoch=0,timer=null,last=null,locked=false,editing=false,mode='Eksempel fra bildet ditt',busy=false;
const txt=(id,val)=>$(id).textContent=val;
function status(s,c='up'){txt('state',s);$('state').className=c}
function save(){
 try{localStorage.setItem(key,JSON.stringify(data));txt('persist','Profil lagret lokalt i denne nettleseren.')}
 catch{txt('persist','Lagring er av. Profilen gjelder bare denne økten.')}
}
function record(){undoStack.push(structuredClone(data));if(undoStack.length>25)undoStack.shift();syncUndo()}
function syncUndo(){for(const id of ['undo','undo2'])if($(id))$(id).disabled=!undoStack.length}
// Confirmed changes only. Recommendations are never written here.
function logChange(type,text){data.log.unshift({ts:new Date().toISOString(),type,text});if(data.log.length>300)data.log.length=300}
// The only place an equipped slot changes. Totals follow the model so the next advice uses the new build.
function apply(i,n,kind=data.opt.kind,why='bekreftet i spillet'){
 const {b}=compare(data.gear,i,n,data.opt,kind),old=data.gear[i];
 data.opt.dmg=b.d;data.opt.hp=b.h;data.opt.kind=kind;
 const neo=Inv.normalizeItem({...n,hypothetical:undefined},Inv.kindForSlot(i));delete neo.hypothetical;
 data.gear[i]=neo;
 logChange('swap',slots[i]+': '+(old?.name||'tom')+' → '+(neo.name||'nytt kort')+(neo.level?' Lv '+neo.level:'')+' ('+why+')');
}
function lines(a){return Object.entries(a.stats).map(([k,v])=>'+'+fmt(v)+' % '+labels[k])}
function profile(){
 const {gear,opt}=data,s=stats(gear);
 txt('kindLabel',opt.kind==='me'?'Melee':'Ranged');
 $('totals').innerHTML='<div class="split"><div class="tile"><small>Skade</small><strong>'+unit(opt.dmg)+'</strong></div><div class="tile"><small>Helse</small><strong>'+unit(opt.hp)+'</strong></div></div>'+Object.keys(labels).filter(k=>s[k]>0).map(k=>'<div class="line"><span>'+labels[k]+'</span><b>'+fmt(s[k])+' %</b></div>').join('');
 $('gearlist').replaceChildren();
 gear.forEach((a,i)=>{if(!a)return;const b=document.createElement('button');b.textContent=slots[i]+' · '+a.name;const z=document.createElement('span');z.textContent=lines(a).join('  /  ');b.append(z);b.onclick=()=>gearEdit(i);$('gearlist').append(b)});
 $('kind').value=opt.kind;$('extra').value=opt.extra;$('hp').value=+(opt.hp/1e6).toFixed(4);$('dmg').value=+(opt.dmg/1e6).toFixed(4);
 const ranks=forecast(gear,opt);
 $('ranks').innerHTML=ranks.map(([k,v])=>'<div class="rank"><div class="spread"><span>'+caps[k]+' % '+labels[k]+'</span><b>'+pct(v)+'</b></div><div class="bar"><i style="width:'+Math.max(0,v/ranks[0][1]*100)+'%"></i></div></div>').join('');
 let step=0;while(step<=4000&&speed(s.as+step/100)===speed(s.as))step++;
 txt('next',step<=4000?'Neste fartsøkning krever omtrent '+fmt(step/100)+' prosentpoeng Attack Speed. Intervallet går fra '+fmt(speed(s.as))+' til '+fmt(speed(s.as+step/100))+' s.':'Ingen ny fartsterskel innen +40 prosentpoeng.');
 historyList();save();syncOptions()
}
function historyList(){
 $('log').replaceChildren();if(!data.history.length){$('log').innerHTML='<p class="hint">Nye sammenligninger vises her.</p>';return}
 for(let t of data.history.slice(0,20)){
 const row=document.createElement('div');row.className='line';const l=document.createElement('span'),r=document.createElement('b');l.textContent=t.when+' · '+slots[t.slot]+' · '+lines(t.item).join(' / ');r.textContent=t.call+' '+pct(t.gain);r.className=sign(t.gain);r.style.whiteSpace='nowrap';row.append(l,r);$('log').append(row)}
}
function optionList(){return Object.entries(labels).map(([k,l])=>'<option value="'+k+'">'+l+'</option>').join('')}
function editor(id,a){
 let x=Object.entries(a.stats);if(x.length===1)x.push([Object.keys(labels).find(k=>!(k in a.stats)),0]);
 $(id).innerHTML='<div class="edit"><label>Damage</label><input aria-label="Damage" inputmode="decimal" value="'+a.d+'"><label>Health</label><input aria-label="Health" inputmode="decimal" value="'+a.h+'">'+x.map(([k,v])=>'<select aria-label="Bonus">'+optionList()+'</select><input aria-label="Prosent" inputmode="decimal" value="'+v+'">').join('')+'</div>';
 $(id).querySelectorAll('select').forEach((z,i)=>z.value=x[i][0]);
}
const num=str=>{let s=String(str).trim().toLowerCase().replace(',','.');const f={k:1e3,m:1e6,b:1e9,t:1e12}[s.slice(-1)];return f?Number(s.slice(0,-1))*f:Number(s)};
function values(id){
 const [d,h,a,b]=Array.from($(id).querySelectorAll('input'),e=>num(e.value)),[k,j]=Array.from($(id).querySelectorAll('select'),e=>e.value);
 if([d,h,a,b].some(v=>!isFinite(v)||v<0)||d+h<=0||a>500||b>500||k===j){alert('Sjekk verdiene. Bruk hele grunnverdier og to forskjellige bonuser.');return}
 return {name:'Oppdatert',d,h,stats:{[k]:a,[j]:b}}
}
function gearEdit(i){
 $('gearlist').hidden=true;$('gearedit').hidden=false;editor('fields',data.gear[i]);
 $('savegear').onclick=()=>{let a=values('fields');if(!a)return;record();a.name=data.gear[i].name;apply(i,a);$('cancelgear').click();profile();clearPair('Profilen er oppdatert.');last=null}
}
$('cancelgear').onclick=()=>{$('gearlist').hidden=false;$('gearedit').hidden=true};
function clearPair(msg){
 pair=null;editing=false;
 for(let k of ['buttons','editpair','result','fix','ocr','manual'])$(k).hidden=true;
 $('loading').hidden=false;txt('loading',msg);txt('heading','Utstyr');txt('tag',stream?'Direkte':'Lokal analyse');$('crops').replaceChildren();txt('raw','')
}
function tile(a,cap){
 return '<div class="tile"><span class="cap">'+cap+'</span><b>'+unit(a.d||a.h)+' '+(a.d?'Damage':'Health')+'</b><div>'+lines(a).join('<br>')+'</div></div>'
}
function showPair(i,b,log=false,kind=data.opt.kind){
 const a=data.gear[i],r=compare(data.gear,i,b,data.opt,kind);pair={i,b,kind};
 $('loading').hidden=true;$('fix').hidden=true;$('buttons').hidden=false;$('result').hidden=false;$('editpair').hidden=true;editing=false;
 txt('heading',slots[i]+' · '+unit(a.h||a.d)+' → '+unit(b.h||b.d)+' '+(a.h?'Health':'Damage'));txt('tag',mode);
 let teamNote='';
 if(data.pool.length){
  const {gear,opt,pool}=data,newGear=gear.slice();newGear[i]=b;
  const base=anchor(gear,opt);
  const current=optimize(gear,opt,pool,[],base),after=optimize(newGear,opt,pool,[],base,kind);
  const direct=r.total;
  r.total=change(after.value,current.value);r.pve=change(after.score.e.score,current.score.e.score);r.pvp=change(after.score.p.score,current.score.p.score);
  const lineup=(r.total>0?after:current).gear.slice(8);
  teamNote=note('Beste lag med '+(r.total>.000001?'nytt':'nåværende')+' kort · '+lineup.map(t=>t?esc(t.name)+' ('+unit(t.d)+')':'–').join(' / ')+'. Samlet råd forutsetter beste lag på hver side. Med samme lag som nå er endringen '+pct(direct)+'. Tallene nedenfor for skade og helse gjelder det aktive laget.');
 }
 const call=verdict(r.total);lastGear=r;
 $('equip').className=call==='BYTT'?'primary':'';
 $('result').innerHTML='<div role="status" class="hero '+(call==='BYTT'?'swap':'sellhero')+'">'+call+'</div>'+
 '<p class="sumline">DPS <b class="'+sign(r.dps)+'">'+pct(r.dps)+'</b> · Health <b class="'+sign(r.health)+'">'+pct(r.health)+'</b> · Samlet <b class="'+sign(r.total)+'">'+pct(r.total)+'</b> · '+esc((E.PROFILES[data.opt.profile]||E.PROFILES.balanced).label)+'</p>'+
 (i===5?'<label>Nytt våpen <select id="weapon"><option value="me">Melee</option><option value="ra">Ranged</option></select></label><p>Bekreft typen før du følger rådet. Bytte mellom typene er et estimat.</p>':'')+
 '<details><summary>Vis beregning</summary>'+row('Samlet endring',pct(r.total))+teamNote+'<div class="split">'+tile(a,'I bruk')+tile(b,b.name==='Trinity'?'Trinity':'Nytt')+'</div><div class="metrics">'+[[r.dps,'PvE-skade/s'],[r.ehp,'Effektiv helse'],[r.heal,'Heling/s inkl. regen']].map(([v,n])=>'<div><small>'+n+'</small><strong class="'+sign(v)+'">'+pct(v)+'</strong></div>').join('')+'</div>'+
 '<div class="split">'+[['PvE',r.pve,r.a.e,r.b.e],['PvP',r.pvp,r.a.p,r.b.p]].map(([name,v,a,b])=>'<div class="tile"><span class="cap gold">'+name+'</span><strong>'+pct(v)+'</strong><div>Heling/s '+unit(a.healing)+' → '+unit(b.healing)+'</div></div>').join('')+'</div>'+
 row('Fra Lifesteal / s · PvE',unit(r.a.e.ls)+' → '+unit(r.b.e.ls))+row('Fra Health Regen / s',unit(r.a.e.rg)+' → '+unit(r.b.e.rg))+row('Tid per angrep',fmt(r.a.interval)+' → '+fmt(r.b.interval)+' s')+
 Object.keys(labels).filter(k=>Math.abs(r.pre[k]-r.post[k])>.0001).map(k=>row(labels[k],fmt(r.pre[k])+' → '+fmt(r.post[k])+' %')).join('')+
 '<p class="hint">Poengsummen veier skade mot helse, blokk og nyttig heling. Skills er utelatt. '+(Math.abs(r.total)<.01?'Liten forskjell. Avrunding og kampforløp kan snu resultatet. ':'')+'Trykk kun på profilknappen under hvis du faktisk byttet.</p></details>';
 if(i===5){$('weapon').value=kind;$('weapon').onchange=()=>{const n=$('weapon').value;showPair(i,b,false,n);if(data.history[0]&&match(data.history[0].item,b)){data.history[0].kind=n;save()}}}
 if(log){
 lastCall={call,gain:r.total,pair};
 data.history.unshift({slot:i,item:b,kind,when:new Date().toLocaleTimeString('nb-NO',{hour:'2-digit',minute:'2-digit',second:'2-digit'}),gain:r.total,call});
 data.history=data.history.slice(0,100);historyList();save();syncOptions();
 if($('voice').checked&&window.speechSynthesis){speechSynthesis.cancel();let u=new SpeechSynthesisUtterance(call.toLowerCase()+'.');u.lang='nb-NO';const local=speechSynthesis.getVoices().find(v=>v.localService&&/^(nb|no)/.test(v.lang));if(local){u.voice=local;speechSynthesis.speak(u)}else status('Lest. Ingen lokal norsk stemme funnet.','gold')}
 }
}
$('manualslot').innerHTML=slots.slice(0,8).map((s,i)=>'<option value="'+i+'">'+s+'</option>').join('');
$('manualgo').onclick=()=>{editing=true;manualSlot=+$('manualslot').value;const a=data.gear[manualSlot];$('editpair').hidden=false;editor('left',a);editor('right',a);txt('loading','Til venstre står dagens kort. Skriv inn nye verdier til høyre. Bruk hele tall for grunnverdier, f.eks. 99600 for 99,6k.')};
$('edit').onclick=()=>{editing=!editing;$('editpair').hidden=!editing;if(editing){editor('left',data.gear[pair.i]);editor('right',pair.b)}};
$('recalc').onclick=()=>{let a=values('left'),b=values('right');if(!a||!b)return;const j=pair?pair.i:manualSlot;if(!match(a,data.gear[j])){record();apply(j,a);profile()}mode='Rettet';$('manual').hidden=true;showPair(j,b,true)};
$('equip').onclick=()=>{if(!pair)return;record();apply(pair.i,pair.b,pair.kind);profile();clearPair('Byttet er lagret i profilen. Venter på neste kort.');status('Profil oppdatert')};
function undo(){if(!undoStack.length)return;const log=data.log;data=undoStack.pop();data.log=log;logChange('undo','Angret siste endring');syncUndo();profile();forgetAnimal();clearPair('Endringen er angret.');last=null;renderPage()}
$('undo').onclick=undo;
$('settings').onclick=()=>{let dmg=num($('dmg').value)*1e6,hp=num($('hp').value)*1e6;if(!(dmg>0&&hp>0&&Number.isFinite(dmg+hp)))return alert('Kontroller totalene.');record();data.opt={...data.opt,kind:$('kind').value,extra:+$('extra').value,dmg,hp};profile();if(pair)showPair(pair.i,pair.b)};
$('clear').onclick=()=>{data.history=[];historyList();save();syncOptions()};
$('reset').onclick=()=>{if(confirm('Tilbakestille alle profiler og valg til startbildene?')){record();data=fresh();profile();mode='Direkte';clearPair('Vis et kort i spillet.');last=null;renderPage()}};
function receive({old,neo,raw},crops){
 $('ocr').hidden=false;$('crops').replaceChildren(...crops);txt('raw',raw.join('\n──────────\n'));
 if(!old){txt('loading','Uklart kort. Forstørr spillet og prøv igjen. Se avlesningen nedenfor.');status('Ingen sikre tall','gold');$('manual').hidden=false;$('ocr').open=true;return}
 $('ocr').open=false;
 let i=findSlot(old,data.gear);
 if(i<0){
  const seen=[...new Set(data.history.filter(t=>match(t.item,old)).map(t=>t.slot))];
  if(seen.length===1){i=seen[0];record();apply(i,old,i===5?data.history.find(t=>match(t.item,old)).kind:data.opt.kind);profile();mode='Gjenkjent bytte'}
 }
 if(i<0){
  txt('loading','Kortet i bruk er ukjent. Velg riktig plass for å oppdatere profilen.');status('Kontroller utstyret','gold');$('fix').hidden=false;
  txt('why',unit(old.d||old.h)+' '+(old.d?'Damage':'Health')+' · '+lines(old).join(' / '));
  $('resolve').innerHTML=slots.slice(0,8).map((s,j)=>!!old.d===!!seed[j].d?'<option value="'+j+'">'+s+'</option>':'').join('');
  $('useSlot').onclick=()=>{const j=+$('resolve').value;record();apply(j,old);profile();showPair(j,neo,true);status('Oppdatert')};return
 }
 status('Kort lest · '+new Date().toLocaleTimeString('nb-NO'));showPair(i,neo,true)
}
// Live: a forge comparison (Sell + Equip) or a pet/mount detail card, whichever is on screen.
async function scan(frame,live){
 if(busy||editing)return;if(page===2)return scanOther(frame,live);if(page!==0)return;
 let box=locate(frame);
 if(!box){if(pair&&live){txt('tag','Forrige kort');$('result').hidden=true}if(liveKind==='gear')last=null;return scanOther(frame,live)}
 if(liveKind!=='gear')last=null;
 showLive('gear');forgeBox={box,w:frame.width,h:frame.height};
 let crops=[crop(frame,box,false,1),crop(frame,box,true,1)],hash=fingerprint(crops);
 if(live&&sameFrame(hash,last))return;
 last=hash;const id=epoch;busy=true;mode=live?'Direkte':'Fra fil';
 clearPair('Leser begge kortene …');status('Kontrollerer avlesningen','gold');
 try{
  let limit;const res=await Promise.race([readPair(frame,box),new Promise((_,reject)=>{limit=setTimeout(()=>reject(new Error('Timeout')),25000)})]).finally(()=>clearTimeout(limit));if(id!==epoch)return;
  if(live){const check=frameNow(),box2=check&&locate(check);
   if(!box2||!sameFrame(fingerprint([crop(check,box2,false,1),crop(check,box2,true,1)]),hash)){
    last=null;clearPair('Venter på et stabilt kort.');return}}
  lastCall=null;receive(res,crops);
  if(live&&lastCall&&lastCall.pair===pair){const lc=lastCall;forgeBox.hash=hash;setTimeout(()=>autoAct('gear',lc.call,lc.gain,lc.pair),30)}
 }catch(e){if(id===epoch){clearPair('Kunne ikke lese bildet. Åpne filen på nytt i Chrome.');status('Avlesning feilet','down');$('manual').hidden=false;console.error(e)}}finally{busy=false}
}
function frameNow(){
 let v=$('vid');if(!v.videoWidth||v.readyState<2)return null;
 let a=canvas(v.videoWidth,v.videoHeight);ctx(a).drawImage(v,0,0);return a
}
function stop(){
 if(page===0||page===2){forgetAnimal();snap=null;region=null;manual=false;startPoint=null;$('viewer').hidden=true;txt('readmsg','Velg spillvindu eller åpne et bilde av kortet.')}
 epoch++;clearInterval(timer);if(stream)stream.getTracks().forEach(t=>t.stop());stream=null;$('vid').srcObject=null;last=null;editing=false;
 $('start').hidden=false;$('refresh').hidden=$('stop').hidden=true;status('Deling stoppet','gold');if(pair){txt('tag','Forrige kort');$('result').hidden=true};if(window.speechSynthesis)speechSynthesis.cancel()
}
async function tick(){if(!stream||busy||editing||locked||page===1||page===3||$('entry').open)return;const frame=frameNow();if(frame)await scan(frame,true)}
const cfg=['te','tp','usable','uptime','enemy','fifth'];
function syncOptions(){
 $('mix').value=data.opt.weight;txt('ratio',data.opt.weight+' %');
 for(let k of cfg)$(k).value=data.opt[k]
}
function getNum(k,lo,hi,integer=true){let n=num($(k).value);return Math.min(hi,Math.max(lo,Number.isFinite(n)?(integer?Math.round(n):n):lo))}
function recompute(){
 profile();if(pair)showPair(pair.i,pair.b,false,pair.kind);if(petPick)ratePet(petPick.a);if(page===1){combo();invView()}if(page===2)eggs();if(page===3)tech()
}
$('adjust').onclick=()=>{record();for(let k of cfg)data.opt[k]=getNum(k,+$(k).min,+$(k).max);recompute()};
$('mix').oninput=()=>txt('ratio',$('mix').value+' %');$('mix').onchange=()=>{record();data.opt.weight=+$('mix').value;recompute()};
let liveKind='gear',forgeBox=null;
// Live shows either the forge comparison or the pet/mount card, never both.
function showLive(kind){
 liveKind=kind;
 if(page!==0)return;
 $('page0').hidden=kind!=='gear';$('capture').hidden=kind!=='animal';
}
function renderPage(){
 for(let i=0;i<4;i++){$('tab'+i).className=i===page?'active':'';$('page'+i).hidden=i!==page}
 $('team').hidden=page!==1;$('eggNav').hidden=page!==2;
 $('capture').hidden=!(page===2||(page===0&&liveKind==='animal'));
 if(page===0)$('page0').hidden=liveKind!=='gear';
 $('role').hidden=page===2;
 if(page===0)txt('ctitle','Pet eller mount');
 if(page===1){poolView();mountView();combo();invView()}
 if(page===2){$('role').value='pet';txt('ctitle','Vurder klekket pet');eggs()}
 if(page===3)tech();
}
for(let i=0;i<4;i++)$('tab'+i).onclick=()=>{
 if(i===page)return;
 page=i;epoch++;last=null;editing=false;locked=autoBusy;
 if(i===0&&pair){showPair(pair.i,pair.b,false,pair.kind);if(stream){txt('tag','Forrige kort');$('result').hidden=true}}
 else if(i===0)clearPair('Vis et kort i spillet: forge-sammenligning, pet eller mount.');
 region=null;snap=null;manual=false;startPoint=null;forgetAnimal();$('viewer').hidden=true;$('entry').open=false;
 txt('readmsg','Vis et åpent detaljkort i spillvinduet eller velg «Åpne bilde».');
 if(i===2)unhatched=false;
 renderPage();
 if(stream){status(['Venter på kort','Inventar · avlesning på pause','Vis et åpent pet-kort','Tech Tree · avlesning på pause'][page],'gold');tick()}
};
function eggTab(next){
 unhatched=next;
 $('waiting').hidden=!next;$('ready').hidden=next;
 $('tabDone').className=next?'':'active';$('tabStock').className=next?'active':'';
}
$('tabDone').onclick=()=>eggTab(false);$('tabStock').onclick=()=>eggTab(true);
function combo(){
 const {gear:g,opt:o,pool}=data;
 const found=optimize(g,o,pool,[]),before=build(g,o,anchor(g,o)),gain=change(found.value,before.score);
 const swaps=found.gear.slice(8).filter(a=>a&&!g.includes(a));
 $('combo').innerHTML='<div class="tile"><div class="cap">'+fmt(found.count)+' kombinasjoner testet</div><strong>'+(swaps.length?'Bytt lag · '+pct(gain):'Behold laget')+'</strong>'+found.gear.slice(8).map((a,i)=>row(i?'Pet '+i:'Mount',esc(a?.name||'–')+' '+lvTxt(a)+(swaps.includes(a)?' · ny':''))).join('')+'</div>'+(!pool.length?'<p>Foreløpig er bare de aktive kortene registrert. Prøv Genie på nivå 44 og dragen på nivå 46 først.</p>':row('PvE / PvP',pct(change(found.score.e.score,before.e.score))+' / '+pct(change(found.score.p.score,before.p.score))));
 $('commit').hidden=!swaps.length;
 $('commit').onclick=()=>{record();const spare=g.slice(8).concat(pool).filter(t=>t&&!found.gear.includes(t));data.pool=spare.map(t=>({...t}));data.gear=found.gear.map(t=>t&&{...t});data.opt.dmg=found.score.d;data.opt.hp=found.score.h;logChange('swap','Byttet til beste lag: '+found.gear.slice(8).map(t=>t?.name).join(', '));afterPet()};
}
$('best').onclick=combo;
function poolView(){
 if(!$('pool'))return;$('pool').replaceChildren();
 for(let [i,a] of data.gear.slice(8).concat(data.pool).entries()){if(!a)continue;
 const div=document.createElement('div'),span=document.createElement('span');div.className='minirow';span.innerHTML='<b>'+esc(a.name)+' · '+lvTxt(a)+'</b><small>'+(i<4?'I bruk':a.kind==='pet'?'Pet':'Mount')+' · '+unit(a.d)+' / '+unit(a.h)+'</small><small>'+esc(lines(a).join(' · '))+'</small>';div.append(span);
 if(i>=4){const btn=document.createElement('button');btn.textContent='Fjern';btn.onclick=()=>{record();const it=data.pool.splice(i-4,1)[0];logChange('remove','Fjernet '+it.name+' '+lvTxt(it));save();combo();poolView();invView()};div.append(btn)}
 $('pool').append(div)
 }
}
function afterPet(){forgetAnimal();if(page===2)eggs();txt('animalout','Lagret i inventaret.');profile();poolView();combo();invView()}
function getAnimal(){const a=values('animal');if(!a||!a.d||!a.h){if(a)alert('Fyll inn både Damage og Health.');return null}
 a.kind=a.role=page===2?'pet':$('role').value;
 const nm=$('nickname').value.trim(),cat=a.kind==='mount'?GD.MOUNTS:GD.PETS,hit=CP.closest(nm,Object.keys(cat));
 a.name=hit&&hit.score>.8?hit.value:nm||((a.kind==='pet'?'Pet ':'Mount ')+unit(a.d)+' / '+unit(a.h));
 if(hit&&hit.score>.8){a.species=hit.value;a.rarity=cat[hit.value].rarity}
 const lv=Math.round(num($('alevel').value));if(lv>=1&&lv<=150)a.level=lv;
 else if(a.species){const r=E.inferLevel(a.kind,a.species,a.d,a.h,masteryPct(a.kind));if(r&&r.candidates.length===1){a.level=r.level;a.levelInferred=true}}
 if(petPick&&match(a,petPick.a)&&(a.level||null)===(petPick.a.level||null)){a.conf=petPick.a.conf;if(petPick.a.id&&Inv.find(data,petPick.a.id))a.id=petPick.a.id}
 return a}
const pctOrDash=v=>v==null||!isFinite(v)?'–':pct(v);
const lvTxt=a=>a?.level?'Lv '+a.level+(a.levelInferred?'*':''):'Lv ?';
function ratePet(a){
 if(!a)return;
 a.kind=a.kind||a.role;
 const known=Inv.recognise(data,a);
 if(known&&!a.id)a.id=known.id;
 const target=Math.round(num($('cmpLevel').value));
 const r=E.analyzeCompanion(data.gear,a,data.opt,{owned:data.pool,targetLevel:target>=1&&target<=150?target:null});
 petPick={a,r,i:r.best?.slot};
 data.pending={ts:Date.now(),verdict:r.verdict,candidate:structuredClone(a),slot:r.best?.slot??null};// recommendation only
 const lowConf=a.conf!=null&&a.conf<.6,verdictShown=lowConf&&r.verdict!=='I BRUK'?'USIKKER':r.verdict;
 const best=r.best,inc=best?.incumbent,pot=best?.potential,now=best?.now,cls=verdictShown==='BYTT'?'swap':verdictShown==='SELG'?'sellhero':'';
 const head='<div class="petResult '+cls+'"><b>'+verdictShown+'</b><span>'+esc(a.name)+' · '+lvTxt(a)+
  (verdictShown==='BYTT'?'<br>Erstatt '+esc(inc?.name||'tom plass')+' · '+lvTxt(inc):verdictShown==='SELG'?'<br>Behold laget':verdictShown==='I BRUK'?'':'<br>Kontroller tallene')+'</span></div>';
 let body='';
 if(r.verdict!=='I BRUK'&&best){
  body+='<div class="metrics">'+[[pot?.dps,'DPS'],[pot?.health,'Health'],[pot?.total,'Samlet']].map(([v,n])=>'<div><small>'+n+(best.cmpLevel?' ved Lv '+best.cmpLevel:'')+'</small><strong class="'+sign(v??0)+'">'+pctOrDash(v)+'</strong></div>').join('')+'</div>';
  body+=row('Akkurat nå (faktiske level)',pctOrDash(now.total)+' samlet · '+pctOrDash(now.dps)+' DPS · '+pctOrDash(now.health)+' Health');
  if(r.merge)body+=note('<b>Slå sammen:</b> bruk '+esc(r.merge.fodder.name)+' '+lvTxt(r.merge.fodder)+' som XP i '+esc(r.merge.into.name)+' '+lvTxt(r.merge.into)+' → ca. Lv '+r.merge.level+'. Gir '+pct(r.merge.delta.total)+' samlet.'+(r.merges[1]?' Neste beste: '+esc(r.merges[1].into.name)+' '+lvTxt(r.merges[1].into)+' → Lv '+r.merges[1].level+' ('+pct(r.merges[1].delta.total)+').':'')+' XP-tabellen er et estimat.')+'<div class="actions"><button id="mergeDone">Jeg slo inn i '+esc(r.merge.into.name)+'</button>'+(r.merges[1]?'<button id="mergeDone2">Jeg slo inn i '+esc(r.merges[1].into.name)+'</button>':'')+'</div>';
  if(r.team&&r.team.gain>1e-6)body+=note('Beste lag med alt du eier: '+r.team.after.gear.slice(8).map(t=>esc(t?.name||'–')+' '+lvTxt(t)).join(' / ')+' ('+pct(r.team.gain)+' mot beste lag uten dette kortet).');
  body+='<details><summary>Hvorfor?</summary>'+r.options.map(o=>row('Erstatt '+esc(o.incumbent?.name||'tom')+' '+lvTxt(o.incumbent),'nå '+pctOrDash(o.now.total)+' · likt level '+pctOrDash(o.potential?.total))).join('')+
   note(r.reasons.join(' ')+' Profil: '+r.profile+'. Level merket * er beregnet fra tallene og Tech Tree.'+(a.conf!=null?' Avlesning: '+fmt(100*a.conf,0)+' % sikker.':''))+'</details>';
 }
 if(a.update)body=note('Dette er '+esc(a.name)+' fra inventaret ('+lvTxt(a.update.from)+'), nå '+lvTxt(a)+'. Substatsene er like.')+'<div class="actions"><button id="updItem">Oppdater inventaret til '+lvTxt(a)+'</button></div>'+body;
 if(lowConf)body=note('Avlesningen er usikker ('+fmt(100*a.conf,0)+' %). Kontroller tallene under «Rett tall» før du følger rådet.')+body;
 $('animalout').innerHTML=head+body;
 if($('mergeDone'))$('mergeDone').onclick=()=>confirmMerge(r.merge);
 if($('updItem'))$('updItem').onclick=()=>{const f=Inv.find(data,a.update.from.id);if(!f)return;record();const next=Inv.normalizeItem({...f.item,level:a.level,d:a.d,h:a.h,stats:a.stats,estimated:false},f.item.kind);
  if(f.where==='gear')apply(f.index,{...next,id:f.item.id},data.opt.kind,'nytt level lest fra spillet');else{data.pool[f.index]=next;logChange('edit','Oppdaterte '+next.name+' til '+lvTxt(next))}
  delete a.update;afterPet()};
 if($('mergeDone2'))$('mergeDone2').onclick=()=>confirmMerge(r.merges[1]);
 $('petactions').hidden=r.verdict==='I BRUK';$('acceptpet').hidden=verdictShown!=='BYTT';
 $('acceptpet').textContent='Jeg byttet ut '+(inc?.name||'')+' i spillet';
 $('addpet').hidden=!!known;
 if(page===2)eggTab(false);
 syncMini();
 if(r.verdict!=='I BRUK'&&$('voice').checked&&window.speechSynthesis){const v=speechSynthesis.getVoices().find(v=>v.localService&&/^(nb|no)/.test(v.lang));if(v){speechSynthesis.cancel();let msg=new SpeechSynthesisUtterance(verdictShown.toLowerCase());msg.voice=v;msg.lang='nb-NO';speechSynthesis.speak(msg)}}
}
function inPool(a){const k=Inv.recognise(data,a);return k?data.pool.indexOf(k):-1}
function confirmMerge(m){
 if(!m)return;record();
 const into=m.into.id&&Inv.find(data,m.into.id),fod=m.fodder.id&&Inv.find(data,m.fodder.id);
 const next={...m.item,estimated:true};delete next.hypothetical;
 const kind=m.into.kind||m.into.role;
 if(fod&&fod.where==='gear'){// new card takes the slot and eats the equipped one
  if(into&&into.where==='pool')data.pool.splice(into.index,1);
  data.gear[fod.index]=Inv.normalizeItem({...next,id:into?m.into.id:Inv.uid()},kind);
 }else{
  if(into)(into.where==='gear'?data.gear:data.pool)[into.index]=Inv.normalizeItem({...next,id:m.into.id},kind);
  else data.pool.push(Inv.normalizeItem({...next,id:Inv.uid()},kind));
  if(fod&&fod.where==='pool')data.pool.splice(data.pool.findIndex(z=>z.id===m.fodder.id),1);
 }
 const prev=undoStack.at(-1);
 if(fod?.where==='gear'||into?.where==='gear'){const b=build(data.gear,data.opt,anchor(prev.gear,prev.opt));data.opt.dmg=b.d;data.opt.hp=b.h}
 logChange('merge','Slo '+m.fodder.name+' '+lvTxt(m.fodder)+' inn i '+m.into.name+' → Lv '+m.level+' (verdier estimert, les kortet på nytt)');
 afterPet();
}
$('acceptpet').onclick=()=>{
 if(!petPick||petPick.r.verdict!=='BYTT')return;const a=getAnimal();if(!a)return;
 if(!match(a,petPick.a)||a.kind!==petPick.a.kind){ratePet(a);return}
 const i=petPick.r.best.slot;record();
 const j=data.pool.findIndex(z=>z.id&&z.id===a.id);if(j>=0)data.pool.splice(j,1);
 if(data.gear[i])data.pool.push({...data.gear[i]});
 apply(i,{...a,id:a.id||Inv.uid()});afterPet()};
$('addpet').onclick=()=>{const a=getAnimal();if(!a)return;
 const k=Inv.recognise(data,a);
 if(k&&!confirm('Et kort med samme navn, level og tall er allerede registrert. Er dette en ekstra kopi du faktisk eier?'))return;
 record();const it=Inv.normalizeItem({...a,id:Inv.uid()},a.kind);data.pool.push(it);Inv.markSeen(data,it,it.id);logChange('add','La til '+it.name+' '+lvTxt(it));save();ratePet(it);poolView();combo();invView()};
$('evaluate').onclick=()=>{const a=getAnimal();if(a){ratePet(a);txt('readmsg','Manuelt lagt inn · '+unit(a.d)+' / '+unit(a.h)+' · '+lines(a).join(' / '))}};
$('cmpLevel').onchange=()=>{if(petPick)ratePet(petPick.a)};
$('entry').ontoggle=()=>{if($('entry').open)epoch++;else last=null};
$('role').onchange=autoRegion;
$('animal').oninput=forgetAnimal;
editor('animal',{d:0,h:0,stats:{cc:0,cd:0}});
const mk=['ml','mp','keys','price'];
function mountView(){
 const m=data.mount;for(let k of mk)$(k).value=m[k];
 const available=Math.floor(m.keys/m.price),n=Math.min(available,(100-m.ml)*20-m.mp),left=(100-m.ml)*20-m.mp;
 let none=1;for(let i=0;i<n;i++)none*=1-mountOdds[m.ml-1+Math.floor((m.mp+i)/20)][5]/100;
 const next=(20-m.mp)*m.price;
 const bonus=totalEffect(2,19)/100;
 let p0=1,dist=[1];
 for(let k=0;k<n;k++){
  const next=[];
  dist.forEach((q,j)=>{
    const step=Math.min(99,m.ml-1+Math.floor((m.mp+k+j)/20)),miss=1-mountOdds[step][5]/100;
    next[j]=(next[j]||0)+q*miss*(1-bonus);next[j+1]=(next[j+1]||0)+q*miss*miss*bonus
  });dist=next;p0=dist.reduce((s,a)=>s+a,0);if(p0<1e-9)break
 }
 $('mountplan').innerHTML=note(m.ml===100?'Maksnivå. Vurder ascension før flere summons.':n?'Du har råd til '+n+' summons nå. Det gir nivå '+(m.ml+Math.floor((m.mp+n)/20))+' med '+((m.mp+n)%20)+'/20.':'Spar '+(m.price-m.keys)+' nøkler til neste summon.')+row('Mythic per forsøk',fmt(mountOdds[m.ml-1][5],3)+' %')+row('Ekstra mount',fmt(100*bonus)+' %')+row('Minst én Mythic på '+n+' kjøp',fmt((1-p0)*100,1)+' %')+(m.ml<100?row('Mangler til nivå '+(m.ml+1),fmt(Math.max(0,next-m.keys))+' nøkler')+row('Til nivå 100',fmt(left)+' summons'):'')+'<p>Nivå og nøkkelbehov er uten ekstra drops. Mythic-estimatet inkluderer ekstra drops på samme nivå. Sammenlign den ubrukte dragen før du bruker flere nøkler.</p>'
}
for(let k of mk)$(k).onchange=()=>{const m=data.mount;m[k]=getNum(k,+$(k).min,$(k).max?+$(k).max:1e8);if(m.ml===100)m.mp=0;save();mountView()};
const eggfields=['lv','progress','shells','slots','free','bonus','timer','asc'];
function counts(id,key,rank){
 const z=data.egg,items=z[key],out=$(id),done=key==='done';
 out.replaceChildren();
 txt(done?'tabDone':'tabStock',(done?'Klekket':'Uklekket')+' · '+fmt(items.reduce((a,b)=>a+b,0)));
 for(let j=5;j>=0;j--){
  const line=document.createElement('div'),info=document.createElement('span'),a=rank.find(t=>t.i===j);
  line.className='minirow eggRow';
  info.innerHTML='<b class="rare r'+j+'">'+rarities[j]+'</b>'+(done?'':'<small>'+fmt(a.time,1)+' t · '+unit(xp[j])+' XP</small>');
  const input=document.createElement('input');input.type='number';input.min=0;input.max=1000000;input.value=items[j];
  input.setAttribute('aria-label',(done?'Klekket ':'Uklekket ')+rarities[j]);
  input.onchange=()=>{record();items[j]=Math.max(0,Math.min(1e6,Math.floor(+input.value||0)));input.value=items[j];save();
   if(done)txt('tabDone','Klekket · '+fmt(items.reduce((a,b)=>a+b,0)));else eggs(true)
  };
  line.append(info,input);out.append(line)
 }
}
examples.forEach((a,i)=>$('sample'+i).onclick=()=>{
 if(busy)return;
 if(stream)stop();snap=null;manual=false;region=null;$('viewer').hidden=true;
 $('nickname').value=a.name;$('alevel').value=a.level||'';$('role').value=a.kind;showLive('animal');editor('animal',a);ratePet({...a});txt('readmsg',unit(a.d)+' Damage · '+unit(a.h)+' Health · '+lines(a).join(' / '));status('Fra bildet ditt')
});

function eggs(keepFields=false){
 const z=data.egg;
 z.progress=Math.min(z.progress,Math.max(0,cost[z.lv-1]-1));z.free=Math.min(z.free,z.slots);
 for(let k of eggfields)$(k).value=z[k];
 const p=projection(z);
 const times=rarities.map(n=>10*nodeTotal(1,n+' Egg Timer'));
 const rank=eggPlan(data.gear,data.opt,{...z,speeds:times}),queue=[];
 eggTab(unhatched);
 if(keepFields)txt('tabStock','Uklekket · '+fmt(z.stock.reduce((a,b)=>a+b,0)));else{counts('eggrows','stock',rank);counts('donerows','done',rank)}
 for(const a of rank)if(a.good)for(let k=0;k<z.stock[a.i]&&queue.length<z.free;k++)queue.push(a.i);
 const available=rank.filter(t=>z.stock[t.i]>0&&t.good).map(t=>rarities[t.i]);
 $('eggverdict').innerHTML=note(queue.length?'Start nå med '+queue.map(i=>rarities[i]).join(', ')+'.':!available.length?'Ingen registrerte egg ga forbedring i simuleringen.':('Når en plass blir ledig, prioriter '+available.join(' → ')+'.'))+row('Ledig nå',z.free+' av '+z.slots)+(z.slots<4?row('Neste plass',z.slots===2?'200 gems':'400 gems'):'');
 $('hatched').hidden=!queue.length;$('hatched').onclick=()=>{record();for(const j of queue)z.stock[j]--;z.free-=queue.length;save();eggs()};
 $('summon').innerHTML=note(z.lv===100?'Stopp før flere summons. Vurder Pet Ascension og spar til å bygge opp laget.':(cost[z.lv-1]-z.progress)+' egg til neste nivå. '+fmt(p.remain)+' egg til nivå 100, tilsvarende '+fmt(p.remain*100)+' skall uten gratis egg.')+(p.remain?row('Skall med forventet bonus',fmt(Math.ceil(p.remain/(1+z.bonus/100))*100)):'')+row('Mythic ved nivå '+z.lv,fmt(odds[z.lv-1][5],3)+' %')+(p.spent?row('Forventet sluttnivå',p.l+' · '+p.from+'/'+(cost[p.l-1]||'maks'))+row('Minst én Mythic',fmt((1-p.none)*100,1)+' %')+p.est.map((v,i)=>row(rarities[i],fmt(v,2)+' egg')).join(''):'<p>Legg inn antall Eggshells for en prognose. 100 er pris per egg. Oppdater beholdningen etter kjøp.</p>')+(p.extra?note('Du kan nå maks. Spar resten til etter ascension.'):'')+'<p>Prognosen justerer sjansen når du går opp i nivå og avrunder forventede gratis egg.</p>';
 const runs=data.gear.slice(9).map((a,j)=>{const next={...a,d:a.d*1.01,h:a.h*1.01};const r=compare(data.gear,j+9,next,data.opt);return {a,v:r.total}}).sort((a,b)=>b.v-a.v);
 $('leveling').innerHTML=note('Ved samme nivåøkning får du mest av '+esc(runs[0].a.name)+'. Sjekk kostnaden i XP før du velger.')+runs.map(t=>row(esc(t.a.name),pct(t.v))).join('')+'<p>Viser effekten av 1 % høyere grunnverdier på hvert pet. Et Ultimate-pet kan koste mindre å oppgradere enn et Mythic-pet. Sikre de aktive kortene før sammenslåing.</p>';
}
for(let k of eggfields)$(k).onchange=()=>{data.egg[k]=getNum(k,+$(k).min,$(k).max?+$(k).max:1e8);eggs();save()};
const branches=['Forge','Skills, Pets & Tech','Power'];
function nodeTotal(b,name){
 const tree=trees[b];return tree.nodes.reduce((n,[ix],j)=>n+(tree.names[ix]===name?data.tech.levels[b][j]:0),0)
}
const master={Weapon:[5],Helmet:[0],Glove:[2],Body:[1],Necklace:[3],Shoe:[6],Ring:[4],Belt:[7],'Pet Damage':[9,10,11],'Pet Health':[9,10,11],'Mount Damage':[8],'Mount Health':[8]};
function mastery(n){
 const {gear:g,opt:o}=data,base=anchor(g,o),cur=build(g,o,base);
 let k=n.split(' Mastery')[0],idx=master[k];if(!idx)return 0;
 const amount=.02/(1+.02*nodeTotal(n.startsWith('Pet ')?1:2,n)),key=/Health|Helmet|Body|Shoe|Belt/.test(n)?'h':'d';
 const next=g.map((a,i)=>idx.includes(i)?{...a,[key]:a[key]*(1+amount)}:a);
 return change(build(next,o,base).score,cur.score)
}
function research(){
 techSummary();const t=data.tech,open=[],g=t.goal;
 const gains=Object.keys(master).map(k=>[k+' Mastery',mastery(k+' Mastery')]).sort((a,b)=>b[1]-a[1]);
 $('researchgain').innerHTML=gains.map(([k,v])=>row(k,'+'+fmt(v*100,4)+' %')).join('');
 const power=Object.fromEntries(gains),early=t.forge<16;
 const weight={'Forge Timer':early?98:80,'Forge Upgrade Cost':early?92:72,'Equipment Sell Price':73,'Hammer Thief Hammer Bonus':50,'Hammer Thief Coin Bonus':45,'Auto Forge':54,'Free Forge Chance':83,'Max Offline Time':36,'Coin Offline Reward':30,'Hammer Offline Reward':32,'Tech Research Timer':104,'Tech Node Upgrade Cost':107,'Zombie Rush Tech Potion Bonus':94,'Extra Egg Chance':data.egg.lv<100?84:35,'Extra Mount Chance':80,'Mount Summon Cost':82,'Mythic Egg Timer':data.egg.lv>=71?81:25,'Ultimate Egg Timer':52};
 for(let b=0;b<3;b++){
  const {nodes,names}=trees[b],levels=t.levels[b],s=[];
  for(let i=nodes.length-1;i>=0;i--){
   let [x,req,tier]=nodes[i],name=names[x],max=name==='Auto Forge'?1:5,v=levels[i];
   if(v>=max)continue;
   let target=b===0?'forge':name.includes('Tech')?'econ':name in power?'combat':'pets';
   let val=(weight[name]??(name in power?20+70*power[name]/Math.max(.00001,gains[0][1]):name.includes('Level Up')?16:name.includes('Skill')?0:13));
   if(g===target||g==='pets'&&/^(Pet |Mount )/.test(name))val*=1.85;
   if(name.includes('Skill'))val=0;
   let goal=name;
   if(!v&&s[i]?.value>val){goal=s[i].goal;val=s[i].value}
   for(const pre of req)if(!levels[pre]&&(!s[pre]||s[pre].value<val*.83))s[pre]={goal,value:val*.83};
   if((v||req.every(j=>levels[j]>0))&&val>0)open.push({b,i,tier,v,name,goal,val:val/(1+.085*v),gain:power[name]})
  }
 }
 open.sort((a,b)=>rerank(b)-rerank(a));planned(open);
 txt('ttstate',t.known.every(Boolean)?'Ut fra nivåene du har registrert.':'Uregistrerte grener regnes fra start. Angi nivåene i '+branches.filter((_,i)=>!t.known[i]).join(', ')+'.');
 $('advice').replaceChildren();
 open.slice(0,7).forEach((r,i)=>{
  let why=r.goal!==r.name?'Åpner veien til '+r.goal:r.gain!==undefined?'Omtrent +'+fmt(100*r.gain,4)+' % i kampmodellen':({
   'Tech Research Timer':'Gjør senere forskning raskere.','Tech Node Upgrade Cost':'Bruk færre potions på senere noder.','Forge Timer':'Kortere ventetid på nye forge-nivåer.','Forge Upgrade Cost':'Færre mynter per oppgradering.','Free Forge Chance':'Flere utstyrsforsøk per hammer.','Extra Egg Chance':'Flere forsøk på nye pets.','Equipment Sell Price':'Mer gull ved salg.','Zombie Rush Tech Potion Bonus':'Flere potions fra Zombie Rush.','Mount Summon Cost':'Flere mounts for de samme nøklene.','Extra Mount Chance':'Flere mounts per summon.'}[r.name]||'Gir fremgang i '+branches[r.b]+'.');
  const q=priceTime(r.tier,r.v);why+=' · '+minutes(q.mins)+' · '+fmt(q.price)+' potions';const el=document.createElement('div');el.className='minirow';el.innerHTML='<span><small>'+branches[r.b]+' · Technology '+r.tier+' · delnivå '+r.v+'/'+(r.name==='Auto Forge'?1:5)+' → '+(r.v+1)+'/'+(r.name==='Auto Forge'?1:5)+'</small><b class="'+(i===0?'up':'')+'">'+(i+1)+'. '+r.name+'</b><small>'+why+'</small></span>';
  const btn=document.createElement('button');btn.textContent='Vis';btn.onclick=()=>jumpToNode(r.b,r.tier,r.i);el.append(btn);$('advice').append(el)
 });
 if(!open.length)txt('advice','Ingen flere forslag med disse nivåene.');
}
function jumpToNode(b,t,i){
 $('branch').value=String(b);$('tier').value=String(t);tech();
 const node=$('node'+i);
 if(!node)return;
 const card=node.parentElement;
 card.querySelector('details').open=true;
 card.classList.add('focused');
 card.scrollIntoView({behavior:'smooth',block:'center'});node.focus({preventScroll:true})
}
$('road').onclick=e=>{const btn=e.target.closest('button.stepLink');if(btn)jumpToNode(btn.dataset.b,btn.dataset.tier,btn.dataset.i)};
function tech(){
 const t=data.tech,b=+$('branch').value||0,tier=+$('tier').value||1;
 $('goal').value=t.goal;$('forge').value=t.forge;
 $('tree').replaceChildren();trees[b].nodes.forEach(([x,r,h],j)=>{
 if(h!==tier)return;
 const el=document.createElement('div'),nm=trees[b].names[x];el.className='minirow';
 el.append(detail(b,j));const req=document.createElement('small');req.textContent=(r.length?'Etter '+r.map(p=>trees[b].names[trees[b].nodes[p][0]]).join(' + ') :'Startnode');el.children[0].append(req);
 const sel=document.createElement('select');sel.id='node'+j;sel.setAttribute('aria-label',nm+' · delnivå');
 for(let v=0;v<=(nm==='Auto Forge'?1:5);v++){const opt=document.createElement('option');opt.value=v;opt.textContent=v+'/'+(nm==='Auto Forge'?1:5);sel.append(opt)}
 sel.value=t.levels[b][j];sel.onchange=()=>{record();t.levels[b][j]=+sel.value;t.known[b]=true;if(b===1&&x===14)data.egg.bonus=totalEffect(1,14);if(b===2&&x===18)data.mount.price=Math.round(50*(1+totalEffect(2,18)/100));save();tech()};el.append(sel);$('tree').append(el)
 });research()
}
$('balance').onchange=()=>{data.tech.balance=getNum('balance',0,1e9);save();research()};
$('goal').onchange=()=>{data.tech.goal=$('goal').value;research();save()};
$('forge').onchange=()=>{data.tech.forge=getNum('forge',1,50);research();save()};
$('tier').onchange=$('branch').onchange=tech;
for(let k of ['prev','maxtier'])$(k).onclick=()=>{
 const b=+$('branch').value,t=+$('tier').value;record();data.tech.known[b]=true;trees[b].nodes.forEach(([x,,tier],i)=>{if(k==='prev'?tier<t:tier===t)data.tech.levels[b][i]=trees[b].names[x]==='Auto Forge'?1:5});data.egg.bonus=totalEffect(1,14);data.mount.price=Math.round(50*(1+totalEffect(2,18)/100));save();tech()
};
let manual=false,startPoint=null;
function resetRegion(){$('entry').open=false;epoch++;manual=true;forgetAnimal();$('viewer').hidden=false;last=null;region=null;startPoint=null;$('viewer').className='';txt('readmsg','Marker bare verdiene med Damage, Health og begge bonusene.');if(snap)preview(snap)}
$('remark').onclick=resetRegion;
function preview(a){
 const t=$('target'),s=Math.min(1,1050/a.width);t.width=Math.round(a.width*s);t.height=Math.round(a.height*s);
 ctx(t).drawImage(a,0,0,t.width,t.height)
}
function point(e){const box=$('target').getBoundingClientRect();return [(e.clientX-box.left)/box.width,(e.clientY-box.top)/box.height].map(v=>Math.min(1,Math.max(0,v)))}
$('target').onpointerdown=e=>{if(!manual||!snap||region||busy)return;startPoint=point(e);$('target').setPointerCapture(e.pointerId)};
$('target').onpointermove=e=>{if(!startPoint)return;preview(snap);const [x,y]=point(e),[u,v]=startPoint,t=$('target'),g=ctx(t);g.strokeStyle='#ef9a37';g.lineWidth=3;g.strokeRect(t.width*u,t.height*v,t.width*(x-u),t.height*(y-v))};
$('target').onpointerup=e=>{if(!startPoint)return;const [x,y]=point(e),[u,v]=startPoint;startPoint=null;
 if(Math.abs(x-u)<.05||Math.abs(y-v)<.03)return;
 region=[Math.min(x,u),Math.min(y,v),Math.abs(x-u),Math.abs(y-v)];last=null;$('viewer').className='mini';scanOther(snap,!!stream)
};
function cropAnimal(a,r,width){
 const [x,y,w,h]=r,b=canvas(width,Math.max(40,Math.min(1800,width*a.height*h/(a.width*w)))),g=ctx(b);
 g.drawImage(a,x*a.width,y*a.height,w*a.width,h*a.height,0,0,b.width,b.height);
 const pixel=g.getImageData(0,0,b.width,b.height);
 for(let i=0;i<pixel.data.length;i+=4){
  const val=Math.max(0,Math.min(255,(pixel.data[i+1]-118)*3.2));pixel.data[i]=pixel.data[i+1]=pixel.data[i+2]=val
 }
 g.putImageData(pixel,0,0);return b
}
// The two blue buttons (Upgrade, Equip) have a fixed position relative to
// the four numeric rows, even when the top or edges of the panel are cropped.
function buttonRegion(a){
 const w=a.width,h=a.height,p=ctx(a).getImageData(0,0,w,h).data;
 function blue(x,y){const k=4*(y*w+x);return p[k]<55&&p[k+1]>122&&p[k+1]<203&&p[k+2]>218}
 for(let y=0;y<h;y+=2){
  let runs=[];
  for(let x=0;x<w;){
   if(!blue(x,y)){x++;continue}
   const l=x;while(x<w&&blue(x,y))x++;
   if(x-l>Math.max(48,w*.093))runs.push([l,x-l])
  }
  for(let i=1;i<runs.length;i++){
   const [l,n]=runs[i-1],[r,m]=runs[i],s=(r-l)/1.17;
   if(Math.abs(m-n)>n*.06||n<s*.96||n>s*1.02||y<s*.86)continue;
   if(!blue(Math.round(l+n*.08),y+Math.round(.34*s)))continue;
   return [(l+.43*s)/w,(y-.855*s)/h,1.83*s/w,.59*s/h]
  }
 }
 return null
}
// Find the white detail panel, excluding the bright inventory background.
// Isolate only the numeric part, so no item names or game account are needed.
function animalPanel(a){
 const w=a.width,h=a.height;
 const buttons=buttonRegion(a);if(buttons)return buttons;
 if(w/h>1.25&&w/h<3.5)return [.25,.108*w/h,.735,.227*w/h];
 const sc=Math.min(1,660/w),q=canvas(w*sc,h*sc),c=ctx(q),W=q.width,H=q.height;
 c.drawImage(a,0,0,W,H);const p=c.getImageData(0,0,W,H).data;
 function white(x,y){const j=(y*W+x)*4;return p[j]>228&&p[j+1]>228&&p[j+2]>228}
 let bands=[];
 for(let y=2;y<H-1;y++){
  let l=0,r=W-1;
  while(l<r&&!white(l,y))l++;while(r>l&&!white(r,y))r--;
  const len=r-l+1;
  if(len<W*.32||len>W*.994||Math.abs((l+r)/2-W/2)>W*.14)continue;
  let points=0;
  for(let x=l;x<=r;x+=2)points+=white(x,y);
  if(points<len*.245)continue;
  let prev=bands.at(-1);
  if(prev&&Math.abs(prev.l-l)<W*.026&&Math.abs(prev.r-r)<W*.026&&y-prev.end<len*.065)prev.end=y;
  else bands.push({l,r,top:y,end:y});
 }
 let best,quality=0;
 for(let {l,r,top,end} of bands){
  const len=r-l,high=end-top;
  if(high<len*.29||high>len*1.6)continue;
  const x0=Math.round(l+.246*len),x1=Math.round(l+.971*len),runs=[];
  for(let y=top+Math.floor(len*.045);y<Math.min(end,top+len*.64);y++){
   let ink=0;
   for(let x=x0;x<x1;x++)if(!white(x,y))ink++;
   if(ink<len*.028)continue;
   let last=runs.at(-1);
   if(last&&y-last.b<=Math.max(1,len*.005))last.b=y;else runs.push({a:y,b:y})
  }
  const rows=runs.filter(v=>v.b-v.a>len*.011&&v.b-v.a<len*.075);
  if(rows.length<3)continue;
  const first=rows[0].a-top<.109*len?1:0;
  if(rows.length-first<3)continue;
  let start=rows[first].a-Math.round(len*.011),stop=rows[Math.min(rows.length-1,first+3)].b+Math.round(len*.014);
  if(stop-start>len*.32)stop=rows[first+2].b+Math.round(len*.016);
  let score=len+Math.min(4,rows.length-first)*60;
  if(score>quality){best=[x0/W,start/H,(x1-x0)/W,(stop-start)/H];quality=score}
 }
 return best||null
}
function parseAnimal(raw){
 const lines=raw.replace(/[,\.]+/g,'.').split(/\n/).map(l=>l.trim()).filter(Boolean);
 const d=lines.find(l=>/^[0-9.]+\s*[kmbt]?\s*damage/i.test(l)),h=lines.find(l=>/^[0-9.]+\s*[kmbt]?\s*health/i.test(l)),sub=lines.filter(l=>/%/.test(l));
 if(!d||!h||sub.length<1||sub.length>2)return null;
 const body=lines.slice(lines.indexOf(d));
 if(body[1]!==h||body.length!==sub.length+2||body.slice(2).some(l=>!l.includes('%')))return null;
 const one=sub.length===1;
 const item=parseItem([d,...sub].join('\n'),one),life=parseItem([h,...sub].join('\n'),one);if(!item||!life)return null;
 item.h=life.h;
 const existing=[...data.gear,...seed,...examples,...data.pool].find(a=>match(a,item));item.name=existing?.name||'';return item
}
// Binarised crop for one-line OCR. mode 'sat': coloured text (titles). mode 'fill': white text with a dark
// outline (Lv. N): fill the letters, then drop shapes that touch the crop edge (icon frame).
function lineCrop(a,[x,y,w,h],mode,scale=3){
 x=Math.max(0,Math.round(x));y=Math.max(0,Math.round(y));w=Math.min(a.width-x,Math.round(w));h=Math.min(a.height-y,Math.round(h));
 if(w<4||h<4)return null;
 const W=Math.round(w*scale),H=Math.round(h*scale),c=canvas(W,H),g=ctx(c);
 g.imageSmoothingQuality='high';g.drawImage(a,x,y,w,h,0,0,W,H);
 const im=g.getImageData(0,0,W,H),p=im.data,n=W*H,ink=new Uint8Array(n);
 for(let i=0;i<n;i++){const r=p[4*i],gg=p[4*i+1],b=p[4*i+2],mx=Math.max(r,gg,b),mn=Math.min(r,gg,b);ink[i]=mode==='sat'?(mx-mn>90&&mx>90):(mn<100)}
 if(mode==='fill'){
  const out=new Uint8Array(n),q=[];
  const push=i=>{if(!ink[i]&&!out[i]){out[i]=1;q.push(i)}};
  for(let X=0;X<W;X++){push(X);push((H-1)*W+X)}for(let Y=0;Y<H;Y++){push(Y*W);push(Y*W+W-1)}
  while(q.length){const i=q.pop(),X=i%W,Y=(i-X)/W;if(X>0)push(i-1);if(X<W-1)push(i+1);if(Y>0)push(i-W);if(Y<H-1)push(i+W)}
  for(let i=0;i<n;i++)ink[i]=ink[i]||!out[i];
  const lab=new Int32Array(n);let id=0;
  for(let i=0;i<n;i++){if(!ink[i]||lab[i])continue;id++;let edge=false;const st=[i],mem=[];lab[i]=id;
   while(st.length){const k=st.pop(),X=k%W,Y=(k-X)/W;mem.push(k);if(X===0||Y===0||X===W-1||Y===H-1)edge=true;
    for(const m of [X>0?k-1:-1,X<W-1?k+1:-1,Y>0?k-W:-1,Y<H-1?k+W:-1])if(m>=0&&ink[m]&&!lab[m]){lab[m]=id;st.push(m)}}
   if(edge||mem.length<n*.002)for(const k of mem)ink[k]=0}
 }
 for(let i=0;i<n;i++){const v=ink[i]?0:255;p[4*i]=p[4*i+1]=p[4*i+2]=v;p[4*i+3]=255}
 g.putImageData(im,0,0);
 const pad=canvas(W+40,H+40),pg=ctx(pad);pg.fillStyle='white';pg.fillRect(0,0,W+40,H+40);pg.drawImage(c,20,20);return pad
}
// Name, rarity and level around the numeric block r=[x,y,w,h] (fractions). Layout measured on real cards.
async function readTitleLevel(a,r){
 const [x,y,w]=[r[0]*a.width,r[1]*a.height,r[2]*a.width],out={title:'',levels:[]};
 const t=lineCrop(a,[x-.03*w,y-.115*w,1.1*w,.115*w],'sat');
 if(t)out.title=await recognizeLine(t);
 for(const dy of [0,-.02,.02]){
  const c=lineCrop(a,[x-.34*w,y+(.13+dy)*w,.27*w,.13*w],'fill');if(!c)continue;
  const m=/(\d{1,3})/.exec(await recognizeLine(c,'Lv.0123456789'));
  if(m&&+m[1]>=1&&+m[1]<=150)out.levels.push(+m[1]);
  if(out.levels.length>=2&&out.levels.at(-1)===out.levels.at(-2))break;
 }
 return out
}
// Combine numbers, title and level into one card with a confidence.
function identify(item,tl,role){
 const info=CP.parseCard(tl.title||'');
 const z={...item,conf:.9,issues:[]};
 // Same numbers as a card already in the inventory: that card's identity wins unless the title says otherwise.
 const same=Inv.all(data).filter(a=>a.kind!=='gear'&&Inv.statSignature(a)===Inv.statSignature(item));
 const titled=!!info.name&&(info.kind==='pet'||info.kind==='mount');
 const known=same.find(a=>!titled||a.species===info.species||a.name===info.name);
 if(titled){z.name=info.name;z.species=info.species||null;z.rarity=info.rarity;z.kind=z.role=info.kind;z.conf=Math.min(z.conf,info.conf.name??.6)}
 else if(known){z.name=known.name;z.species=known.species;z.rarity=known.rarity;z.kind=z.role=known.kind;z.issues.push('Navnet ble ikke lest; gjenkjent fra inventaret')}
 else{z.kind=z.role=role;z.conf=Math.min(z.conf,.5);z.issues.push('Navnet ble ikke lest, så pet eller mount er ukjent')}
 if(known&&!titled&&known.level){z.level=known.level;z.id=known.id;return z}
 const inf=z.species?E.inferLevel(z.kind,z.species,z.d,z.h,masteryPct(z.kind)):null;
 const counts={};for(const l of tl.levels)counts[l]=(counts[l]||0)+1;
 const ocr=+Object.keys(counts).sort((p,q)=>counts[q]-counts[p])[0]||null;
 if(inf&&inf.candidates.length===1&&(!ocr||ocr===inf.level)){z.level=inf.level;z.levelInferred=!ocr}
 else if(inf&&ocr&&inf.candidates.includes(ocr))z.level=ocr;
 else if(!inf&&ocr){z.level=ocr;z.conf=Math.min(z.conf,.7)}
 else if(inf&&inf.candidates.length===1){z.level=inf.level;z.levelInferred=true;z.conf=Math.min(z.conf,.65);z.issues.push('Lv-avlesning ('+ocr+') stemmer ikke med tallene')}
 else if(inf){z.level=inf.candidates[0];z.conf=Math.min(z.conf,.55);z.issues.push('Level usikker: '+inf.candidates.join('/'))}
 else{z.level=null;z.conf=Math.min(z.conf,.5);z.issues.push('Level ukjent')}
 if(z.species&&!inf)z.issues.push('Tallene passer ikke med '+z.species+' og Tech Tree-bonusene');
 return z
}
async function readAnimal(a,r){
 const seen=[];
 for(const w of [640,850,475,1050]){
 const c=cropAnimal(a,r,w),raw=await recognize(c),result=parseAnimal(raw);
 if(result&&seen.some(z=>match(z,result)))return result;
 if(result)seen.push(result)
 }return null
}
function forgetAnimal(){
 petPick=null;txt('animalout','');$('acceptpet').hidden=true;$('petactions').hidden=true
}
function autoRegion(){$('entry').open=false;epoch++;
 region=null;last=null;manual=false;startPoint=null;forgetAnimal();$('viewer').hidden=true;
 txt('readmsg','Åpne detaljkortet til et pet i spillet.');if(stream)tick();else if(snap)scanOther(snap,false)
}
$('automatic').onclick=autoRegion;
// Pet and mount cards. Used by Live (auto-detected) and Egg.
async function scanOther(a,live){
 if((page!==0&&page!==2)||busy||startPoint)return;
 snap=a;
 if(manual&&!region){preview(a);return}
 const r=region||animalPanel(a);
 if(!r){
  if(!live)preview(a);
  if(last||petPick)forgetAnimal();
  last=null;txt('readmsg','Venter på et åpent detaljkort. Velg «Marker felt» hvis kortet ikke blir oppdaget.');
  if(page===2||!pair)status(page===0?'Venter på kort i spillet':'Venter på detaljkort','gold');return
 }
 const part=cropAnimal(a,r,500),finger=fingerprint([part]);if(live&&sameFrame(finger,last))return;
 last=finger;preview(part);$('viewer').className='mini';$('viewer').hidden=!manual;busy=true;
 const id=epoch,pg=page,role=page===2?'pet':$('role').value;
 forgetAnimal();showLive('animal');txt('readmsg','Leser verdiene …');
 try{
  const nums=await readAnimal(a,r);if(epoch!==id||page!==pg)return;
  if(live){const f=frameNow();if(!f||!sameFrame(finger,fingerprint([cropAnimal(f,r,500)]))){last=null;txt('readmsg','Venter på stabilt kort …');return}}
  if(!nums){txt('readmsg','Tallene er uklare. Velg «Marker felt» og marker fra Damage til siste bonus.');$('viewer').hidden=false;status('Ingen sikre tall','gold');return}
  const tl=await readTitleLevel(a,r);if(epoch!==id||page!==pg)return;
  const z=identify(nums,tl,role);
  if(pg===2&&z.kind!=='pet')z.issues.push('Egg-fanen venter et pet');
  if(!z.name)z.name=(z.kind==='mount'?'Mount ':'Pet ')+unit(z.d)+' / '+unit(z.h);
  $('role').value=z.kind;$('nickname').value=z.name;$('alevel').value=z.level||'';editor('animal',z);
  debugLog({when:new Date().toISOString(),kind:'card',title:tl.title.trim(),levels:tl.levels,result:{name:z.name,kind:z.kind,level:z.level,d:z.d,h:z.h,stats:z.stats},conf:z.conf,issues:z.issues});
  // Same card seen before (continuous capture or reopened card): reuse it, never register twice.
  const known=Inv.recognise(data,z),ident=known?null:Inv.findIdentity(data,z);
  if(known)z.id=known.id;
  else if(ident.length===1){z.id=ident[0].id;if(ident[0].level!==z.level||!match(ident[0],z))z.update={from:ident[0]}}// same card, new level
  ratePet(z);
  if($('autopool').checked&&!known&&!(ident&&ident.length)&&!Inv.wasSeen(data,z)&&z.conf>=.6){
   record();const it=Inv.normalizeItem({...z,id:Inv.uid()},z.kind);data.pool.push(it);Inv.markSeen(data,it,it.id);logChange('add','Registrerte '+it.name+' '+lvTxt(it)+' fra skjermen');save();poolView();combo();z.id=it.id;
  }else Inv.markSeen(data,z,known?.id);
  txt('readmsg',esc(z.name)+' · '+lvTxt(z)+' · '+unit(z.d)+' Damage · '+unit(z.h)+' Health · '+lines(z).join('  /  ')+(z.issues.length?' · '+z.issues.join(', '):''));
  status('Kort lest · '+new Date().toLocaleTimeString('nb-NO'))
 }catch(err){txt('readmsg','Avlesning feilet. Marker på nytt.');console.error(err)}finally{busy=false}
}
$('start').onclick=async()=>{
 try{
  stream=await navigator.mediaDevices.getDisplayMedia({video:{displaySurface:'window',frameRate:{ideal:4,max:8}},audio:false});
  $('entry').open=false;const track=stream.getVideoTracks()[0];
  if(track.getSettings().displaySurface&&track.getSettings().displaySurface!=='window'){stop();status('Velg et vindu i stedet for hele skjermen.','gold');return}
  track.onended=stop;epoch++;$('vid').srcObject=stream;await $('vid').play();$('start').hidden=true;$('refresh').hidden=$('stop').hidden=false;
  clearPair('Vis det neste kortet i spillet.');status('Venter på kort','gold');timer=setInterval(tick,1050);tick()
 }catch{stop();status('Deling er ikke startet. Bruk Chrome og tillat skjermopptak.','gold')}
};
$('stop').onclick=stop;$('refresh').onclick=()=>{editing=false;last=null;tick()};
$('file').onchange=async e=>{
 if(page===1||page===3)$('tab0').click();const f=e.target.files[0];e.target.value='';if(!f||busy)return;stop();if(page===2)eggTab(false);$('entry').open=false;try{const img=await createImageBitmap(f),a=canvas(img.width,img.height);ctx(a).drawImage(img,0,0);img.close();await scan(a,false)}catch{status('Ugyldig bilde','down')}
};
// ---- Automatic clicking through the local helper (tools/forge_clicker.py). Off by default. ----
// Only the forge decision (Sell / Equip) is automated. Pets, merges and eggs stay manual.
const auto={on:false,dry:true,delay:1500,max:150,count:0,token:'',port:8765};
try{const k=JSON.parse(localStorage.getItem('forge.auto')||'{}');auto.token=k.token||'';auto.delay=k.delay||1500;auto.max=k.max||150}catch{}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function helper(path,body){
 const url='http://127.0.0.1:'+auto.port+path+(body?'':'?token='+encodeURIComponent(auto.token));
 const r=await fetch(url,body?{method:'POST',headers:{'Content-Type':'text/plain'},body:JSON.stringify({...body,token:auto.token})}:{});
 return r.json()
}
// Sell and Equip centres from the comparison layout that locate() found. Calibrated on screenshots;
// the debug log shows the computed points so they can be checked in dry run.
function forgeButtons(fb){
 // locate(): b.row is the lowest red row of Sell, b.y+566s its top row (walked up the red column).
 const {box:b,w,h}=fb,s=b.s,left=b.x+55*s,len=b.len,cy=(b.y+566*s+b.row)/2;
 return {sell:{fx:(left+len/2)/w,fy:cy/h},equip:{fx:(left+len+0.67*len)/w,fy:cy/h}};
}
let autoBusy=false;
async function autoAct(kind,call,gain,forPair){
 if(!auto.on||autoBusy||kind!=='gear'||!stream||!forgeBox||!forgeBox.hash||busy||editing||page!==0||pair!==forPair)return;
 if(pair.i===5){txt('autostate','Våpen: kontroller melee/ranged og trykk selv.');return}
 if(Math.abs(gain)<0.005){txt('autostate','Under 0,5 % forskjell. Velg selv.');return}
 if(auto.count>=auto.max){setAuto(false,'Maks antall handlinger nådd ('+auto.max+').');return}
 const fb=forgeBox,btn=forgeButtons(fb)[call==='BYTT'?'equip':'sell'],label=call==='BYTT'?'Equip':'Sell';
 autoBusy=true;locked=true;
 try{
  txt('autostate',(auto.dry?'Tørrkjøring: ':'')+label+' om '+(auto.delay/1000).toFixed(1)+' s …');
  await sleep(auto.delay);
  if(!auto.on||pair!==forPair||page!==0||editing)return;
  // The exact same two cards must still be on screen: compare the crops the decision was based on.
  const f=frameNow(),b2=f&&locate(f);
  if(!b2||!sameFrame(fingerprint([crop(f,b2,false,1),crop(f,b2,true,1)]),fb.hash)){txt('autostate','Kortet endret seg. Klikket ble ikke sendt.');return}
  const res=await helper('/click',{fx:btn.fx,fy:btn.fy,label,dry:auto.dry});
  debugLog({when:new Date().toISOString(),kind:'auto',call,gain,point:btn,res});
  if(!res.ok){setAuto(false,res.error||'Hjelperen avviste klikket.');return}
  let gone=false;
  for(let i=0;i<24;i++){await sleep(250);const g=frameNow();if(!g||!locate(g)){gone=true;break}}
  if(res.dry){txt('autostate','Tørrkjøring – ville klikket '+label+' · se Debug for punktet');return}
  if(!gone){setAuto(false,label+' ble sendt, men kortet er fortsatt åpent. Automatikken er stoppet. Sjekk knappeposisjonen i tørrkjøring.');return}
  auto.count++;logChange('auto',label+' klikket automatisk ('+pct(gain)+')');
  if(call==='BYTT'){record();apply(forPair.i,forPair.b,forPair.kind,'automatisk klikk');profile()}
  txt('autostate','Klikket '+label+' · '+auto.count+'/'+auto.max);
 }catch(err){setAuto(false,'Fikk ikke kontakt med hjelperen. Kjører den i Terminal?');console.error(err)}
 finally{autoBusy=false;locked=false;last=null}
}
function setAuto(on,msg){
 auto.on=on;$('autoon').checked=on;txt('autostate',msg||(on?(auto.dry?'På · tørrkjøring':'På · klikker Equip/Sell'):'Av'));
 $('autostate').className=on&&!auto.dry?'up':'gold';
}
$('autoon').onchange=async()=>{
 if(!$('autoon').checked){setAuto(false);return}
 auto.token=$('autotoken').value.trim();auto.dry=!$('autolive').checked;auto.delay=Math.round(1000*Math.min(10,Math.max(.6,num($('autodelay').value)||1.5)));auto.max=Math.round(Math.min(1000,Math.max(1,num($('automax').value)||150)));auto.count=0;
 try{localStorage.setItem('forge.auto',JSON.stringify({token:auto.token,delay:auto.delay,max:auto.max}))}catch{}
 if(!auto.dry&&!confirm('Slå på ekte klikk? Appen trykker Equip eller Sell i spillet etter hvert råd. Automatisering kan bryte spillets vilkår. Du kan slå det av her eller stoppe hjelperen med Ctrl+C.')){setAuto(false);return}
 try{const st=await helper('/status');if(!st.ok)throw new Error(st.error);
  if(!st.window){setAuto(false,'Hjelperen finner ikke Forge Master-vinduet.');return}
  if(!stream){setAuto(false,'Velg spillvindu først.');return}
  if(!auto.dry&&!st.live){auto.dry=true;$('autolive').checked=false}
  setAuto(true,(auto.dry?'På · tørrkjøring':'På · klikker Equip/Sell')+' · vindu '+Math.round(st.window.w)+'×'+Math.round(st.window.h)+(st.live?'':' · hjelperen er i tørrkjøring'))}
 catch(err){setAuto(false,'Fikk ikke kontakt med hjelperen. Start den med: python3 tools/forge_clicker.py')}
};
// ---- Inventar: the authoritative list. Every change here is logged and can be undone. ----
let invEditId=null;const debugEntries=[];
function debugLog(e){debugEntries.unshift(e);if(debugEntries.length>30)debugEntries.length=30;if($('debuglog'))$('debuglog').textContent=debugEntries.map(x=>JSON.stringify(x)).join('\n')}
function invRow(a,where,i){
 const dup=Inv.duplicates(data).some(g=>g.includes(a)),prob=Inv.problems(a,caps);
 const tag=where==='gear'?slots[i]:a.kind==='pet'?'Pet':'Mount';
 return '<div class="minirow invrow" data-id="'+esc(a.id)+'"><span><b>'+esc(a.name||'(uten navn)')+(a.kind!=='gear'?' · '+lvTxt(a):'')+'</b><small>'+tag+(a.rarity?' · '+a.rarity:'')+' · '+(a.d?unit(a.d)+' Damage':'')+(a.d&&a.h?' / ':'')+(a.h?unit(a.h)+' Health':'')+'</small><small>'+esc(lines(a).join(' · '))+'</small>'+
  (dup?'<small class="gold">Mulig duplikat: samme kort finnes flere ganger.</small>':'')+(prob.length?'<small class="down">'+esc(prob.join(' · '))+'</small>':'')+(a.estimated?'<small class="gold">Estimerte verdier etter sammenslåing. Les kortet på nytt.</small>':'')+
  '<small class="muted">ID '+esc(String(a.id).slice(-8))+'</small></span><span class="row"><button data-act="edit">Rediger</button>'+(where==='pool'?'<button data-act="del">Fjern</button>':'')+'</span></div>'
}
function invView(){
 if(!$('invlist'))return;
 const eq=data.gear.map((a,i)=>a?invRow(a,'gear',i):'').join(''),pool=data.pool.map((a,i)=>invRow(a,'pool',i)).join('');
 const dups=Inv.duplicates(data).length;
 $('invlist').innerHTML='<h3>Utstyrt</h3>'+eq+'<h3 style="margin-top:14px">Samling ('+data.pool.length+')</h3>'+(pool||'<p>Ingen ubrukte pets eller mounts registrert.</p>')+(dups?note(dups+' grupper med like kort. Flere eksemplarer er lov, men sjekk at du faktisk eier dem.'):'');
 $('invlist').querySelectorAll('.invrow button').forEach(btn=>btn.onclick=()=>{const id=btn.closest('.invrow').dataset.id;btn.dataset.act==='del'?invDelete(id):invEdit(id)});
 $('invlog').innerHTML=(data.log||[]).slice(0,40).map(l=>row(new Date(l.ts).toLocaleString('nb-NO',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}),esc(l.text))).join('')||'<p>Ingen bekreftede endringer ennå.</p>';
 syncUndo();
}
function invDelete(id){const f=Inv.find(data,id);if(!f||f.where!=='pool')return;if(!confirm('Fjerne '+(f.item.name||'kortet')+' fra samlingen? Gjør dette når du har brukt det som XP eller solgt det.'))return;
 record();data.pool.splice(f.index,1);logChange('remove','Fjernet '+f.item.name+' '+lvTxt(f.item));save();invView();poolView();combo()}
function invEdit(id){
 const f=Inv.find(data,id);if(!f)return;invEditId=id;const a=f.item;
 $('invedit').hidden=false;$('invedit').scrollIntoView({block:'nearest'});
 $('ie_name').value=a.name||'';$('ie_level').value=a.level||'';$('ie_rarity').value=a.rarity||'';
 $('ie_level').disabled=$('ie_rarity').disabled=a.kind==='gear';editor('ie_fields',a);
 txt('ie_title',(f.where==='gear'?slots[f.index]:'Samling')+' · '+(a.name||''));
}
$('ie_cancel').onclick=()=>{$('invedit').hidden=true;invEditId=null};
$('ie_save').onclick=()=>{
 const f=Inv.find(data,invEditId);if(!f)return;const v=values('ie_fields');if(!v)return;
 const lv=Math.round(num($('ie_level').value)),next={...f.item,d:v.d,h:v.h,stats:v.stats,name:$('ie_name').value.trim()||f.item.name,rarity:$('ie_rarity').value||f.item.rarity,level:lv>=1&&lv<=150?lv:f.item.level,estimated:false};
 if(f.item.kind!=='gear'){const cat=f.item.kind==='mount'?GD.MOUNTS:GD.PETS,hit=CP.closest(next.name,Object.keys(cat));if(hit&&hit.score>.8){next.name=next.species=hit.value;next.rarity=cat[hit.value].rarity}}
 record();
 if(f.where==='gear'&&!match(f.item,next))apply(f.index,next,data.opt.kind,'rettet manuelt');
 else{(f.where==='gear'?data.gear:data.pool)[f.index]=Inv.normalizeItem(next,f.item.kind);logChange('edit','Rettet '+next.name)}
 $('invedit').hidden=true;invEditId=null;forgetAnimal();profile();invView();poolView();combo();last=null};
$('exportinv').onclick=()=>{
 const blob=new Blob([Inv.exportJSON(data)],{type:'application/json'}),u=URL.createObjectURL(blob),l=document.createElement('a');
 l.href=u;l.download='forgeanalyse-inventar-'+new Date().toISOString().slice(0,10)+'.json';document.body.append(l);l.click();l.remove();setTimeout(()=>URL.revokeObjectURL(u),2000)};
$('importinv').onchange=async e=>{
 const f=e.target.files[0];e.target.value='';if(!f)return;
 try{const x=Inv.importJSON(await f.text());if(!confirm('Erstatte inventaret med filen ('+x.pool.length+' kort i samlingen)? Du kan angre etterpå.'))return;
  record();data.gear=x.gear;data.pool=x.pool;Object.assign(data.opt,x.opt);logChange('import','Importerte inventar fra '+f.name);migrate();profile();invView();poolView();combo()}
 catch(err){alert(err.message)}};
$('undo2').onclick=undo;
$('addowned').onclick=()=>{
 const kind=$('newkind').value,a=Inv.normalizeItem({kind,name:kind==='mount'?'Ny mount':'Nytt pet',d:1,h:8,stats:{},level:1},kind);
 record();data.pool.push(a);logChange('add','La til '+a.name+' manuelt');invView();invEdit(a.id)};
// Optimisation profile
function syncProfile(){$('profile').value=data.opt.profile||'balanced';$('customAttack').value=data.opt.customAttack??60;$('customWrap').hidden=data.opt.profile!=='custom';txt('customOut',(data.opt.customAttack??60)+' % skade')}
$('profile').onchange=()=>{record();data.opt.profile=$('profile').value;logChange('settings','Profil: '+E.PROFILES[data.opt.profile].label);syncProfile();recompute()};
$('customAttack').oninput=()=>txt('customOut',$('customAttack').value+' % skade');
$('customAttack').onchange=()=>{data.opt.customAttack=+$('customAttack').value;recompute()};
window.addEventListener('pagehide',stop);
if(window.speechSynthesis)speechSynthesis.getVoices();
syncProfile();profile();renderPage();clearPair('Velg spillvinduet og vis et kort: forge-sammenligning, pet eller mount.');
// Read-only Chrome mini view. It mirrors the current advice and never activates the game.
function miniState(){
 let title='Venter',hint=$('state').textContent,detail='';
 const fmtD=d=>d?'DPS '+pctOrDash(d.dps)+' · Health '+pctOrDash(d.health)+' · Samlet '+pctOrDash(d.total):'';
 if(page===3){title='Tech Tree';hint=$('road').querySelector('.stepLink b')?.textContent||'Åpne forskningsplanen'}
 else if(page===0&&liveKind==='gear'&&pair&&!$('result').hidden&&!editing){
  title=$('result').querySelector('.hero')?.textContent||title;
  hint=pair.i===5?'Sjekk våpentype · '+pair.kind.toUpperCase():$('heading').textContent;detail=fmtD(lastGear);
 }else if(page===0||page===2){
  if(petPick){const r=petPick.r,v=$('animalout').querySelector('.petResult b')?.textContent||title;title=v;
   hint=v==='BYTT'?petPick.a.name+' '+lvTxt(petPick.a)+' → erstatt '+(r.best?.incumbent?.name||'')+' '+lvTxt(r.best?.incumbent):petPick.a.name+' '+lvTxt(petPick.a)+(r.merge?' · slå inn i '+r.merge.into.name:'');
   detail=fmtD(r.best?.potential||r.best?.now)}
  else hint=$('readmsg').textContent
 }
 if(stream&&$('vid').srcObject?.getVideoTracks()[0]?.muted)return ['Pause','Vinduet sender ingen bilder',''];
 return [title,hint,detail]
}
function syncMini(){
 if(!miniView||miniView.closed)return;
 const d=miniView.document,[title,hint,detail]=miniState(),tag=d.getElementById('advice');
 if(!tag)return;
 tag.textContent=title;tag.style.color=title==='BYTT'?'#74dfff':title==='SELG'?'#ff9a99':title==='USIKKER'?'#ffcb83':'#88e0bf';
 d.getElementById('sub').textContent=hint;d.getElementById('detail').textContent=detail;
}
$('miniView').onclick=async()=>{
 if(miniView&&!miniView.closed){miniView.close();return}
 if(!window.documentPictureInPicture){txt('miniHelp','Bruk Chrome på Mac, eller velg «Les opp rådene».');$('miniHelp').hidden=false;return}
 try{
  const w=await window.documentPictureInPicture.requestWindow({width:340,height:170});
  const d=w.document;d.title='ForgeAnalyse';
  const css=d.createElement('style');
  css.textContent='body{margin:0;padding:8px 14px;box-sizing:border-box;min-height:100vh;background:#101519;color:#ecf2f4;display:grid;align-content:center;text-align:center;font:600 15px/1.25 system-ui}b{font-size:clamp(24px,14vw,60px);letter-spacing:-.04em}span{overflow-wrap:anywhere}small{display:block;margin-top:4px;font-size:12px;color:#adbcc6}';
  d.head.append(css);const title=d.createElement('b'),hint=d.createElement('span'),det=d.createElement('small');title.id='advice';hint.id='sub';det.id='detail';d.body.append(title,hint,det);
  miniView=w;syncMini();txt('miniView','Lukk minivindu');
  const observer=new MutationObserver(syncMini);
  for(const k of ['state','readmsg','animalout','result','road','heading','nav','loading'])observer.observe($(k),{childList:true,subtree:true,attributes:true,characterData:true});
  const interval=w.setInterval(syncMini,1250);
  w.addEventListener('pagehide',()=>{observer.disconnect();w.clearInterval(interval);if(miniView===w){miniView=null;txt('miniView','Minivindu')}} ,{once:true});
  $('miniHelp').hidden=true
 }catch{txt('miniHelp','Chrome kunne ikke åpne minivindu. Prøv «Les opp rådene» mens spillet har fokus.');$('miniHelp').hidden=false}
};
