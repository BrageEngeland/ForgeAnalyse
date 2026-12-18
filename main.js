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
// Text column of a card: base value(s) and two substats. Tall enough for four lines (Riot Shield has Damage and Health).
const CROP_H=168;
function crop(a,box,isNew,scale=1.5){
 let {x,y,s}=box,b=canvas(452*scale,CROP_H*scale),g=ctx(b);
 g.fillStyle='white';g.fillRect(0,0,b.width,b.height);
 g.drawImage(a,x+194*s,y+(isNew?365:136)*s,452*s,CROP_H*s,0,0,b.width,b.height);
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
 // keep only the base line and the % lines (OCR can add a stray line from an icon, a border or a badge)
 const baseRe=/^([0-9]+(?:\.[0-9]+)?)\s*([kmbt]?)\s*(health|damage)\b/i;
 lines=lines.filter(l=>/%/.test(l)||baseRe.test(l));
 // one or two base lines first (some items, like Riot Shield, give both Damage and Health), then the % lines
 const nb=lines.findIndex(l=>!baseRe.test(l)||/%/.test(l)),bases=lines.slice(0,nb<0?lines.length:nb),subs=lines.slice(bases.length);
 if(bases.length<1||bases.length>2||subs.length!==(one?1:2))return null;
 let item={name:'Nytt utstyr',d:0,h:0,stats:{}};
 for(const b of bases){const m=b.match(baseRe),k=m[3].toLowerCase()==='health'?'h':'d';if(item[k])return null;item[k]=+m[1]*({'':1,k:1e3,m:1e6,b:1e9,t:1e12}[m[2].toLowerCase()])}
 if(!(item.d+item.h>0))return null;
 for(let l of subs){
  let z=l.match(/^[^0-9]{0,2}?\s*([0-9]+(?:\.[0-9]+)?)\s*%\s*(.+?)$/);if(!z)return null;// sign may be read as + - – ~ or junk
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
// ---- Meta: build towards what the top players near your Power use (forgemaster.pro/live/top-builds.html).
// Profile «Meta»: each card is valued both in your build now and in a build that already has the meta substat
// totals; «Bygg mot meta» sets how much the second counts.
let metaCacheKey=null,metaCache=null;
function metaNow(){
 const src=data.meta&&data.meta.players&&data.meta.players.length?data.meta:GD.META_SNAPSHOT,power=24*(data.opt.dmg||0)+3*(data.opt.hp||0),key=src.date+'|'+src.players.length+'|'+data.opt.kind+'|'+Math.round(Math.log10(Math.max(1,power))*10);
 if(key!==metaCacheKey){metaCacheKey=key;metaCache={...E.metaTop(src.players,data.opt.kind),date:src.date,source:src.source,yourPower:power}}// always the #1 player (highest Power)
 return metaCache
}
const metaOn=()=>data.opt.profile==='meta';
const withMeta=o=>metaOn()?{...o,meta:{target:metaNow().target,mix:(o.metaMix??75)/100}}:o;
const compare=(gear,slot,item,opt,kind=opt.kind)=>E.compareSwap(gear,slot,item,withMeta(opt),kind);
function verdict(gain){return gain>0.000001?'BYTT':'SELG'}
function forecast(gear,opt){
 const base=anchor(gear,opt),a=build(gear,opt,base);
 return Object.keys(labels).filter(k=>!['sd','sc','ra','me'].includes(k)||k===opt.kind).map(k=>{
 const extra={d:0,h:0,stats:{[k]:caps[k]}};
 return [k,change(build(gear.concat(extra),opt,base).score,a.score)]
 }).sort((a,b)=>b[1]-a[1])
}
function optimize(g,o,pool,skills,base=anchor(g,o),kind=o.kind){return E.optimizeTeam(g,pool,o,base,kind)}
// For the forge comparison: pets and mounts of the two best rarities, and of those only the 8 pets and 4 mounts
// that are best on their own in the current build. Cached until the inventory or the team changes.
let teamPoolCache={key:null,pool:[]};
function teamPool(g,o,pool){
 const key=pool.map(a=>a.id+':'+a.level).join()+'|'+g.slice(8).map(a=>a?.id).join()+'|'+o.profile+'|'+o.kind;
 if(teamPoolCache.key===key)return teamPoolCache.pool;
 const all=g.filter(Boolean).concat(pool),out=[];
 for(const [kind,slots,keep] of [['pet',[9,10,11],8],['mount',[8],4]]){
  const rs=E.topRarities(all,kind),cands=pool.filter(a=>E.companionKind(a)===kind&&rs.includes(a.rarity)&&a.d>0&&a.h>0);
  const scored=cands.map(a=>({a,v:Math.max(...slots.map(i=>E.compareSwap(g,i,a,o,o.kind).total))})).sort((x,y)=>y.v-x.v);
  out.push(...scored.slice(0,keep).map(x=>x.a))}
 teamPoolCache={key,pool:out};return out
}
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
// Equipped gear with exactly the same substats and the same kind of base value (Damage or Health).
// Base values can move a little (forge level, tech), substats never change.
function sameGearSlot(item,gear){
 const subs=a=>JSON.stringify(Object.entries(a.stats||{}).filter(([,v])=>v>0).map(([k,v])=>[k,Math.round(v*100)]).sort());
 const hits=gear.map((a,i)=>i<8&&a&&!!a.d===!!item.d&&!!a.h===!!item.h&&subs(a)===subs(item)&&Math.abs((item.d||item.h)/((a.d||a.h)||1)-1)<.25?i:-1).filter(i=>i>=0);
 return hits.length===1?hits[0]:-1
}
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
 for(let zoom of [1.5,2,1,2.5]){
  const lines=[];
  for(let j of [false,true])lines.push(await recognize(crop(frame,box,j,zoom)));
  raw.push(lines.join('\n'));
  const [old,neo]=lines.map(l=>parseItem(l));
  if(!old||!neo||!(old.d&&neo.d||old.h&&neo.h))continue;// same kind of base value (Riot Shield adds Health to a Damage slot)
  if(pairs.some(([a,b])=>match(a,old)&&match(b,neo)))return {old,neo,raw};
  pairs.push([old,neo]);
 }
 // one clean read is enough when the card in use is exactly one we know (its numbers confirm the read)
 const sure=pairs.find(([o])=>findSlot(o,data.gear)>=0);
 if(sure)return {old:sure[0],neo:sure[1],raw};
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
 historyList();save();syncOptions();equipView()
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
  const tp=teamPool(gear,opt,pool),current=optimize(gear,opt,tp,[],base),after=optimize(newGear,opt,tp,[],base,kind);
  const direct=r.total;
  r.total=change(after.value,current.value);r.pve=change(after.score.e.score,current.score.e.score);r.pvp=change(after.score.p.score,current.score.p.score);
  const lineup=(r.total>0?after:current).gear.slice(8);
  if(r.meta!=null){const mix=(data.opt.metaMix??75)/100;r.now=r.total;r.total=(1-mix)*r.total+mix*r.meta}
  teamNote=note('Beste lag med '+((r.now??r.total)>.000001?'nytt':'nåværende')+' kort · '+lineup.map(t=>t?esc(t.name)+' ('+unit(t.d)+')':'–').join(' / ')+'. Samlet råd forutsetter beste lag på hver side. Med samme lag som nå er endringen '+pct(direct)+'. Tallene nedenfor for skade og helse gjelder det aktive laget.');
 }
 const call=verdict(r.total);lastGear=r;
 $('equip').className=call==='BYTT'?'primary':'';
 $('result').innerHTML='<div role="status" class="hero '+(call==='BYTT'?'swap':'sellhero')+'">'+call+'</div>'+
 '<p class="sumline">DPS <b class="'+sign(r.dps)+'">'+pct(r.dps)+'</b> · Health <b class="'+sign(r.health)+'">'+pct(r.health)+'</b> · Samlet <b class="'+sign(r.total)+'">'+pct(r.total)+'</b> · '+esc((E.PROFILES[data.opt.profile]||E.PROFILES.balanced).label)+(r.meta!=null?' (nå '+pct(r.now)+', i meta-bygget '+pct(r.meta)+')':'')+'</p>'+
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
function receive(res,crops){
 const {old,neo,raw}=res;
 $('ocr').hidden=false;$('crops').replaceChildren(...crops);txt('raw',raw.join('\n──────────\n'));
 if(!old){txt('loading','Uklart kort. Forstørr spillet og prøv igjen. Se avlesningen nedenfor.');status('Ingen sikre tall','gold');$('manual').hidden=false;$('ocr').open=true;return}
 $('ocr').open=false;
 let i=findSlot(old,data.gear);
 if(i<0){
  const seen=[...new Set(data.history.filter(t=>match(t.item,old)).map(t=>t.slot))];
  if(seen.length===1){i=seen[0];record();apply(i,old,i===5?data.history.find(t=>match(t.item,old)).kind:data.opt.kind);profile();mode='Gjenkjent bytte'}
 }
 if(i<0){// same card, new base value (forge level / tech changes it): match on identical substats and Damage-or-Health type
  const j=sameGearSlot(old,data.gear);
  if(j>=0){record();const prev=data.gear[j];apply(j,{...prev,d:old.d,h:old.h},data.opt.kind,'grunnverdi oppdatert fra spillet: '+unit(prev.d||prev.h)+' → '+unit(old.d||old.h));profile();i=j;mode='Oppdatert grunnverdi'}
 }
 if(i<0){
  txt('loading','Kortet i bruk er ukjent. Velg riktig plass for å oppdatere profilen.');status('Kontroller utstyret','gold');$('fix').hidden=false;
  txt('why',unit(old.d||old.h)+' '+(old.d?'Damage':'Health')+' · '+lines(old).join(' / '));
  $('resolve').innerHTML=slots.slice(0,8).map((s,j)=>!!old.d===!!seed[j].d?'<option value="'+j+'">'+s+'</option>':'').join('');
  $('useSlot').onclick=()=>{const j=+$('resolve').value;record();apply(j,old);profile();showPair(j,neo,true);status('Oppdatert')};return
 }
 let kind=data.opt.kind;
 if(i===5&&res.weapon){const w=res.weapon;
  if(w.old&&w.old.type!==data.opt.kind){record();data.opt.kind=w.old.type;logChange('edit','Våpentype satt til '+(w.old.type==='me'?'melee':'ranged')+' ('+w.old.name+')');profile()}
  if(w.neo){neo.name=w.neo.name;neo.wtype=w.neo.type;kind=w.neo.type}}
 status('Kort lest · '+new Date().toLocaleTimeString('nb-NO'));showPair(i,neo,true,kind)
}
// Weapon names on both forge cards ("[Early-Modern] Executioner") -> melee or ranged from the weapon list.
async function weaponTitles(a,box){
 const {x,y,s}=box,out={},names=Object.keys(GD.WEAPONS);
 for(const [k,dy] of [['old',136],['neo',365]]){
  const c=lineCrop(a,[x+194*s,y+(dy-52)*s,520*s,46*s],'sat',3);if(!c)continue;
  const t=(await recognizeLine(c)).trim().replace(/[^A-Za-z&']+$/,''),m=/[\])}|]\s*([A-Za-z&' -]{2,})$/.exec(t)||/([A-Za-z&' -]{2,})$/.exec(t),hit=m&&CP.closest(m[1].trim(),names);
  if(hit&&hit.score>=.75)out[k]={name:hit.value,age:GD.WEAPONS[hit.value][0],type:GD.WEAPONS[hit.value][1],read:t}}
 debugLog({when:new Date().toISOString(),kind:'weapon',old:out.old?.name||null,neo:out.neo?.name||null});
 return out
}
// Live: a forge comparison (Sell + Equip) or a pet/mount detail card, whichever is on screen.
async function scan(frame,live){
 if(busy||editing)return;if(page===2||page===4)return scanOther(frame,live);if(page!==0)return;
 let box=locate(frame);
 if(!box){if(pair&&live){txt('tag','Forrige kort');$('result').hidden=true}if(liveKind==='gear')last=null;if(live&&auto.on&&auto.loop)return loopStep(frame);return scanOther(frame,live)}
 if(liveKind!=='gear')last=null;
 showLive('gear');forgeBox={box,w:frame.width,h:frame.height};
 let crops=[crop(frame,box,false,1),crop(frame,box,true,1)],hash=fingerprint(crops);
 if(live&&sameFrame(hash,last)){if(auto.on&&!autoBusy&&lastCall&&!lastCall.done&&lastCall.pair===pair&&forgeBox.hash){const lc=lastCall;setTimeout(()=>autoAct('gear',lc.call,lc.gain,lc.pair),30)}return}
 last=hash;const id=epoch;busy=true;mode=live?'Direkte':'Fra fil';
 clearPair('Leser begge kortene …');status('Kontrollerer avlesningen','gold');
 try{
  let limit;const res=await Promise.race([readPair(frame,box),new Promise((_,reject)=>{limit=setTimeout(()=>reject(new Error('Timeout')),25000)})]).finally(()=>clearTimeout(limit));if(id!==epoch)return;
  if(live){const check=await freshFrame(),box2=check&&locate(check);
   if(!box2||!sameFrame(fingerprint([crop(check,box2,false,1),crop(check,box2,true,1)]),hash)){
    last=null;clearPair('Venter på et stabilt kort.');return}}
  if(res.old&&(findSlot(res.old,data.gear)===5||sameGearSlot(res.old,data.gear)===5)){res.weapon=await weaponTitles(frame,box);if(id!==epoch)return}
  lastCall=null;forgeBox.hash=hash;receive(res,crops);
  if(live&&lastCall&&lastCall.pair===pair){readFails=0;const lc=lastCall;setTimeout(()=>autoAct('gear',lc.call,lc.gain,lc.pair),30)}
  else if(live){// no decision (numbers unclear or the equipped card unknown): read the same card again on a new frame
   readFails++;debugLog({when:new Date().toISOString(),kind:'gear',step:'ingen avgjørelse',try:readFails,raw:(res.raw||[])[0]||''});
   if(readFails<=4)setTimeout(()=>{if(last===hash)last=null},1500);
   else if(auto.on&&auto.loop){readFails=0;setAuto(false,'Kortet kunne ikke leses etter fem forsøk. Runden er stoppet: velg Sell eller Equip selv og slå automatikken på igjen.')}}
 }catch(e){if(id===epoch){clearPair('Kunne ikke lese bildet. Åpne filen på nytt i Chrome.');status('Avlesning feilet','down');$('manual').hidden=false;console.error(e)}}finally{busy=false}
}
// Latest frame of the shared window. A hidden Chrome tab stops updating <video>, so we also grab
// frames straight from the capture track (ImageCapture) and use whichever is newest.
let grabber=null,grabbed=null,grabbedAt=0;
async function refreshFrame(){
 const tr=stream?.getVideoTracks?.()[0];if(!tr||tr.readyState!=='live'||!window.ImageCapture)return;
 try{grabber=grabber&&grabber.track===tr?grabber:new ImageCapture(tr);const bmp=await grabber.grabFrame();grabbed?.close?.();grabbed=bmp;grabbedAt=performance.now()}catch{}
}
function frameNow(){
 const v=$('vid'),useGrab=grabbed&&(document.hidden||!v.videoWidth||v.readyState<2||performance.now()-grabbedAt<1500&&document.visibilityState!=='visible');
 if(useGrab){const a=canvas(grabbed.width,grabbed.height);ctx(a).drawImage(grabbed,0,0);return a}
 if(!v.videoWidth||v.readyState<2)return null;
 let a=canvas(v.videoWidth,v.videoHeight);ctx(a).drawImage(v,0,0);return a
}
async function freshFrame(){if(document.hidden)await refreshFrame();return frameNow()}
// Ticks from a worker: worker timers are not throttled when the tab is hidden or covered.
let ticker=null;
function startTicker(){stopTicker();try{ticker=new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),1050)'],{type:'text/javascript'})));ticker.onmessage=()=>tick()}catch{timer=setInterval(tick,1050)}}
function stopTicker(){if(ticker){ticker.terminate();ticker=null}clearInterval(timer)}

function stop(){
 if(page===0||page===2){forgetAnimal();snap=null;region=null;manual=false;startPoint=null;$('viewer').hidden=true;txt('readmsg','Velg spillvindu eller åpne et bilde av kortet.')}
 epoch++;stopTicker();grabbed?.close?.();grabbed=null;grabber=null;if(stream)stream.getTracks().forEach(t=>t.stop());stream=null;$('vid').srcObject=null;last=null;editing=false;
 $('start').hidden=false;$('refresh').hidden=$('stop').hidden=true;status('Deling stoppet','gold');if(pair){txt('tag','Forrige kort');$('result').hidden=true};if(window.speechSynthesis)speechSynthesis.cancel()
}
async function tick(){if(!stream||busy||editing||locked||page===1||page===3||$('entry').open)return;if(document.hidden)await refreshFrame();const frame=frameNow();if(frame)await scan(frame,true)}
const cfg=['te','tp','usable','uptime','enemy','fifth'];
function syncOptions(){
 $('mix').value=data.opt.weight;txt('ratio',data.opt.weight+' %');
 for(let k of cfg)$(k).value=data.opt[k]
}
function getNum(k,lo,hi,integer=true){let n=num($(k).value);return Math.min(hi,Math.max(lo,Number.isFinite(n)?(integer?Math.round(n):n):lo))}
function recompute(){
 profile();if(pair)showPair(pair.i,pair.b,false,pair.kind);if(petPick)ratePet(petPick.a);if(page===1){combo();invView();fairyView()}if(page===2){eggs();upgradeView()}if(page===4)upgradeView();if(page===3)tech()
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
 for(let i=0;i<5;i++){$('tab'+i).className=i===page?'active':'';$('page'+i).hidden=i!==page}
 $('team').hidden=page!==1;$('eggNav').hidden=page!==2;if(page===2||page===4)upgradeView();
 $('capture').hidden=!(page===2||page===4||(page===0&&liveKind==='animal'));
 if(page===0)$('page0').hidden=liveKind!=='gear';
 $('role').hidden=page===2||page===4;
 if(page===0)txt('ctitle','Pet eller mount');
 if(page===1){poolView();combo();invView();equipView()}
 if(page===4){$('role').value='mount';txt('ctitle','Vurder mount');mountView()}
 if(page===2){$('role').value='pet';txt('ctitle','Vurder klekket pet');eggs()}
 if(page===3)tech();
}
for(let i=0;i<5;i++)$('tab'+i).onclick=()=>{
 if(i===page)return;
 page=i;epoch++;last=null;editing=false;locked=autoBusy;
 if(i===0&&pair){showPair(pair.i,pair.b,false,pair.kind);if(stream){txt('tag','Forrige kort');$('result').hidden=true}}
 else if(i===0)clearPair('Vis et kort i spillet: forge-sammenligning, pet eller mount.');
 region=null;snap=null;manual=false;startPoint=null;forgetAnimal();$('viewer').hidden=true;$('entry').open=false;
 txt('readmsg','Vis et åpent detaljkort i spillvinduet eller velg «Åpne bilde».');
 if(i===2)unhatched=false;
 renderPage();
 if(stream){status(['Venter på kort','Utstyrt · avlesning på pause','Vis et åpent pet-kort','Tech Tree · avlesning på pause','Vis et åpent mount-kort'][page],'gold');tick()}
};
function eggTab(next){
 unhatched=next;
 $('waiting').hidden=!next;$('ready').hidden=next;
 $('tabDone').className=next?'':'active';$('tabStock').className=next?'active':'';
}
$('tabDone').onclick=()=>eggTab(false);$('tabStock').onclick=()=>eggTab(true);
function combo(){
 const {gear:g,opt:o,pool}=data;
 const found=optimize(g,withMeta(o),pool,[]),before=build(g,o,anchor(g,o)),gain=found.gain??change(found.value,before.score);// with the meta profile: the agent's gain mixes now and meta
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
 a.kind=a.role=page===2?'pet':page===4?'mount':$('role').value;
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
 const r=E.analyzeCompanion(data.gear,a,withMeta(data.opt),{owned:data.pool,targetLevel:target>=1&&target<=150?target:null});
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
 const weight={'Forge Timer':early?98:80,'Forge Upgrade Cost':early?92:72,'Equipment Sell Price':73,'Hammer Thief Hammer Bonus':50,'Hammer Thief Coin Bonus':45,'Auto Forge':54,'Free Forge Chance':83,'Max Offline Time':36,'Coin Offline Reward':30,'Hammer Offline Reward':32,'Tech Research Timer':104,'Tech Node Upgrade Cost':107,'Zombie Rush Tech Potion Bonus':94,'Extra Egg Chance':data.egg.lv<100?84:35,'Extra Mount Chance':80,'Mount Summon Cost':82,'Mythic Egg Timer':data.egg.lv>=71?81:25,'Ultimate Egg Timer':52,
  // skills are not in the combat model: the summon discount is valued like the mount one, the passives as a judgement
  'Skill Summon Cost':82,'Skill Passive Damage':40,'Skill Passive Health':40};
 // egg timers count more the more eggs of that rarity wait to hatch (stock from the Pets tab)
 const waiting=name=>{const m=/^(\w+) Egg Timer$/.exec(name),i=m?rarities.indexOf(m[1]):-1;return i>=0?(data.egg.stock[i]||0):0};
 for(let b=0;b<3;b++){
  const {nodes,names}=trees[b],levels=t.levels[b],s=[];
  for(let i=nodes.length-1;i>=0;i--){
   let [x,req,tier]=nodes[i],name=names[x],max=name==='Auto Forge'?1:5,v=levels[i];
   if(v>=max)continue;
   let target=b===0?'forge':name.includes('Tech')?'econ':name in power?'combat':'pets';
   let val=(weight[name]??(name in power?20+70*power[name]/Math.max(.00001,gains[0][1]):name.includes('Level Up')?16:name.includes('Skill')?0:13));
   if(/ Egg Timer$/.test(name))val+=Math.min(50,10*Math.log2(1+waiting(name)));
   if(g===target||g==='pets'&&/^(Pet |Mount )/.test(name))val*=1.85;
   if(name.includes('Skill')&&!(name in weight))val=0;// Skill Damage Mastery and Ghost Town tickets: not modelled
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
   'Tech Research Timer':'Gjør senere forskning raskere.','Tech Node Upgrade Cost':'Bruk færre potions på senere noder.','Forge Timer':'Kortere ventetid på nye forge-nivåer.','Forge Upgrade Cost':'Færre mynter per oppgradering.','Free Forge Chance':'Flere utstyrsforsøk per hammer.','Extra Egg Chance':'Flere forsøk på nye pets.','Equipment Sell Price':'Mer gull ved salg.','Zombie Rush Tech Potion Bonus':'Flere potions fra Zombie Rush.','Mount Summon Cost':'Flere mounts for de samme nøklene.','Extra Mount Chance':'Flere mounts per summon.','Skill Summon Cost':'Billigere skill-summons.','Skill Passive Damage':'Mer passiv skade fra skills (skjønn, ikke utregnet).','Skill Passive Health':'Mer passiv helse fra skills (skjønn, ikke utregnet).'}[r.name]||(/ Egg Timer$/.test(r.name)?'Raskere klekking'+(waiting(r.name)?', '+waiting(r.name)+' egg venter.':'.'):'')||'Gir fremgang i '+branches[r.b]+'.');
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
 const d=lines.find(l=>/^[0-9.]+\s*[kmbt]?\s*\S?amage/i.test(l)),h=lines.find(l=>/^[0-9.]+\s*[kmbt]?\s*\S?ea[l1i|]th/i.test(l)),sub=lines.filter(l=>/%/.test(l));
 if(!d||!h||sub.length<1||sub.length>2)return null;
 const body=lines.slice(lines.indexOf(d));
 if(body[1]!==h||body.length!==sub.length+2||body.slice(2).some(l=>!l.includes('%')))return null;
 const one=sub.length===1,dd=d.replace(/\S?amage/i,'Damage'),hh=h.replace(/\S?ea[l1i|]th/i,'Health');
 const item=parseItem([dd,...sub].join('\n'),one),life=parseItem([hh,...sub].join('\n'),one);if(!item||!life)return null;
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
 for(let i=0;i<n;i++){const r=p[4*i],gg=p[4*i+1],b=p[4*i+2],mx=Math.max(r,gg,b),mn=Math.min(r,gg,b);ink[i]=mode==='sat'?(mx-mn>90&&mx>90):mode==='inner'?(mn>190):(mn<100)}
 if(mode==='inner'){// white letters inside a dark outline: keep the white that cannot reach the crop edge
  const out=new Uint8Array(n),q=[];const push=i=>{if(ink[i]&&!out[i]){out[i]=1;q.push(i)}};
  for(let X=0;X<W;X++){push(X);push((H-1)*W+X)}for(let Y=0;Y<H;Y++){push(Y*W);push(Y*W+W-1)}
  while(q.length){const i=q.pop(),X=i%W,Y=(i-X)/W;if(X>0)push(i-1);if(X<W-1)push(i+1);if(Y>0)push(i-W);if(Y<H-1)push(i+W)}
  for(let i=0;i<n;i++)ink[i]=ink[i]&&!out[i]}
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
async function readTitleLevel(a,r,levels=true){
 const [x,y,w]=[r[0]*a.width,r[1]*a.height,r[2]*a.width],out={title:'',levels:[]};
 const t=lineCrop(a,[x-.03*w,y-.115*w,1.1*w,.115*w],'sat');
 if(t)out.title=await recognizeLine(t);
 if(levels)for(const dy of [0,-.02,.02]){
  const c=lineCrop(a,[x-.34*w,y+(.13+dy)*w,.27*w,.13*w],'fill');if(!c)continue;
  const m=/(\d{1,3})/.exec(await recognizeLine(c,'Lv.0123456789'));
  if(m&&+m[1]>=1&&+m[1]<=150)out.levels.push(+m[1]);
  if(out.levels.length>=2&&out.levels.at(-1)===out.levels.at(-2))break;
 }
 return out
}
// Which species (and so rarity) the Damage/Health numbers fit, at some level 1-100, with this Tech Tree.
function fromNumbers(kind,d,h){const cat=kind==='mount'?GD.MOUNTS:GD.PETS,m=masteryPct(kind),hits=[];if(!m||!d||!h)return hits;
 for(const [sp,ref] of Object.entries(cat)){const r=E.inferLevel(kind,sp,d,h,m);if(r)hits.push({species:sp,rarity:ref.rarity,level:r.level,candidates:r.candidates})}return hits}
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
 else{z.kind=z.role=role;const hs=role==='pet'||role==='mount'?fromNumbers(role,item.d,item.h):[];
  if(hs.length===1){z.name=z.species=hs[0].species;z.rarity=hs[0].rarity;z.conf=Math.min(z.conf,.8);z.issues.push('Navn og rarity fra tallene')}
  else{if(hs.length&&hs.every(x=>x.rarity===hs[0].rarity))z.rarity=hs[0].rarity;z.conf=Math.min(z.conf,.5);z.issues.push('Navnet ble ikke lest, så pet eller mount er ukjent')}}
 if(known&&!titled&&known.level){z.level=known.level;z.id=known.id;return z}
 // a misread title whose species does not fit the numbers: trust the numbers when they point to one species
 if(titled&&z.species&&!E.inferLevel(z.kind,z.species,z.d,z.h,masteryPct(z.kind))){const hs=fromNumbers(z.kind,z.d,z.h);
  if(hs.length===1){z.issues.push('Tittelen ('+z.name+') passet ikke med tallene; bruker '+hs[0].species);z.name=z.species=hs[0].species;z.rarity=hs[0].rarity;z.conf=Math.min(z.conf,.8)}}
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
 }
 const known=seen.find(z=>Inv.all(data).some(a=>a.kind!=='gear'&&Inv.statSignature(a)===Inv.statSignature(z)));
 return known||null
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
 if((page!==0&&page!==2&&page!==4)||busy||startPoint)return;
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
 const id=epoch,pg=page,role=page===2?'pet':page===4?'mount':$('role').value;
 forgetAnimal();showLive('animal');txt('readmsg','Leser verdiene …');
 try{
  const nums=await readAnimal(a,r);if(epoch!==id||page!==pg)return;
  if(live){const f=await freshFrame();if(!f||!sameFrame(finger,fingerprint([cropAnimal(f,r,500)]))){last=null;txt('readmsg','Venter på stabilt kort …');return}}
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
  if(live&&petPick&&petPick.a===z){const rr=petPick.r;setTimeout(()=>companionAct(z,rr,r,finger),0)}// after this read has finished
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
  clearPair('Vis det neste kortet i spillet.');status('Venter på kort','gold');startTicker();tick()
 }catch{stop();status('Deling er ikke startet. Bruk Chrome og tillat skjermopptak.','gold')}
};
$('stop').onclick=stop;$('refresh').onclick=()=>{editing=false;last=null;tick()};
$('file').onchange=async e=>{
 if(page===1||page===3)$('tab0').click();const f=e.target.files[0];e.target.value='';if(!f||busy)return;stop();if(page===2)eggTab(false);$('entry').open=false;try{const img=await createImageBitmap(f),a=canvas(img.width,img.height);ctx(a).drawImage(img,0,0);img.close();await scan(a,false)}catch{status('Ugyldig bilde','down')}
};
// ---- Automatic clicking through the local helper (tools/forge_clicker.py). Off by default. ----
// Only the forge decision (Sell / Equip) is automated. Pets, merges and eggs stay manual.
const auto={on:false,dry:true,delay:700,delayMax:1200,max:300,count:0,token:'',port:8765,loop:false,waitFull:8000};
try{const k=JSON.parse(localStorage.getItem('forge.auto')||'{}');auto.token=k.token||'';auto.delay=k.delayMax?k.delay:700;auto.delayMax=k.delayMax?Math.max(auto.delay,k.delayMax):1200;// older settings had one fixed pause: start at 0.7-1.2 sauto.max=k.max||150;
 queueMicrotask(()=>{if(!$('autotoken'))return;$('autotoken').value=auto.token;$('autodelay').value=String(auto.delay/1000);$('autodelaymax').value=String(auto.delayMax/1000);$('automax').value=auto.max;
  if(k.wait){$('autowait').value=k.wait/1000;auto.waitFull=k.wait}$('autolive').checked=!!k.live;$('autoloop').checked=!!k.loop;auto.loop=!!k.loop;
  for(const kk of ['pet','mount'])if(k[kk]){$(kk+'auto').checked=!!k[kk].on;$(kk+'every').value=k[kk].every||10}readTeamSettings()})}catch{}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
// A new random pause for every Sell/Equip/Remove, between the two values in Klikk-hjelper.
const pauseMs=()=>Math.round(auto.delay+Math.random()*Math.max(0,auto.delayMax-auto.delay));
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
let autoBusy=false,readFails=0;
async function autoAct(kind,call,gain,forPair){
 if(!auto.on||autoBusy||kind!=='gear'||!stream||!forgeBox||!forgeBox.hash||busy||editing||page!==0||pair!==forPair)return;
 if(Math.abs(gain)<0.005&&!auto.loop){txt('autostate','Under 0,5 % forskjell. Velg selv.');return}// in a round: any gain equips, anything else sells
 if(pair.i===5&&call==='BYTT'&&!pair.b.wtype){setAuto(false,'Våpen: navnet kunne ikke leses, så melee/ranged er ukjent. Trykk Equip selv. Runden er stoppet.');return}
 if(auto.count>=auto.max){setAuto(false,'Maks antall handlinger nådd ('+auto.max+').');return}
 const fb=forgeBox,btn=forgeButtons(fb)[call==='BYTT'?'equip':'sell'],label=call==='BYTT'?'Equip':'Sell';
 autoBusy=true;locked=true;let keep=false;
 try{
  const wait=pauseMs();
  txt('autostate',(auto.dry?'Tørrkjøring: ':'')+label+' om '+(wait/1000).toFixed(1)+' s …');
  await sleep(wait);
  if(!auto.on||pair!==forPair||page!==0||editing){debugLog({when:new Date().toISOString(),kind:'auto',step:'avbrutt før klikk',on:auto.on,samePair:pair===forPair,page,editing});return}
  // The exact same two cards must still be on screen: compare the crops the decision was based on.
  const f=await freshFrame(),b2=f&&locate(f);
  if(!b2||!sameFrame(fingerprint([crop(f,b2,false,1),crop(f,b2,true,1)]),fb.hash)){txt('autostate','Kortet endret seg. Klikket ble ikke sendt.');debugLog({when:new Date().toISOString(),kind:'auto',step:'kortet endret seg',box:!!b2});return}
  const res=await helper('/click',{fx:btn.fx,fy:btn.fy,label,dry:auto.dry});
  debugLog({when:new Date().toISOString(),kind:'auto',call,gain,point:btn,res});
  if(!res.ok){if(res.covered){keep=true;txt('autostate','Spillet er dekket eller ikke synlig der knappen er. Prøver igjen når det er synlig …');return}setAuto(false,res.error||'Hjelperen avviste klikket.');return}
  let gone=false;
  for(let i=0;i<24;i++){await sleep(250);const g=await freshFrame(),b3=g&&locate(g);if(!b3||!sameFrame(fingerprint([crop(g,b3,false,1),crop(g,b3,true,1)]),fb.hash)){gone=true;break}}
  if(res.dry){txt('autostate','Tørrkjøring – ville klikket '+label+' · se Debug for punktet');return}
  if(!gone){setAuto(false,label+' ble sendt, men kortet er fortsatt åpent. Automatikken er stoppet. Sjekk knappeposisjonen i tørrkjøring.');return}
  auto.count++;if(lastCall&&lastCall.pair===forPair)lastCall.done=true;logChange('auto',label+' klikket automatisk ('+pct(gain)+')');
  if(call==='BYTT'){record();apply(forPair.i,forPair.b,forPair.kind,'automatisk klikk');profile()}
  txt('autostate','Klikket '+label+' · '+auto.count+'/'+auto.max);
 }catch(err){setAuto(false,'Fikk ikke kontakt med hjelperen. Kjører den i Terminal?');console.error(err)}
 finally{autoBusy=false;locked=false;if(!keep)last=null}// keep: same card stays read, the click is retried next tick
}
// ---- Full forge round (opt-in): Auto -> Start -> wait until the board is full -> open the stack ->
// Sell/Equip every card (autoAct) -> repeat. Every target is found on screen by colour, never assumed.
const loop={lastAuto:0,lastStart:0,lastStack:0,stackHash:null,stackSince:0,emptyAutos:0};
const pxClass=(r,g,b)=>b>200&&r<120&&g>120&&g<200?'B':g>200&&r<190&&b<190&&g-r>40?'G':r>200&&g<120&&b<120?'R':'.';
function rowRuns(p,w,y,minLen){
 const runs=[];let cur=null;
 for(let x=0;x<w;x++){const i=4*(y*w+x),k=pxClass(p[i],p[i+1],p[i+2]);
  if(cur&&cur.k===k&&x-cur.r<=1)cur.r=x;else{if(cur&&cur.k!=='.'&&cur.r-cur.l>=minLen)runs.push(cur);cur={k,l:x,r:x}}}
 if(cur&&cur.k!=='.'&&cur.r-cur.l>=minLen)runs.push(cur);
 return runs
}
// Merge runs of one colour split by text inside a button.
function mergeRuns(runs,k,gap){const out=[];for(const r of runs.filter(z=>z.k===k)){const last=out.at(-1);if(last&&r.l-last.r<=gap)last.r=r.r;else out.push({...r})}return out}
// Forge screen: the Forge Level button, the Auto button to its right and (if any) the stack of new cards to its left.
function homeControls(a){
 const w=a.width,h=a.height,y0=Math.floor(h*.55),y1=Math.floor(h*.85),p=ctx(a).getImageData(0,0,w,h).data,hits=[];
 for(let y=y0;y<y1;y+=2){
  const runs=rowRuns(p,w,y,Math.max(3,w*.006)),blue=mergeRuns(runs,'B',w*.012);
  for(let i=1;i<blue.length;i++){
   const f=blue[i-1],au=blue[i],fw=(f.r-f.l)/w,aw=(au.r-au.l)/w,gap=(au.l-f.r)/w;
   if(fw>.09&&fw<.14&&aw>.05&&aw<.09&&gap>.008&&gap<.035){
    // the card stack left of Forge Level: any age colour (Early-Modern green, Modern yellow, Medieval blue …)
    let stackL=null;for(let x=Math.ceil(w*.25),n=0;x<f.l-w*.01;x++){const i=4*(y*w+x);if(isCol(p[i],p[i+1],p[i+2])){if(++n>=w*.012){stackL=x-n+1;break}}else n=0}
    hits.push({y,auto:(au.l+au.r)/2,forge:(f.l+f.r)/2,stackL});break}
  }
 }
 if(hits.length<3)return null;
 const m=hits[Math.floor(hits.length/2)],withStack=hits.filter(z=>z.stackL!=null);
 const stack=withStack.length>=3?{x:Math.min(...withStack.map(z=>z.stackL))+.049*w,y:m.y}:null;
 return {auto:{x:m.auto,y:m.y},forge:{x:m.forge,y:m.y},stack,w,h}
}
// Auto dialog: one wide blue button (Start) centred in the lower half, with no red button beside it.
function startButton(a){
 const w=a.width,h=a.height,p=ctx(a).getImageData(0,0,w,h).data,rows=[];
 for(let y=Math.floor(h*.5);y<Math.floor(h*.95);y+=2){
  const runs=rowRuns(p,w,y,Math.max(3,w*.006));if(runs.some(z=>z.k==='R'&&z.r-z.l>w*.1))continue;
  const blue=mergeRuns(runs,'B',w*.02).filter(z=>(z.r-z.l)/w>.19&&(z.r-z.l)/w<.45&&Math.abs((z.l+z.r)/2-w/2)<w*.08);
  if(blue.length===1)rows.push({y,x:(blue[0].l+blue[0].r)/2});
 }
 if(rows.length<6)return null;
 const m=rows[Math.floor(rows.length/2)];return {x:m.x,y:m.y,w,h}
}
function regionHash(a,x,y,rw,rh){const c=canvas(48,24);ctx(c).drawImage(a,x,y,rw,rh,0,0,48,24);return ctx(c).getImageData(0,0,48,24).data}
// The card stack left of Forge Level as a coarse map (card colour / dark outline / background), anchored on the
// Forge Level button so it does not move with the stack. Shine on Modern cards, video noise and a one-cell shift are
// tolerated, so «board full» is reached when no new cards land.
function stackSig(a,hc){
 const w=hc.w,c=canvas(48,24),g=ctx(c);g.drawImage(a,hc.forge.x-.33*w,hc.forge.y-.03*w,.26*w,.06*w,0,0,48,24);
 const p=g.getImageData(0,0,48,24).data,out=new Int16Array(96);// per column: card-colour cells, dark (outline/icon) cells
 for(let y=0;y<24;y++)for(let x=0;x<48;x++){const i=4*(y*48+x),r=p[i],gg=p[i+1],b=p[i+2],mx=Math.max(r,gg,b);
  if(mx-Math.min(r,gg,b)>90)out[x]++;else if(mx<90)out[48+x]++}
 return out
}
function sameStack(a,b){
 if(!a||!b||a.length!==b.length)return false;
 let best=1e9;for(const dx of [0,-1,1]){let d=0;for(let x=1;x<47;x++)d+=Math.abs(a[x]-b[x+dx])+Math.abs(a[48+x]-b[48+x+dx]);best=Math.min(best,d)}
 return best<=100
}
async function loopClick(pt,label){
 const res=await helper('/click',{fx:pt.x/pt.w,fy:pt.y/pt.h,label,dry:auto.dry,team:!!team.running});// pets/mount checks are not limited by «Maks»
 debugLog({when:new Date().toISOString(),kind:'loop',label,point:{fx:pt.x/pt.w,fy:pt.y/pt.h},res});
 if(!res.ok){if(res.covered){txt('autostate','Spillet er dekket eller ikke synlig. Venter …');return false}setAuto(false,res.error||'Hjelperen avviste klikket.');return false}
 return true
}
// One step of the round. Called from scan() when no Sell/Equip comparison is showing.
// A page under the bottom menu (Skills/Pets/Tech Tree): white edge to edge. A dialog dims the sides instead.
const pxw=(f,fx,fy)=>{const c=ctx(f).getImageData(Math.round(fx*f.width),Math.round(Y(f,fy)),1,1).data;return [c[0],c[1],c[2]]};
const dimSides=f=>[.04,.96].every(x=>Math.max(...pxw(f,x,.5))<140);
function isMenuPage(f){return !!redCircle(f,.786)&&[.04,.96].every(x=>Math.min(...pxw(f,x,.5))>235)}
// The Auto Forge dialog: a dimmed screen, the centred Start button, and the dark hammer-count field just above it
// (right of centre). Its close X can sit where the bottom menu's X is, so that alone does not exclude it.
function isAutoDialog(f,st=startButton(f)){
 if(!st||!dimSides(f))return false;const wh=Y(f,1)-Y(f,0),[r,g,b]=pxw(f,.5+.17,(st.y-.0943*wh-Y(f,0))/wh);
 return r<110&&g<110&&b<130&&b>=r
}
// Offline Reward after the game was paused: dark header box, centred blue Collect. Collect only takes the reward.
function offlineReward(f){
 if(!dimSides(f))return null;const head=[.336,.36,.379].every(y=>{const [r,g,b]=pxw(f,.5,y);return r>45&&r<100&&g>50&&g<105&&b>70&&b<125});if(!head)return null;
 const [r,g,b]=pxw(f,.43,.594);return b>200&&r<130?{x:.5*f.width,y:Y(f,.594),w:f.width,h:f.height}:null
}
// ---- Auto Forge filter: set the substat checkboxes to the #1 build before Start ----
// Fixed order of the filter list in the game (measured on the dialog, top to bottom).
const AF_ORDER=['cc','cd','bl','rg','ls','dc','d','me','ra','as','sd','sc','h'];
// Substats the #1 player of your weapon type builds: at least half a max roll in total; the other weapon type's damage never.
function autoFilterWant(){
 const m=metaNow(),C=GD.STAT_CAPS,kind=data.opt.kind==='ra'?'ra':'me';
 return AF_ORDER.filter(k=>k!==(kind==='me'?'ra':'me')&&(+m.target[k]||0)>=.5*(C[k]||1))
}
// Checkbox rows of the filter list: a chain of boxes (green = ticked, navy = not) 49.6 ref-px apart at x .2506.
// Only the chain that ends lowest counts, so the Keep rows above the Filter switch never mix in.
function filterRows(f){
 const w=f.width,sc=geo(f).scale,step=49.6*sc,p=ctx(f).getImageData(0,0,w,f.height).data,xs=[.241,.246,.2506,.255,.26].map(x=>Math.round(x*w));
 const kind=y=>{let g=0,n=0;for(const x of xs){const i=4*(Math.round(y)*w+x),r=p[i],gg=p[i+1],b=p[i+2];if(gg>200&&r<170&&b<130)g++;else if(Math.abs(r-67)<16&&Math.abs(gg-73)<16&&Math.abs(b-90)<16)n++}return g>=2?'G':n>=3?'N':null};
 const runs=[];let run=null;const y0=Math.ceil(Y(f,.25)),y1=Math.floor(Y(f,.6));
 for(let y=y0;y<=y1;y++){const k=kind(y);if(k){if(run&&y-run.b<=2){run.b=y;run[k]++}else{if(run)runs.push(run);run={a:y,b:y,G:0,N:0};run[k]++}}}
 if(run)runs.push(run);
 const boxes=runs.filter(r=>r.b-r.a>=14*sc&&r.b-r.a<=40*sc&&r.a>y0+1&&r.b<y1-1).map(r=>({y:(r.a+r.b)/2,on:r.G>r.N}));
 const chain=[];for(let i=boxes.length-1;i>=0;i--){if(chain.length&&Math.abs(chain[0].y-boxes[i].y-step)>step*.12)break;chain.unshift(boxes[i])}
 return chain
}
// The Filter switch is on when its knob (right) is blue and the track (left) green.
function filterSwitch(f){const k=pxw(f,.752,756/1846),t=pxw(f,.722,756/1846);return k[2]>200&&k[0]<120?true:t[1]>200&&t[0]<170&&t[2]<130?true:null}
async function settleFilter(down){
 let prev=null;
 for(let i=0;i<6;i++){const f=await freshFrame();if(!f||!isAutoDialog(f))return null;const c=filterRows(f),sig=c.map(r=>Math.round(r.y)).join();
  if(prev!==null&&sig===prev&&(c.length||down))return {f,c};prev=sig;
  await tDrag(f,down?.33:.55,down?.56:.33)}
 return null
}
async function setAutoFilter(){
 const want=new Set(autoFilterWant()),L=GD.STAT_LABELS,todo=[];
 txt('autostate','Runde: setter Auto Forge-filteret etter #1-bygget');
 const tick=async(f,r,k)=>{const should=want.has(k);if(r.on===should)return;await sleep(pauseMs());await tClick(pt(.2506*f.width,r.y,f),'Filter '+(L[k]||k));todo.push((should?'+':'−')+(L[k]||k))};
 // top: the Filter switch and Critical Chance (the first box under it)
 let t=await settleFilter(true);if(!t)throw new Error('fant ikke toppen av filterlisten');
 if(!filterSwitch(t.f)){await tClick(pt(.73*t.f.width,Y(t.f,756/1846),t.f),'Filter på');await sleep(800);t=await settleFilter(true);if(!t||!filterSwitch(t.f))throw new Error('fikk ikke slått på Filter')}
 if(t.c.length<5)throw new Error('fant ikke filterlisten');
 await tick(t.f,t.c[0],'cc');
 // bottom: the last box is Health, the rest go up in the fixed order
 const b=await settleFilter(false);if(!b||b.c.length<AF_ORDER.length-1)throw new Error('fant ikke bunnen av filterlisten');
 const off=AF_ORDER.length-b.c.length;
 for(let i=0;i<b.c.length;i++){const k=AF_ORDER[i+off];if(k!=='cc')await tick(b.f,b.c[i],k)}
 // check
 await sleep(600);const f=await freshFrame(),c=f?filterRows(f):[];
 const bad=c.length===b.c.length?c.map((r,i)=>r.on!==want.has(AF_ORDER[i+off])?L[AF_ORDER[i+off]]:null).filter(Boolean):['listen flyttet seg'];
 if(bad.length)throw new Error('stemmer ikke etterpå: '+bad.join(', '));
 return todo
}
const WIDE_MSG='Spillvinduet er for bredt: spillet har lagt om skjermen, så appen finner ikke knappene. Gjør vinduet smalere (høyt og smalt, med svart over og under spillet).';
async function loopStep(frame){
 if(!layoutOk(frame)){txt('autostate',WIDE_MSG);return}
 if(!auto.on||!auto.loop||autoBusy||page!==0)return;
 const now=Date.now(),wait=auto.waitFull;
 autoBusy=true;locked=true;
 try{
  const off=offlineReward(frame);
  if(off){txt('autostate','Runde: henter Offline Reward');await sleep(500);await loopClick(off,'Collect');return}
  // Start: right after Auto, or whenever the Auto Forge dialog itself is open (never Summon/Upgrade All on a menu page)
  const sb=!isPetsPage(frame)&&!isMountsDialog(frame)&&!isMenuPage(frame)&&!cardButtons(frame)?startButton(frame):null;
  const st=sb&&(now-loop.lastAuto<7000||isAutoDialog(frame,sb))?sb:null;
  if(st&&now-loop.lastStart>4000){
   // once per session and whenever the #1 build changes: set the filter before Start
   const fk=data.opt.autoFilter!==false&&isAutoDialog(frame,sb)?autoFilterWant().join():null;
   if(fk&&loop.filterKey!==fk){loop.filterKey=fk;
    try{const ch=await setAutoFilter();txt('filterstate','Filteret er satt etter #1-bygget'+(ch.length?' ('+ch.join(', ')+')':', ingen endringer')+'.')}
    catch(e){if(e.message==='stopp')return;txt('filterstate','Kunne ikke sette filteret: '+e.message+'. Starter med filteret slik det er.')}
    return}
   txt('autostate','Runde: trykker Start');loop.lastStart=now;loop.stackHash=null;
   await sleep(600);await loopClick({...st,w:frame.width,h:frame.height},'Start');return
  }
  const hc=homeControls(frame);
  if(!hc){txt('autostate','Runde: venter på forge-skjermen');return}
  if(hc.stack){
   const hsh=stackSig(frame,hc);
   if(!loop.stackHash||!sameStack(hsh,loop.stackHash)){loop.stackHash=hsh;loop.stackSince=now}
   // fallback: if the picture never settles (animation, video noise), open the cards after at most 40 s anyway
   if(!loop.stackSeen)loop.stackSeen=now;
   const left=Math.ceil((wait-(now-loop.stackSince))/1000),cap=Math.max(40000,4*wait)-(now-loop.stackSeen);
   if(left>0&&cap>0){txt('autostate','Runde: forger, venter til brettet er fullt ('+left+' s uten endring, senest om '+Math.ceil(cap/1000)+' s)');return}
   if(now-loop.lastStack<4000)return;
   txt('autostate','Runde: åpner kortene');loop.lastStack=now;loop.emptyAutos=0;loop.stackSeen=0;
   await loopClick({...hc.stack,w:hc.w,h:hc.h},'Kortbunke');return
  }
  loop.stackHash=null;loop.stackSeen=0;
  if(now-loop.lastStart<15000||now-loop.lastAuto<8000){txt('autostate','Runde: venter på at Auto kommer i gang');return}
  const due=['pet','mount'].filter(k=>team[k].force||team[k].on&&team.rounds%Math.max(1,team[k].every)===0&&!team.ranAt[k+team.rounds]);
  if(due.length){for(const k of due){team[k].force=false;team.ranAt[k+team.rounds]=1}await teamRun(due);return}
  if(loop.emptyAutos>=3){setAuto(false,'Auto ga ingen nye kort tre ganger. Tomt for hammere? Runden er stoppet.');return}
  txt('autostate','Runde: trykker Auto');loop.lastAuto=now;loop.emptyAutos++;team.rounds++;
  await loopClick({...hc.auto,w:hc.w,h:hc.h},'Auto')
 }catch(err){setAuto(false,'Fikk ikke kontakt med hjelperen. Kjører den i Terminal?');console.error(err)}
 finally{autoBusy=false;locked=false;last=null}
}
// ---- Pets and mount: scan the collection, find the best team, equip it (opt-in). ----
// Runs only between forge rounds (from loopStep at the point where Auto would be pressed), or on request.
// Every click is checked against the screen first. Upgrade and Summon are never targeted.
const team={pet:{on:false,every:10,force:false},mount:{on:false,every:10,force:false},rounds:0,ranAt:{},running:false,kind:null};
const offs=new WeakMap();
function topOffset(a){
 if(offs.has(a))return offs.get(a);
 const w=a.width,lim=Math.round(a.height*.06),p=ctx(a).getImageData(0,0,w,lim+1).data;let o=0;
 const mean=y=>{let t=0;for(let x=0;x<w;x+=4){const i=4*(y*w+x);t+=(p[i]+p[i+1]+p[i+2])/3}return t/(w/4)};
 if(mean(2)>180){for(let y=2;y<=lim;y++)if(mean(y)<40){o=y;break}}
 offs.set(a,o);return o
}
// The game draws a fixed layout (width : height = 894 : 1191) across the window width and centres it with black
// bars above and below. Layout fractions were measured on a 894x1846 frame where the game sits at rows 327-1518.
// Here: find the bottom of the game (first non-black row from the bottom), so a window bar, another window height
// or a dark title bar do not matter. A taller window is fine; a window wider than the layout makes the game
// rearrange itself, and then the positions are not known (layoutOk false).
const REF={h:1846,top:327,ch:1191,w:894},geoCache=new Map(),geoFrame=new WeakMap();
function geo(a){
 let g=geoFrame.get(a);if(g)return g;
 const w=a.width,h=a.height,key=w+'x'+h,ch=w*REF.ch/REF.w,p=ctx(a).getImageData(0,Math.floor(h*.5),w,h-Math.floor(h*.5)).data,y0=Math.floor(h*.5);
 let cb=null;for(let y=h-1;y>=y0;y--){let n=0,m=0;for(let x=2;x<w;x+=Math.max(1,w/60|0)){const i=4*((y-y0)*w+x);m++;if(Math.max(p[i],p[i+1],p[i+2])>10)n++}if(n>m*.3){cb=y;break}}
 // dimmed screens can hide the bottom bar; for one window size the bottom of the game never moves, so keep the lowest seen
 const prev=geoCache.get(key);if(cb===null||prev!=null&&prev>cb)cb=prev??h-1;geoCache.set(key,cb);
 const top=cb+1-ch;let ok=top>=-2;
 // above the game there must be black (or nothing): otherwise the window is wider than the layout and the game rearranged
 if(ok&&top>3){const y=Math.max(0,Math.round(top)-3),q=ctx(a).getImageData(0,y,w,1).data;let n=0,m=0;for(let x=2;x<w;x+=Math.max(1,w/60|0)){m++;if(Math.max(q[4*x],q[4*x+1],q[4*x+2])>10)n++}if(n>m*.1)ok=false}
 g={top,scale:ch/REF.ch,ok};geoFrame.set(a,g);return g
}
const layoutOk=a=>geo(a).ok;
// A fixed layout fraction (of the 1846-row reference frame) -> pixel row in this frame.
const Y=(a,f)=>{const g=geo(a);return g.top+(f*REF.h-REF.top)*g.scale};
const FY=(a,f)=>Y(a,f)/a.height;
const isCol=(r,g,b)=>Math.max(r,g,b)-Math.min(r,g,b)>50&&Math.max(r,g,b)>120;
function runsAt(a,fy,minLen=3){const w=a.width,y=Math.round(Y(a,fy)),p=ctx(a).getImageData(0,y,w,1).data;return rowRuns(p,w,0,Math.max(minLen,w*.006))}
// A red round close button centred on the screen near row fy (searched ±2 %).
function redCircle(a,fy){
 for(let d=0;d<=.02;d+=.004)for(const s of [1,-1]){const f=fy+s*d,runs=mergeRuns(runsAt(a,f),'R',a.width*.03);
  const c=runs.find(z=>Math.abs((z.l+z.r)/2-a.width/2)<a.width*.03&&(z.r-z.l)/a.width>.05&&(z.r-z.l)/a.width<.11);
  if(c)return {x:(c.l+c.r)/2,y:Y(a,f)}}
 return null
}
function isPetsPage(a){
 for(const f of [.733,.737,.741]){const b=mergeRuns(runsAt(a,f),'B',a.width*.05).find(z=>z.l<a.width*.38&&z.r>a.width*.62);if(b)return !!redCircle(a,.786)}
 return false
}
function isMountsDialog(a){
 const x=redCircle(a,.7015);if(!x)return false;
 for(const f of [.62,.625,.63,.635])if(mergeRuns(runsAt(a,f),'B',a.width*.03).some(z=>(z.r-z.l)/a.width>.15&&Math.abs((z.l+z.r)/2-a.width/2)<a.width*.05))return true;
 return false
}
// Open detail card: two equal buttons side by side. Left = Upgrade (never clicked), right = Equip (blue) or Remove (red).
function cardButtons(a){
 const w=a.width,h=a.height,p=ctx(a).getImageData(0,0,w,h).data;
 for(let y=Math.floor(h*.35);y<Math.floor(h*.8);y+=2){
  const runs=rowRuns(p,w,y,w*.006),bl=mergeRuns(runs,'B',w*.03),rd=mergeRuns(runs,'R',w*.03);
  const left=bl.find(z=>(z.r-z.l)/w>.15&&(z.r-z.l)/w<.26&&(z.l+z.r)/2<w*.5);if(!left)continue;
  const lw=left.r-left.l,right=[...bl,...rd].find(z=>z.l>left.r&&Math.abs((z.r-z.l)-lw)<lw*.12&&(z.l-left.r)/w>.015&&(z.l-left.r)/w<.07);
  if(!right)continue;
  // centre row of the button pair: walk down while both runs continue
  let y2=y;while(y2<h*.85){const r2=rowRuns(p,w,y2+2,w*.006);if(!r2.some(z=>z.k===right.k&&z.l<=right.l+lw*.1&&z.r>=right.r-lw*.1))break;y2+=2}
  const cy=(y+y2)/2;let close=null;
  for(let yy=cy+.07*w;yy<Math.min(h-2,cy+.24*w)&&!close;yy+=3){const rr=mergeRuns(rowRuns(p,w,Math.round(yy),w*.006),'R',w*.03).find(z=>Math.abs((z.l+z.r)/2-w/2)<w*.03&&(z.r-z.l)/w>.05&&(z.r-z.l)/w<.11);if(rr)close={x:(rr.l+rr.r)/2,y:yy+.02*w}}
  return {upgrade:{x:(left.l+left.r)/2,y:cy},right:{x:(right.l+right.r)/2,y:cy,kind:right.k==='R'?'remove':'equip'},close,w,h}
 }
 return null
}
const GRID={pet:{cols:[.2707,.3848,.5,.6141,.7282],top:.222,bottom:.478},mount:{cols:[.2897,.3949,.5,.6051,.7103],top:.362,bottom:.598}};
// Fully visible collection tiles, row by row.
function gridTiles(a,kind){
 const g=GRID[kind],w=a.width,h=a.height,p=ctx(a).getImageData(0,0,w,h).data,y0=Math.ceil(Y(a,g.top)),y1=Math.floor(Y(a,g.bottom));
 const frac=(cx,y)=>{let c=0,n=0;for(let dx=-.031*w;dx<=.031*w;dx+=.0045*w){const i=4*(y*w+Math.round(cx+dx));n++;if(isCol(p[i],p[i+1],p[i+2]))c++}return c/n};
 // rows: any column at least 40 % coloured across the tile width; small gaps (art, badges) are bridged
 const runs=[];let run=null;
 for(let y=y0;y<y1;y+=2){const on=g.cols.some(fx=>frac(fx*w,y)>=.4);
  if(on){if(run&&y-run.b<=h*.009)run.b=y;else{if(run)runs.push(run);run={a:y,b:y}}}}
 if(run)runs.push(run);
 const rows=runs.filter(r=>r.b-r.a>=h*.026&&r.a>y0+2&&r.b<y1-2).map(r=>(r.a+r.b)/2);
 const tiles=[];
 for(const y of rows)for(const fx of g.cols){let c=0,n=0;for(let dy=-h*.012;dy<=h*.012;dy+=h*.006)for(let dx=-w*.025;dx<=w*.025;dx+=w*.0125){const i=4*(Math.round(y+dy)*w+Math.round(fx*w+dx));n++;if(isCol(p[i],p[i+1],p[i+2])||p[i]>200&&p[i+2]>200&&p[i+1]<215&&p[i]-p[i+1]>25)c++}// pale = equipped
  if(c/n>.12)tiles.push({x:fx*w,y,w,h})}
 return tiles
}
const pt=(x,y,a)=>({x,y,w:a.width,h:a.height});
async function tClick(p,label){
 for(let i=0;;i++){if(!auto.on)throw new Error('stopp');
  const res=await helper('/click',{fx:p.x/p.w,fy:p.y/p.h,label,dry:auto.dry,team:!!team.running});
  debugLog({when:new Date().toISOString(),kind:'loop',label,point:{fx:p.x/p.w,fy:p.y/p.h},res});
  if(res.ok)break;
  if(res.covered&&i<15){tStatus('spillet er dekket eller ikke synlig, venter …');await sleep(2000);continue}
  throw new Error(res.error||'klikk avvist')}
 await sleep(300)
}
async function tDrag(a,fy1,fy2){for(let i=0;;i++){if(!auto.on)throw new Error('stopp');const r=await helper('/drag',{fx:.5,fy:FY(a,fy1),fx2:.5,fy2:FY(a,fy2),label:'Scroll',dry:auto.dry});if(r.ok)break;if(r.covered&&i<15){tStatus('spillet er dekket eller ikke synlig, venter …');await sleep(2000);continue}throw new Error(r.error||'dra avvist')}await sleep(900)}
async function waitFor(test,ms=4000){const t=Date.now();while(Date.now()-t<ms){const f=await freshFrame();if(f){const r=test(f);if(r)return {f,r}}await sleep(150)}return null}
function tStatus(m){const k=team.kind;txt('autostate',(k==='mount'?'Mount: ':k==='pet'?'Pets: ':k==='tech'?'Tech Tree: ':'')+m);const el=$(k==='mount'?'mountstate':k==='pet'?'petstate':k==='tech'?'techstate':'syncstate');if(el)txt(el.id,m)}
// Read the open card (numbers, name, level) with the same OCR as Live.
async function stableCard(f){
 let prev=null;
 for(let i=0;i<8;i++){const r=animalPanel(f);if(r){const h=fingerprint([cropAnimal(f,r,300)]);if(prev&&sameFrame(prev,h))return f;prev=h}else prev=null;await sleep(200);f=await freshFrame()||f}
 return f
}
async function readOpenCard(f,kind){
 let r,nums;
 for(let a=0;a<2&&!nums;a++){
  if(a){await sleep(400);f=await freshFrame()||f}
  f=await stableCard(f);r=animalPanel(f);if(!r)continue;
  nums=await readAnimal(f,r)
 }
 if(!nums){debugLog({when:new Date().toISOString(),kind:'team',step:'kort ikke lest',panel:r||null});debugImage(f,r);return null}
 const tl=await readTitleLevel(f,r,false);// name first; level from the numbers when possible
 let z=identify(nums,tl,kind);
 if(!z.level||z.levelInferred===undefined&&z.conf<.6){tl.levels=(await readTitleLevel(f,r,true)).levels;z=identify(nums,tl,kind)}
 return z.kind===kind?z:null
}
// Vertical scroll between two frames of the same list: content moved up by the returned pixels.
// Searches every offset; rows can look alike, so the closest few matches are compared again in full colour,
// and only a real tie is settled by the expected scroll. (The game scrolls further than the mouse drag.)
function listShift(a,b,kind,expect){const g=GRID[kind];return regionShift(a,b,g.top,g.bottom,.24,.76,expect)}
function regionShift(a,b,top,bottom,left,right,expect){
 const y0=Math.round(Y(a,top)),y1=Math.round(Y(a,bottom)),w=a.width,x0=Math.round(w*left),x1=Math.round(w*right),H=y1-y0,ww=x1-x0;
 const pa=ctx(a).getImageData(x0,y0,ww,H).data,pb=ctx(b).getImageData(x0,y0,ww,H).data;
 const grey=(p,y,x)=>{const i=4*(y*ww+x);return p[i]+p[i+1]+p[i+2]};
 const coarse=d=>{let t=0,n=0;for(let y=0;y+d<H;y+=2)for(let x=0;x<ww;x+=6){t+=Math.abs(grey(pa,y+d,x)-grey(pb,y,x));n++}return t/n/3};
 const fine=d=>{let t=0,n=0;for(let y=0;y+d<H;y++)for(let x=0;x<ww;x+=2){const i=4*((y+d)*ww+x),k=4*(y*ww+x);t+=Math.abs(pa[i]-pb[k])+Math.abs(pa[i+1]-pb[k+1])+Math.abs(pa[i+2]-pb[k+2]);n++}return t/n/3};
 const maxD=Math.floor(H*.8),sc=[];for(let d=0;d<=maxD;d+=2)sc.push([d,coarse(d)]);
 const still=sc[0][1],min=Math.min(...sc.slice(1).map(x=>x[1]));
 if(still<=min+.5)return {px:0,diff:still};// nothing moved (end of the list)
 // local minima close to the best one, refined at full resolution
 const cand=sc.filter((x,i)=>i>0&&x[1]<=min*1.25+1&&(i===sc.length-1||x[1]<=sc[i+1][1])&&x[1]<=sc[i-1][1]);
 let best=null;for(const [d] of cand)for(const dd of [d-1,d,d+1]){if(dd<1||dd>maxD)continue;const f=fine(dd);if(!best||f<best.f-.05||Math.abs(f-best.f)<=.05&&expect!=null&&Math.abs(dd-expect)<Math.abs(best.d-expect))best={d:dd,f}}
 return {px:best.d,diff:best.f,candidates:cand.length}
}
// Row spacing of the grid in frame pixels (from the tiles on screen, else the measured default).
function rowPitch(f,kind,tiles){const ys=[...new Set(tiles.map(t=>Math.round(t.y)))].sort((a,b)=>a-b),d=[];for(let i=1;i<ys.length;i++)if(ys[i]-ys[i-1]>f.height*.02)d.push(ys[i]-ys[i-1]);
 return d.length?d.sort((a,b)=>a-b)[d.length>>1]:Y(f,.0558)-Y(f,0)}
// Wait until the list has stopped moving (bounce after a scroll), so tile positions are right.
async function settle(kind){
 const g=kind==='tech'?TT:GRID[kind],hash=f=>regionHash(f,0,Y(f,g.top),f.width,Y(f,g.bottom)-Y(f,g.top));
 let f=await freshFrame(),h=f&&hash(f);
 for(let i=0;i<10;i++){await sleep(200);const n=await freshFrame();if(!n)continue;const nh=hash(n);if(h&&sameFrame(h,nh))return n;f=n;h=nh}
 return f
}
// Tile background colour (rarity): the most common colour on a ring just inside the tile edge.
// null = no coloured tile there (egg or empty slot).
function tileColor(f,t){
 const p=ctx(f).getImageData(0,0,f.width,f.height).data,w=f.width,r=.029*w,bins=new Map();let pts=0,col=0;
 for(let k=0;k<32;k++){const s=k/8|0,u=(k%8)/7*2-1,dx=s===0?u*r:s===1?r:s===2?-u*r:-r,dy=s===0?-r:s===1?u*r:s===2?r:-u*r;
  const x=Math.round(t.x+dx),y=Math.round(t.y+dy),i=4*(y*w+x);pts++;
  const R=p[i],G=p[i+1],B=p[i+2];if(!(isCol(R,G,B)||Math.min(R,G,B)>150&&Math.max(R,G,B)-Math.min(R,G,B)>30))continue;col++;
  const key=(R>>5)+','+(G>>5)+','+(B>>5),e=bins.get(key)||{n:0,r:0,g:0,b:0};e.n++;e.r+=R;e.g+=G;e.b+=B;bins.set(key,e)}
 if(col<pts*.3)return null;
 const e=[...bins.values()].sort((a,b)=>b.n-a.n)[0];return [e.r/e.n,e.g/e.n,e.b/e.n]
}
const hueOf=([r,g,b])=>{const mx=Math.max(r,g,b),mn=Math.min(r,g,b),d=mx-mn||1;let h=mx===r?((g-b)/d)%6:mx===g?(b-r)/d+2:(r-g)/d+4;return (h*60+360)%360};
const hueDist=(a,b)=>{const d=Math.abs(a-b)%360;return Math.min(d,360-d)};
// Tile colours seen in the game (hue). More are learned from cards that are read.
const RARITY_HUES={Rare:198,Epic:125,Legendary:61,Ultimate:2,Mythic:281};// Common is grey (no colour)
const isPale=rgb=>!!rgb&&Math.min(...rgb)>150;// equipped tiles are faded
const tilePalette={pet:[],mount:[]};
function learnColor(kind,rgb,rarity){if(!rgb||!rarity||isPale(rgb))return;const h=hueOf(rgb),pal=tilePalette[kind];if(!pal.some(c=>c.rarity===rarity&&hueDist(c.hue,h)<8))pal.push({hue:h,rarity})}
function guessRarity(kind,rgb){if(!rgb||isPale(rgb))return null;const h=hueOf(rgb);let best=null,bd=1e9;
 for(const c of [...tilePalette[kind],...Object.entries(RARITY_HUES).map(([rarity,hue])=>({rarity,hue}))]){const d=hueDist(c.hue,h);if(d<bd){bd=d;best=c}}
 return bd<14?best.rarity:null}
async function toTop(kind){for(let i=0;i<8;i++){const f=await freshFrame(),h0=regionHash(f,0,Y(f,GRID[kind].top),f.width,Y(f,GRID[kind].bottom)-Y(f,GRID[kind].top));await tDrag(f,GRID[kind].top+.03,GRID[kind].bottom-.02);const g=await freshFrame();if(sameFrame(h0,regionHash(g,0,Y(g,GRID[kind].top),g.width,Y(g,GRID[kind].bottom)-Y(g,GRID[kind].top))))return}}
// Something other than a card opened (or nothing): close it and make sure the list is showing.
async function backToList(onPage){
 for(let i=0;i<3;i++){const f=await freshFrame();if(f&&onPage(f))return;const b=f&&cardButtons(f);
  if(b&&b.close)await tClick(pt(b.close.x,b.close.y,f),'Lukk kort');else await sleep(600)}
 const f=await freshFrame();if(!f||!onPage(f))throw new Error('kom ikke tilbake til listen')
}
// Walk the grid from the top. visit(card,buttons,frame,pos) returns 'stop' to end early.
// Every tile gets a place in the list, pos={row,col,idx} (idx = row*5+col from the top), measured from how far
// the list has scrolled. opts.fromRow jumps down to that row first; opts.only={set,max} opens only those places.
const scrollRatio={pet:1.2,mount:1.2,tech:1.2};// the game scrolls a bit further than the mouse drag; learned as it goes
const gridMap={pet:{},mount:{}};// card id -> place in the list at the last scan
let swapsThisRun=0;
async function walkGrid(kind,visit,opts={}){
 const onPage=kind==='pet'?isPetsPage:isMountsDialog,maxCards=opts.maxCards||250,cols=GRID[kind].cols;let n=0,doneY=-1,lowPages=0,scrolled=0,geo=null;
 await toTop(kind);
 const f0=await settle(kind),t0=f0?gridTiles(f0,kind):[];
 if(t0.length)geo={y0:Math.min(...t0.map(t=>t.y)),pitch:rowPitch(f0,kind,t0)};
 const posOf=t=>{if(!geo)return null;const row=Math.round((t.y+scrolled-geo.y0)/geo.pitch);let col=0;cols.forEach((c,i)=>{if(Math.abs(c*t.w-t.x)<Math.abs(cols[col]*t.w-t.x))col=i});return {row,col,idx:row*cols.length+col}};
 const scrollOnce=async frac=>{
  const before=await settle(kind),fy1=GRID[kind].bottom-.03,fy2=fy1-frac,drag=Y(before,fy1)-Y(before,fy2);
  await tDrag(before,fy1,fy2);
  const after=await settle(kind),sh=listShift(before,after,kind,drag*scrollRatio[kind]);
  debugLog({when:new Date().toISOString(),kind:'team',step:'scroll',drag:Math.round(drag),expect:Math.round(drag*scrollRatio[kind]),moved:sh.px,candidates:sh.candidates,row:geo?+((scrolled+sh.px)/geo.pitch).toFixed(2):null});
  if(sh.px>=before.height*.01)scrollRatio[kind]=Math.min(1.6,Math.max(.7,sh.px/drag));
  return sh.px>=before.height*.01?sh.px:0
 };
 // jump close to a known place: put the wanted row on the second visible row
 if(opts.fromRow>1&&geo){
  for(let i=0;i<25;i++){const need=(opts.fromRow-1)*geo.pitch-scrolled;if(need<geo.pitch*.4)break;
   const f=await freshFrame(),frac=Math.min(.13,need/scrollRatio[kind]/(Y(f,1)-Y(f,0)));if(frac<.015)break;
   const px=await scrollOnce(frac);if(!px)break;scrolled+=px}
 }
 for(let page=0;page<60&&n<maxCards;page++){
  const f=await freshFrame();if(!f||!onPage(f))throw new Error('ikke på '+(kind==='pet'?'Pets':'Mounts')+'-siden');
  let tiles=gridTiles(f,kind).filter(t=>t.y>doneY+f.height*.01);
  let allLow=!opts.only,pastEnd=false;
  // looking for one place: the expected place first, then its neighbours
  if(opts.only&&opts.only.center!=null)tiles=tiles.map(t=>[t,posOf(t)]).sort((a,b)=>Math.abs((a[1]?.idx??1e9)-opts.only.center)-Math.abs((b[1]?.idx??1e9)-opts.only.center)).map(x=>x[0]);
  for(const t of tiles){
   const pos=posOf(t);
   if(opts.only){if(pos&&pos.idx>=opts.only.max)pastEnd=true;if(!pos||!opts.only.set.has(pos.idx))continue}
   const rgb=tileColor(f,t);
   if(!rgb){opts.onEgg&&opts.onEgg();continue}// egg or empty slot: never opened (a lock icon on a card does not matter)
   const skip=opts.skipTile&&opts.skipTile(rgb,t,f);
   if(skip==='stop')return;if(skip){continue}
   allLow=false;
   await tClick(t,'Åpne kort');
   const got=await waitFor(cardButtons,3000);
   if(!got){tStatus('kortet åpnet seg ikke, hopper over');await backToList(onPage);continue}
   const card=await readOpenCard(got.f,kind),btn=got.r;
   let res;
   if(card){card.equippedInGame=btn.right.kind==='remove';card.tileRgb=rgb;card.pos=pos;n++;res=await visit(card,btn,got.f,pos)}
   const f2=await freshFrame(),b2=f2&&cardButtons(f2);
   if(b2&&b2.close)await tClick(pt(b2.close.x,b2.close.y,f2),'Lukk kort');
   if(!(await waitFor(g=>onPage(g)&&!cardButtons(g),3000)))throw new Error('kom ikke tilbake til listen');
   if(res==='stop')return;
  }
  if(pastEnd)return;// every wanted place has been on screen
  if(allLow&&++lowPages>=2)return;// two screens with nothing wanted (lower rarity or only eggs): done
  if(!allLow)lowPages=0;
  const last=tiles.length?Math.max(...tiles.map(t=>t.y)):doneY;
  const px=await scrollOnce(.13);if(!px)return;// end of the list
  scrolled+=px;doneY=last-px;
 }
}
// Put a card read from the game into the inventory (update if known, add if new).
function upsertCard(c){
 const known=Inv.recognise(data,c)||(Inv.findIdentity(data,c).length===1?Inv.findIdentity(data,c)[0]:null);
 if(known){const f=Inv.find(data,known.id);if(f&&(!match(known,c)||known.level!==c.level)){const next=Inv.normalizeItem({...known,level:c.level,d:c.d,h:c.h,stats:c.stats,rarity:c.rarity||known.rarity,species:c.species||known.species,estimated:false},known.kind);(f.where==='gear'?data.gear:data.pool)[f.index]=next;logChange('edit','Oppdaterte '+next.name+' '+lvTxt(next)+' fra spillet')}return known.id}
 const it=Inv.normalizeItem({...c,id:Inv.uid()},c.kind);delete it.equippedInGame;data.pool.push(it);Inv.markSeen(data,it,it.id);logChange('add','Registrerte '+it.name+' '+lvTxt(it)+' fra samlingen');return it.id
}
// Scan one kind. The list is sorted by rarity (after the equipped tiles), so the scan ends at the first
// tile that is two rarities below the best: by colour when known, otherwise when its card is read.
async function scanKind(kind){
 let top=-1,eggs=0,stopAt=null;const found=[];
 const below=ri=>ri>=0&&top>=0&&ri<=top-2;
 await walkGrid(kind,async c=>{
  if(!c.rarity){const rs=[...new Set(fromNumbers(kind,c.d,c.h).map(x=>x.rarity))];if(rs.length===1)c.rarity=rs[0]}
  const ri=GD.RARITIES.indexOf(c.rarity);
  if(ri>=0&&!c.equippedInGame)learnColor(kind,c.tileRgb,c.rarity);
  if(!c.equippedInGame&&below(ri)){stopAt=c.rarity;return 'stop'}
  if(c.conf<.6||!c.level){tStatus('usikker avlesning av '+c.name+', hopper over');debugLog({when:new Date().toISOString(),kind:'team',step:'usikker',name:c.name,level:c.level,conf:c.conf,issues:c.issues});return}
  top=Math.max(top,ri);
  c.id=upsertCard(c);if(c.pos)gridMap[kind][c.id]=c.pos.idx;found.push(c);tStatus(found.length+' '+(kind==='pet'?'pets':'mounts')+' lest'+(eggs?' · '+eggs+' egg hoppet over':'')+' · siste: '+c.name+' '+lvTxt(c));
 },{onEgg:()=>eggs++,skipTile:rgb=>{
  if(isPale(rgb)||top<0)return false;
  const r=guessRarity(kind,rgb);
  if(r&&below(GD.RARITIES.indexOf(r))){stopAt=r;return 'stop'}
  return false}});
 if(stopAt)tStatus(found.length+' '+(kind==='pet'?'pets':'mounts')+' lest · stoppet ved '+stopAt+' (to nivåer under '+GD.RARITIES[top]+')');
 return {found,rarities:top>=0?GD.RARITIES.slice(Math.max(0,top-1),top+1):[]}
}
// Read only the equipped cards (pale tiles at the start of the list).
async function scanEquipped(kind){
 const found=[];
 await walkGrid(kind,async c=>{if(!c.equippedInGame)return 'stop';if(c.conf<.6||!c.level){tStatus('usikker avlesning av '+c.name);return}c.id=upsertCard(c);if(c.pos)gridMap[kind][c.id]=c.pos.idx;found.push(c);tStatus(found.length+' på: '+found.map(z=>z.name+' '+lvTxt(z)).join(', '))},
  {skipTile:rgb=>isPale(rgb)?false:'stop',maxCards:kind==='pet'?3:1});
 return {found,rarities:[]}
}
// Make the inventory say exactly what the game says is equipped.
function reconcileEquipped(kind,found){
 const on=found.filter(c=>c.equippedInGame&&c.id),slots=kind==='mount'?[8]:[9,10,11];
 if(!on.length)return;
 const want=on.map(c=>c.id).slice(0,slots.length),cur=slots.map(i=>data.gear[i]?.id||null);
 if(want.every(id=>cur.includes(id))&&cur.filter(Boolean).length===want.length)return;
 if(kind==='pet'&&want.length<Math.min(3,cur.filter(Boolean).length)){debugLog({when:new Date().toISOString(),kind:'team',step:'avstemming hoppet over',read:want.length,inventory:cur});return}
 record();const prevGear=data.gear.slice(),base=anchor(prevGear,data.opt);
 const keep=new Set(want),out=[];
 for(const i of slots){const it=data.gear[i];if(it&&!keep.has(it.id)){out.push(it);data.gear[i]=null}}
 for(const id of want){if(slots.some(i=>data.gear[i]?.id===id))continue;const f=Inv.find(data,id);if(!f)continue;
  const item=f.where==='pool'?data.pool.splice(f.index,1)[0]:f.item;const free=slots.find(i=>!data.gear[i]);if(free!==undefined)data.gear[free]=item}
 data.pool.push(...out);
 const b=build(data.gear,data.opt,base);data.opt.dmg=b.d;data.opt.hp=b.h;
 logChange('sync',(kind==='mount'?'Mount':'Pets')+' satt til det spillet viser: '+slots.map(i=>data.gear[i]?.name||'tom').join(', '));
 profile();invView();equipView()
}
function scanList(kind,found){
 const el=$(kind==='mount'?'mountscan':'petscan');if(!el)return;
 el.innerHTML=found.length?'<details><summary>'+found.length+' kort lest sist</summary>'+found.map(c=>row(esc(c.name)+' · '+lvTxt(c)+(c.equippedInGame?' · på':''),esc((c.rarity||'')+' · '+lines(c).join(' · ')))).join('')+'</details>':''
}
function equipView(){
 const el=$('equipview');if(!el)return;
 const g=data.gear,item=(i,a)=>'<div class="minirow"><span><b>'+slots[i]+' · '+esc(a?.name||'tom')+(a&&a.kind!=='gear'?' · '+lvTxt(a):'')+'</b><small>'+(a?(a.d?unit(a.d)+' Damage':'')+(a.d&&a.h?' / ':'')+(a.h?unit(a.h)+' Health':'')+' · '+esc(lines(a).join(' · ')):'')+'</small></span></div>';
 el.innerHTML='<div class="split"><div class="tile"><small>Total Damage</small><strong>'+unit(data.opt.dmg)+'</strong></div><div class="tile"><small>Total Health</small><strong>'+unit(data.opt.hp)+'</strong></div></div>'+
  '<h3>Utstyr</h3>'+g.slice(0,8).map((a,i)=>item(i,a)).join('')+'<h3 style="margin-top:12px">Mount og pets</h3>'+[8,9,10,11].map(i=>item(i,g[i])).join('')
}
// Open the card of one specific item and press its right button (Remove or Equip) after checking it.
async function pressOnCard(kind,item,want){
 let done=false;const ti=GD.RARITIES.indexOf(item.rarity),per=GRID[kind].cols.length;
 const visitor=async (c,btn,f)=>{
  const ri=GD.RARITIES.indexOf(c.rarity);
  if(want==='equip'&&!c.equippedInGame&&ri>=0&&ti>=0&&ri<ti)return 'stop';// past its rarity: not in the list
  if(Inv.statSignature(c)!==Inv.statSignature(item)||(item.level&&c.level!==item.level))return;
  if(btn.right.kind!==want){done=want==='remove'?'allerede av':'allerede på';return 'stop'}
  await tClick(pt(btn.right.x,btn.right.y,f),want==='remove'?'Remove':'Equip');
  const after=await waitFor(g=>{const b=cardButtons(g);return !b||b.right.kind!==want},3000);
  done=!!after;if(done)swapsThisRun++;return 'stop'
 };
 const at=gridMap[kind][item.id];
 if(want==='equip'&&at!=null){
  // every Remove/Equip before this one can move it one place
  const k=1+swapsThisRun,set=new Set();for(let i=Math.max(0,at-k);i<=at+k;i++)set.add(i);
  tStatus('går rett til plass '+(at+1)+' (±'+k+') for '+item.name+' '+lvTxt(item));
  await walkGrid(kind,visitor,{fromRow:Math.floor(Math.max(0,at-k)/per),only:{set,max:at+k,center:at}});
  if(done)return;
  tStatus('fant ikke '+item.name+' der den var, leter i hele listen');
 }
 await walkGrid(kind,visitor,{skipTile:rgb=>{
  if(want==='remove')return isPale(rgb)?false:'stop';// equipped cards are the faded ones at the start
  if(isPale(rgb))return true;
  const r=guessRarity(kind,rgb),ri=GD.RARITIES.indexOf(r);
  if(r&&ti>=0){if(ri<ti)return 'stop';if(ri>ti)return true}
  return false}});
 if(!done)throw new Error('fant ikke '+item.name+' '+lvTxt(item)+' i spillet');
}
function screenInfo(f){return f?{frame:[f.width,f.height],game:geo(f),home:!!homeControls(f),pets:isPetsPage(f),mounts:isMountsDialog(f),card:!!cardButtons(f),tiles:{pet:gridTiles(f,'pet').length,mount:gridTiles(f,'mount').length}}:{frame:null}}
async function openPage(kind){
 {const f0=await freshFrame();if(f0&&!layoutOk(f0))throw new Error(WIDE_MSG)}
 const test=kind==='pet'?isPetsPage:isMountsDialog;
 for(let attempt=0;attempt<2;attempt++){
  let f=await freshFrame();if(test(f))return;
  if(!homeControls(f)){const b=cardButtons(f);if(b?.close){await tClick(pt(b.close.x,b.close.y,f),'Lukk kort');f=await freshFrame()}}
  if(!homeControls(f)){debugLog({when:new Date().toISOString(),kind:'team',step:'åpne '+kind,...screenInfo(f)});throw new Error('ikke på forge-skjermen')}
  if(kind==='pet'){
   await tClick(pt(f.width*.5,Y(f,.786),f),'Pets-menyen');
   if(await waitFor(test,7000))return;
   f=await freshFrame();
   if(redCircle(f,.786)){await tClick(pt(f.width*.5,Y(f,.737),f),'Pets-fanen');if(await waitFor(test,5000))return}
  }else{
   const x=f.width*.585,y=Y(f,.62),c=ctx(f).getImageData(x,y,1,1).data;
   if(!(c[0]>200&&c[1]<130&&c[2]<130)){debugLog({when:new Date().toISOString(),kind:'team',step:'mount-rute',pixel:[...c].slice(0,3),...screenInfo(f)});throw new Error('fant ikke mount-ruten')}
   await tClick(pt(x,y,f),'Mount-ruten');if(await waitFor(test,7000))return
  }
  debugLog({when:new Date().toISOString(),kind:'team',step:'åpne '+kind+' forsøk '+(attempt+1),...screenInfo(await freshFrame())});
  try{await closePage(kind)}catch{}
 }
 throw new Error((kind==='pet'?'Pets':'Mounts')+'-siden åpnet seg ikke (se Debug)')
}
async function closePage(kind){
 for(let i=0;i<3;i++){const f=await freshFrame();if(homeControls(f))return;const b=cardButtons(f);
  const x=b?.close||(kind==='pet'?redCircle(f,.786):redCircle(f,.7015));if(!x)break;await tClick(pt(x.x,x.y,f),'Lukk');}
 if(!(await waitFor(homeControls,3000)))throw new Error('kom ikke tilbake til forge-skjermen');
}
// ---- Tech Tree from the game: open the Tech Tree tab, go through Forge, Power and Skills/Pets/Tech, read the label
// under every node ("Max", "2/5") and its colour (green = done, brown = open, white = locked). Nodes are never
// pressed, so nothing is bought. Layout (window fractions, measured on the game): nodes in rows 6.93 % apart,
// one node in the middle or two at 38.5 % / 61.4 %; a row's nodes are those at the same depth in the tree.
const TT={sub:{x:.805,y:.737},cards:[{b:0,x:.214},{b:2,x:.5},{b:1,x:.786}],cardY:.313,headY:.2725,back:{x:.048,y:.69},row0:.3153,pitch:.06934,label:.0276,top:.245,bottom:.705,cols:[[.5],[.3853,.6141]]};
function techRows(b){const d=[],rows=[];trees[b].nodes.forEach(([,p],i)=>{d[i]=p.length?1+Math.max(...p.map(j=>d[j])):0;(rows[d[i]]=rows[d[i]]||[]).push(i)});return rows}
const pxCache=new WeakMap();
const px1=(f,x,y)=>{let d=pxCache.get(f);if(!d){d=ctx(f).getImageData(0,0,f.width,f.height).data;pxCache.set(f,d)}const i=4*(Math.round(y)*f.width+Math.round(x));return [d[i],d[i+1],d[i+2]]};
function isTechOverview(f){
 return TT.cards.every(c=>{const [r,g,b]=px1(f,(c.x-.1)*f.width,Y(f,TT.headY));return r<100&&g<100&&b<120})&&TT.cards.every(c=>{const [r,g,b]=px1(f,c.x*f.width,Y(f,.36));return Math.min(r,g,b)>200||Math.max(r,g,b)-Math.min(r,g,b)>40})
}
function isTechBranch(f){
 const [r,g,b]=px1(f,.03*f.width,Y(f,TT.back.y)),[ir,ig,ib]=px1(f,.952*f.width,Y(f,.2546)),[wr,wg,wb]=px1(f,.9*f.width,Y(f,.4));
 return r>200&&g<120&&b<120&&Math.max(ir,ig,ib)<80&&Math.min(wr,wg,wb)>235&&!isTechOverview(f)&&!isPetsPage(f)
}
// Node fill on a ring inside the circle: 'green' (done), 'brown' (open), 'white' (locked) or null (no node).
function nodeFill(f,x,y){
 const r=.03*f.width,n={green:0,brown:0,white:0,none:0};
 for(let k=0;k<16;k++){const a=k*Math.PI/8,[R,G,B]=px1(f,x+r*Math.cos(a),y+r*Math.sin(a));
  if(G>R+25&&G>B)n.green++;else if(R>G+25&&R>140&&G>B)n.brown++;else if(Math.max(R,G,B)-Math.min(R,G,B)<20&&R>170&&R<235)n.white++;else n.none++}
 const best=['green','brown','white'].sort((a,b)=>n[b]-n[a])[0];return {fill:n[best]>=6?best:null,score:(16-n.none)/16}
}
async function nodeLabel(f,x,y){
 const w=f.width,h=Y(f,1)-Y(f,0),c=lineCrop(f,[x-.065*w,y+(TT.label-.0125)*h,.13*w,.025*h],'inner',3);if(!c)return null;
 const t=(await recognizeLine(c,'Max0123456789/')).replace(/\s/g,'');
 const m=/([0-5])\/5/.exec(t)||/^([0-5])\/?5$/.exec(t);if(m)return +m[1];
 // "1" is thin and often dropped ("/5" or "5"): three shapes with a narrow first one is "1/5"
 const g=glyphs(c);if(g.length===3&&g[0].narrow&&g[1].narrow&&!/[Max]/i.test(t))return 1;
 if(/[Max]/i.test(t))return 'max';
 return null
}
// Connected dark shapes of a binarised crop, left to right (bounding boxes).
function glyphs(c){
 const W=c.width,H=c.height,p=ctx(c).getImageData(0,0,W,H).data,seen=new Uint8Array(W*H),out=[];
 for(let i=0;i<W*H;i++){if(seen[i]||p[4*i]>128)continue;let x0=W,x1=0,y0=H,y1=0,n=0;const st=[i];seen[i]=1;
  while(st.length){const k=st.pop(),X=k%W,Y=(k-X)/W;n++;if(X<x0)x0=X;if(X>x1)x1=X;if(Y<y0)y0=Y;if(Y>y1)y1=Y;
   for(const m of [X>0?k-1:-1,X<W-1?k+1:-1,Y>0?k-W:-1,Y<H-1?k+W:-1])if(m>=0&&!seen[m]&&p[4*m]<=128){seen[m]=1;st.push(m)}}
  if(n>20)out.push({x0,x1,y0,y1,n,narrow:(x1-x0+1)/(y1-y0+1)<.62})}
 return out.sort((a,b)=>a.x0-b.x0)
}
async function techPotions(f){
 const c=lineCrop(f,[.068*f.width,Y(f,.186),.085*f.width,Y(f,.214)-Y(f,.186)],'inner',3);if(!c)return null;
 const m=/(\d+(?:\.\d+)?)\s*([km]?)/i.exec(await recognizeLine(c,'0123456789.km'));return m?Math.round(+m[1]*({'':1,k:1e3,m:1e6})[m[2].toLowerCase()]):null
}
// Read one branch (the branch page must be open). Returns levels (null where not read).
async function techScanBranch(b,opts={}){
 const rows=techRows(b),names=trees[b].names,out=Array(trees[b].nodes.length).fill(null),done=new Set();
 const hash=f=>regionHash(f,0,Y(f,TT.top),f.width,Y(f,TT.bottom)-Y(f,TT.top));
 for(let i=0;i<10;i++){const f=await freshFrame(),h0=hash(f);await tDrag(f,.35,.65);const g=await settle('tech');if(sameFrame(h0,hash(g)))break}// to the top
 let f=await settle('tech'),scrolled=opts.scrolled||0,fix=0,ratio=scrollRatio.tech||1.2;
 const P=()=>Y(f,TT.row0+TT.pitch)-Y(f,TT.row0),rowY=r=>Y(f,TT.row0)+r*P()-scrolled+fix;
 const visible=r=>rowY(r)>Y(f,TT.top)+.045*f.width&&rowY(r)+(TT.label+.014)*(Y(f,1)-Y(f,0))<Y(f,TT.bottom);
 // small correction so the expected circles sit on the real ones
 // small correction so the expected circles sit on the real ones; also tries whole rows (k) in case a scroll was
 // measured a row wrong: a row with one node has it in the middle, a row with two has them left and right
 const snap=(rowsToo)=>{let best=0,bs=-1e9;const p=P(),all=[...new Set([...TT.cols[0],...TT.cols[1]])];
  for(const k of rowsToo?[0,-1,1,-2,2]:[0])for(let d=-Math.round(.35*p);d<=Math.round(.35*p);d+=2){let sc=0,n=0;const dd=d+k*p;
   rows.forEach((row,r)=>{const y=rowY(r)+dd;if(y<Y(f,TT.top)+.045*f.width||y>Y(f,TT.bottom)-.045*f.width)return;const want=TT.cols[row.length-1];
    for(const cx of all){const v=nodeFill(f,cx*f.width,y).score;sc+=want.includes(cx)?v:-v;n++}});
   if(n&&sc/n>bs+1e-9){bs=sc/n;best=dd}}
  fix+=best;return bs};
 snap(!!opts.rowsToo);
 for(let page=0;page<40&&done.size<rows.length;page++){
  for(let r=0;r<rows.length;r++){if(done.has(r)||!visible(r))continue;
   const y=rowY(r);
   for(const [k,ix] of rows[r].entries()){const x=TT.cols[rows[r].length-1][k]*f.width,{fill}=nodeFill(f,x,y),lab=await nodeLabel(f,x,y),max=names[trees[b].nodes[ix][0]]==='Auto Forge'?1:5;
    out[ix]=lab==='max'?max:typeof lab==='number'?Math.min(lab,max):fill==='green'?max:fill==='white'?0:null;
    if(fill==='green'&&out[ix]!==null&&out[ix]<max&&lab!=='max')out[ix]=max}// green is always finished
   done.add(r)}
  tStatus(branches[b]+': '+done.size+'/'+rows.length+' rader lest');
  if(done.size>=rows.length)break;
  const before=f;await tDrag(before,.64,.44);
  const after=await settle('tech'),drag=Y(before,.64)-Y(before,.44),sh=regionShift(before,after,TT.top,TT.bottom,.3,.7,drag*ratio);
  debugLog({when:new Date().toISOString(),kind:'tech',step:'scroll',branch:b,drag:Math.round(drag),moved:sh.px,rows:done.size});
  if(sh.px<before.height*.01)break;// bottom of the branch
  ratio=scrollRatio.tech=Math.min(1.6,Math.max(.7,sh.px/drag));
  f=after;scrolled+=sh.px;snap(true);
 }
 return {levels:out,rows:rows.length,read:done.size}
}
async function openTech(){
 let f=await freshFrame();if(f&&!layoutOk(f))throw new Error(WIDE_MSG);if(isTechOverview(f))return;
 if(isTechBranch(f)){await tClick(pt(TT.back.x*f.width,Y(f,TT.back.y),f),'Tilbake');if(await waitFor(isTechOverview,4000))return;f=await freshFrame()}
 if(homeControls(f)){await tClick(pt(f.width*.5,Y(f,.786),f),'Pets-menyen');await waitFor(g=>redCircle(g,.786),7000);f=await freshFrame()}
 if(redCircle(f,.786)){await tClick(pt(TT.sub.x*f.width,Y(f,TT.sub.y),f),'Tech Tree-fanen');if(await waitFor(isTechOverview,6000))return}
 debugLog({when:new Date().toISOString(),kind:'tech',step:'åpne',...screenInfo(await freshFrame())});throw new Error('Tech Tree åpnet seg ikke (se Debug)')
}
async function techRun(){
 if(team.running)return;
 if(auto.dry){txt('techstate','Krever «Ekte klikk». Huk av og slå automatikken på igjen.');return}
 team.running=true;team.kind='tech';
 try{
  tStatus('åpner Tech Tree');await openTech();
  let f=await freshFrame();const pot=await techPotions(f);
  const got={};
  for(const c of TT.cards){
   f=await freshFrame();await tClick(pt(c.x*f.width,Y(f,TT.cardY),f),branches[c.b]);
   if(!(await waitFor(isTechBranch,6000)))throw new Error(branches[c.b]+' åpnet seg ikke');
   got[c.b]=await techScanBranch(c.b);
   f=await freshFrame();await tClick(pt(TT.back.x*f.width,Y(f,TT.back.y),f),'Tilbake');
   if(!(await waitFor(isTechOverview,5000)))throw new Error('kom ikke tilbake til Tech Tree');
  }
  f=await freshFrame();const x=redCircle(f,.786);if(x){await tClick(pt(x.x,x.y,f),'Lukk');await waitFor(homeControls,4000)}
  // apply what was read; a node that could not be read keeps its old level
  record();const t=data.tech,changes=[];let unread=0;
  for(const b of [0,1,2]){const r=got[b];if(!r)continue;
   r.levels.forEach((v,i)=>{if(v===null){unread++;return}if(t.levels[b][i]!==v){changes.push(trees[b].names[trees[b].nodes[i][0]]+' '+numerals[trees[b].nodes[i][2]]+': '+t.levels[b][i]+' → '+v);t.levels[b][i]=v}});
   if(r.read>=r.rows*.9)t.known[b]=true}
  if(pot)t.balance=pot;
  data.egg.bonus=totalEffect(1,14);data.mount.price=Math.round(50*(1+totalEffect(2,18)/100));
  logChange('tech','Tech Tree lest fra spillet: '+changes.length+' endringer'+(unread?' · '+unread+' noder ulest':'')+(pot?' · '+fmt(pot)+' potions':''));
  save();research();tech();profile();
  const first=document.querySelector('#road .stepLink b')?.textContent||'';
  tStatus('Lest: '+[0,2,1].map(b=>branches[b]+' '+(got[b]?got[b].read+'/'+got[b].rows:'–')).join(' · ')+(pot?' · '+fmt(pot)+' potions':'')+'. '+(changes.length?changes.length+' nivåer oppdatert':'Ingen endringer')+(unread?', '+unread+' noder ulest (beholdt gamle tall)':'')+'.'+(first?' Neste anbefalt: '+first:''));
  $('techchanges').innerHTML=changes.length?'<details><summary>'+changes.length+' endringer</summary>'+changes.map(c=>'<div class="minirow"><span>'+esc(c)+'</span></div>').join('')+'</details>':'';
 }catch(err){const m=String(err.message||err);tStatus('stoppet: '+m);if(m!=='stopp'){try{const f=await freshFrame();if(isTechBranch(f))await tClick(pt(TT.back.x*f.width,Y(f,TT.back.y),f),'Tilbake')}catch{}}}
 finally{team.running=false;team.kind=null}
}
// One full team check. Returns a short summary.
// Inventory follows a swap done in the game: on goes into the slot, off goes back to the collection.
function commitSwap(kind,off,on,why){
 let slot=kind==='mount'?8:off?data.gear.findIndex(z=>z&&z.id===off.id):-1;
 if(slot<0)slot=[9,10,11].find(i=>!data.gear[i])??9;
 record();const j=data.pool.findIndex(z=>z.id===on.id);if(j>=0)data.pool.splice(j,1);
 const cur=data.gear[slot];if(cur&&cur.id!==on.id&&!data.pool.some(z=>z.id===cur.id))data.pool.push({...cur});
 apply(slot,{...on},data.opt.kind,why)
}
// Swap from a card that is open on the Pets or Mount tab, when it says BYTT and automation is on.
// Mount: press Equip on the open card. Pet: close it, Remove the pet it replaces, then Equip this one.
async function companionAct(z,r,panel,finger){
 const kind=page===4?'mount':page===2?'pet':null;
 if(!kind||!auto.on||autoBusy||team.running||!stream||busy||editing)return;
 if(r.verdict!=='BYTT'||!r.best||z.kind!==kind||z.conf!=null&&z.conf<.6||!z.level)return;
 if(auto.dry){txt(kind+'state','Tørrkjøring: ville byttet til '+z.name+' '+lvTxt(z)+'. Huk av «Ekte klikk» for å bytte.');return}
 const off=r.best.incumbent||null;
 autoBusy=true;locked=true;team.running=true;team.kind=kind;swapsThisRun=0;
 try{
  if(!z.id)z.id=upsertCard(z);
  const on=Inv.find(data,z.id)?.item||z;
  const wait=pauseMs();tStatus('bytter '+(off?off.name+' '+lvTxt(off)+' → ':'')+on.name+' '+lvTxt(on)+' om '+(wait/1000).toFixed(1)+' s …');
  await sleep(wait);
  const f=await freshFrame(),b=f&&cardButtons(f);
  // the same card must still be open, and not already equipped
  if(!b||!sameFrame(finger,fingerprint([cropAnimal(f,panel,500)]))){tStatus('kortet endret seg, ingen klikk');return}
  if(b.right.kind!=='equip'){tStatus(on.name+' er allerede på');return}
  if(kind==='mount'||!off){
   await tClick(pt(b.right.x,b.right.y,f),'Equip');
   if(!(await waitFor(g=>{const c=cardButtons(g);return c&&c.right.kind==='remove'},3000)))throw new Error('Equip ble ikke bekreftet');
  }else{
   if(b.close)await tClick(pt(b.close.x,b.close.y,f),'Lukk kort');
   if(!(await waitFor(isPetsPage,3000)))throw new Error('kom ikke tilbake til Pets-listen');
   tStatus('tar av '+off.name+' '+lvTxt(off));await pressOnCard('pet',off,'remove');
   tStatus('tar på '+on.name+' '+lvTxt(on));await pressOnCard('pet',on,'equip');
  }
  commitSwap(kind,off,on,'automatisk bytte fra åpent kort');
  logChange('auto',(kind==='mount'?'Mount':'Pet')+': byttet '+(off?off.name+' '+lvTxt(off)+' → ':'')+on.name+' '+lvTxt(on));
  tStatus('byttet til '+on.name+' '+lvTxt(on)+(off?' (tok av '+off.name+')':''));profile();invView();equipView();save();
 }catch(err){const m=String(err.message||err);tStatus('bytte stoppet: '+m);if(m!=='stopp')setAuto(false,'Bytte stoppet: '+m+'. Sjekk spillet og slå automatikken på igjen.')}
 finally{autoBusy=false;locked=false;team.running=false;team.kind=null;last=null}
}
async function teamRun(kinds=['pet','mount'],mode='optimize'){
 if(team.running)return;swapsThisRun=0;
 if(auto.dry){tStatus('krever «Ekte klikk». Huk av og slå automatikken på igjen.');return}team.running=true;const msgs=[];
 try{
  for(const kind of kinds){
   team.kind=kind;tStatus('åpner '+(kind==='pet'?'Pets':'Mounts'));await openPage(kind);
   const {found,rarities}=mode==='sync'?await scanEquipped(kind):await scanKind(kind);
   reconcileEquipped(kind,found);scanList(kind,found);
   if(mode==='sync'){msgs.push((kind==='pet'?'Pets':'Mount')+': '+found.filter(c=>c.equippedInGame).map(c=>c.name+' '+lvTxt(c)).join(', '));profile();equipView();await closePage(kind);continue}
   const plan=E.planTeam(data.gear,data.pool,withMeta(data.opt),kind==='pet'?{petRarities:rarities,mountRarities:[]}:{petRarities:[],mountRarities:rarities});
   const pairs=kind==='pet'?plan.addPets.map((a,i)=>[plan.removePets[i],a]):plan.mount?[[plan.mount.from,plan.mount.to]]:[];
   const takeOff=kind==='pet';// a mount has one slot: Equip replaces it
   if(!pairs.length){msgs.push((kind==='pet'?'Pets':'Mount')+': beste lag er allerede på ('+found.length+' lest)');await closePage(kind);continue}
   for(const [off,on] of pairs){
    if(off&&takeOff){tStatus('tar av '+off.name+' '+lvTxt(off));await pressOnCard(kind,off,'remove')}
    tStatus('tar på '+on.name+' '+lvTxt(on));await pressOnCard(kind,on,'equip');
    commitSwap(kind,off,on,'automatisk lagbytte');
   }
   msgs.push((kind==='pet'?'Pets':'Mount')+': byttet til '+pairs.map(p=>p[1].name+' '+lvTxt(p[1])).join(', ')+' ('+pct(plan.gain)+(plan.meta!=null?', nå '+pct(plan.now)+', i meta-bygget '+pct(plan.meta):'')+')');
   profile();invView();await closePage(kind);
  }
  tStatus(msgs.join(' · '));upgradeView();logChange('auto',(mode==='sync'?'Utstyrt lest: ':'Lagsjekk: ')+msgs.join(' · '));
 }catch(err){const m=String(err.message||err);tStatus('stoppet: '+m);if(m!=='stopp'){try{await closePage('pet')}catch{}setAuto(false,'Lagsjekk stoppet: '+m+'. Sjekk spillet og slå automatikken på igjen.')}}
 finally{team.running=false;team.kind=null;save();equipView()}
}
function setAuto(on,msg){
 auto.on=on;$('autoon').checked=on;if(on){last=null;if(lastCall)lastCall.done=false}txt('autostate',msg||(on?(auto.dry?'På · tørrkjøring':'På · klikker Equip/Sell'):'Av'));
 $('autostate').className=on&&!auto.dry?'up':'gold';
}
async function runNow(kinds,mode,stateId){
 if(!auto.on){txt(stateId,'Slå på «Automatikk på» i Klikk-hjelper først (med «Ekte klikk»).');return}
 if(auto.dry){txt(stateId,'Krever «Ekte klikk». Huk av og slå automatikken av og på.');return}
 if(auto.loop&&mode==='optimize'){for(const k of kinds)team[k].force=true;txt(stateId,'Kjøres før neste forge-runde.');return}
 if(autoBusy){txt(stateId,'Venter på at forrige handling blir ferdig. Prøv igjen om litt.');return}
 autoBusy=true;locked=true;try{await teamRun(kinds,mode)}finally{autoBusy=false;locked=false;last=null}
}
$('petnow').onclick=()=>runNow(['pet'],'optimize','petstate');
$('mountnow').onclick=()=>runNow(['mount'],'optimize','mountstate');
$('syncequip').onclick=()=>runNow(['pet','mount'],'sync','syncstate');
$('technow').onclick=async()=>{
 if(!auto.on){txt('techstate','Slå på «Automatikk på» i Klikk-hjelper først (med «Ekte klikk»).');return}
 if(autoBusy||team.running){txt('techstate','Venter på at forrige handling blir ferdig. Prøv igjen om litt.');return}
 autoBusy=true;locked=true;try{await techRun()}finally{autoBusy=false;locked=false;last=null}
};
function readTeamSettings(){for(const k of ['pet','mount']){team[k].on=$(k+'auto').checked;team[k].every=Math.max(1,Math.round(num($(k+'every').value)||10))}}
for(const k of ['pet','mount']){$(k+'auto').onchange=$(k+'every').onchange=()=>{readTeamSettings();saveAutoSettings()}}
$('autoloop').onchange=()=>{auto.loop=$('autoloop').checked;saveAutoSettings();txt('loopstate',auto.loop?(auto.on?'På.':'Slå på «Automatikk på» i Klikk-hjelper.'):'Av.')};
$('autowait').onchange=()=>{auto.waitFull=Math.round(1000*Math.min(60,Math.max(3,num($('autowait').value)||8)));saveAutoSettings()};
function saveAutoSettings(){try{localStorage.setItem('forge.auto',JSON.stringify({token:$('autotoken').value.trim(),delay:auto.delay,delayMax:auto.delayMax,max:auto.max,wait:auto.waitFull,live:$('autolive').checked,loop:$('autoloop').checked,pet:{on:team.pet.on,every:team.pet.every},mount:{on:team.mount.on,every:team.mount.every}}))}catch{}}
$('autolive').onchange=()=>{if(auto.on){$('autoon').checked=false;setAuto(false,'Innstilling endret. Slå automatikken på igjen.')}};
$('autoon').onchange=async()=>{if($('autoon').checked&&(!data.meta||Date.now()-(data.meta.fetched||0)>864e5))setTimeout(()=>refreshMeta(true),1500);
 if(!$('autoon').checked){setAuto(false);return}
 auto.token=$('autotoken').value.trim();auto.dry=!$('autolive').checked;auto.loop=$('autoloop').checked;readTeamSettings();team.rounds=0;team.ranAt={};auto.waitFull=Math.round(1000*Math.min(60,Math.max(3,num($('autowait').value)||8)));Object.assign(loop,{lastAuto:0,lastStart:0,lastStack:0,stackHash:null,emptyAutos:0});auto.delay=Math.round(1000*Math.min(10,Math.max(.3,num($('autodelay').value)||.7)));auto.delayMax=Math.max(auto.delay,Math.round(1000*Math.min(10,num($('autodelaymax').value)||1.2)));auto.max=Math.round(Math.min(5000,Math.max(1,num($('automax').value)||300)));auto.count=0;
 saveAutoSettings();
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
// Picture of a card that could not be read, shown under Debug (newest first, at most 6).
function debugImage(f,r){try{const el=$('debugimgs');if(!el||!f)return;const w=f.width,h=f.height,box=r?[Math.max(0,(r[0]-.35*r[2])*w),Math.max(0,r[1]*h-.35*r[2]*w),Math.min(w,1.5*r[2]*w),Math.min(h,.75*r[2]*w)]:[0,0,w,h];
 const c=canvas(Math.round(box[2]),Math.round(box[3]));ctx(c).drawImage(f,box[0],box[1],box[2],box[3],0,0,c.width,c.height);
 const img=document.createElement('img');img.src=c.toDataURL('image/png');img.title=new Date().toLocaleTimeString('nb-NO');img.style.cssText='max-width:240px;margin:4px;border:1px solid #444';el.prepend(img);while(el.children.length>6)el.lastChild.remove()}catch{}}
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
const powerTxt=p=>{const u=[[1e15,'q'],[1e12,'t'],[1e9,'b'],[1e6,'m'],[1e3,'k']].find(([v])=>p>=v);return u?fmt(p/u[0],1)+u[1]:fmt(p)};
// What to level first among the equipped pets (gain per pet XP) and the mount (gain per level), meta-mixed with
// the Meta profile. Shows the first pick and how the next 10 levels are best spread.
function upgradeView(){
 let p;try{p=E.upgradePlan(data.gear,withMeta(data.opt),{steps:10})}catch(e){console.error(e);return}
 const L=GD.STAT_LABELS,C=GD.STAT_CAPS;
 // Same pet twice or three times: name each by its strongest substats (relative to max roll) so you can find it in the game.
 const tag=i=>{const it=data.gear[i]||{},same=[9,10,11].filter(j=>j!==i&&data.gear[j]&&data.gear[j].name===it.name).length;
  if(!same)return '';const st=Object.entries(it.stats||{}).filter(([k,v])=>v>0&&C[k]).sort((x,y)=>y[1]/C[y[0]]-x[1]/C[x[0]]).slice(0,2);
  return st.length?' ('+st.map(([k,v])=>esc(L[k]||k)+' '+fmt(v)+' %').join(', ')+')':''};
 const nm=i=>esc((data.gear[i]||{}).name||'?')+tag(i);
 const spread=steps=>{const by={};for(const s of steps){by[s.slot]=by[s.slot]||{slot:s.slot,from:s.from,to:s.to};by[s.slot].to=s.to}
  return Object.values(by).map(x=>nm(x.slot)+' Lv '+x.from+' → '+x.to).join(' · ')};
 const row=(i,label)=>{const it=data.gear[i],r=p.now[i];return it&&r?'<div class="minirow"><span>'+nm(i)+' '+lvTxt(it)+'</span><b class="'+sign(r.gain)+'">'+pct(r.gain)+' per level'+(label?' · '+label(r):'')+'</b></div>':''};
 const first=p.pet[0]&&p.pet[0].slot,pets=[9,10,11].filter(i=>p.now[i]).sort((a,b)=>(b===first)-(a===first)||p.now[b].perCost-p.now[a].perCost);
 let head='';
 if(p.pet[0]){
  if(p.tie.length){const k=p.now[first].keep;
   head='<p>'+(p.tie.length+1)+' av petsene gir like mye per level'+([first,...p.tie].every(i=>data.gear[i].name===data.gear[first].name)?' (samme pet på samme level: et level gir bare mer Damage og Health, substatsene blir ikke bedre)':'')+
    '. Start med den laget trenger mest: <b>'+nm(first)+'</b>'+(k>0?'. Uten den faller samlet score med '+fmt(k*100)+' %, mer enn for de andre':'')+
    '. Det er også den du sist ville byttet ut. XP-en går ikke tapt: slår du den inn i en ny pet senere, følger XP-en med.</p>'}
  else head='<p><b>'+nm(first)+'</b> gir mest per XP akkurat nå.</p>';
  head+='<p>Beste fordeling av de neste '+p.pet.length+' levelene: '+spread(p.pet)+'.</p>'}
 const guess=pets.some(i=>data.gear[i].levelInferred)?' * = level gjettet ut fra tallene på kortet; rett det i Utstyrt-fanen hvis det er feil.':'';
 $('petupgrade').innerHTML=pets.length?'<h3>Oppgrader først</h3>'+head+pets.map(i=>row(i,r=>unit(r.cost)+' XP')).join('')+'<p class="small">Gevinst i samlet score'+(metaOn()?' (blandet med meta-bygget)':'')+' for ett level til, og XP til neste level. Pets får XP bare ved å slå sammen pets og egg. Vekst ×1,01 per level; XP-tabellen er fra forgemaster.pro. Rarity teller mer enn level: en ny pet av høyere rarity slår som regel en maks-levlet pet av rariteten under.'+guess+'</p>':'';
 $('mountupgrade').innerHTML=p.now[8]?'<h3>Oppgradering</h3>'+row(8,r=>unit(r.cost)+' XP')+'<p class="small">Mounts får XP bare ved å slå sammen andre mounts. Vekst ×1,006 per level, mens XP-prisen stiger 3,3 % per level, så hvert level gir stadig mindre per XP. Over level 85–90 lønner det seg lite. Bruk mountet med høyest rarity og slå resten inn i det.</p>':''
}
// Fairy: the one you have on goes into every evaluation (o.fairy); the advice compares the three at your level.
function fairyView(){
 const f=data.opt.fairy||{};$('fairy').value=f.name||'';$('fairylevel').value=f.level||1;$('fairylevel').disabled=!f.name;
 const lv=f.level||20,rows=['Tira','Lora','Mira'].map(n=>({n,r:E.fairyGain?E.fairyGain(data.gear,{...data.opt,fairy:f.name?f:null},n,f.name?lv:20):null}));
 const best=rows.filter(x=>x.r).sort((a,b)=>b.r.total-a.r.total)[0],top=metaNow(),topF=(GD.META_SNAPSHOT.players.find(p=>p.s===top.players[0])||{}).f;
 $('fairyadvice').innerHTML=rows.map(x=>'<div class="minirow"><span>'+x.n+' · '+esc(GD.FAIRIES[x.n].text)+(x.r&&x.r.bonus?' (+'+fmt(x.r.bonus)+' %)':'')+'</span><b class="'+(x.r?sign(x.r.total):'')+'">'+(x.r?pct(x.r.total):'–')+'</b></div>').join('')+
  '<p class="small">Endring i samlet score mot '+(f.name?f.name+' Lv '+(f.level||1):'ingen fairy')+', på '+(f.name?'samme level':'Lv 20')+'. '+(best&&best.r.total>.001?'Best for deg: <b>'+best.n+'</b>. ':'')+(topF?'#1-spilleren bruker '+esc(topF[0])+' Lv '+topF[1]+'. ':'')+'Mira gir bare mindre skade fra fiendens crit og regnes ikke med.</p>'
}
$('fairy').onchange=()=>{record();const n=$('fairy').value;data.opt.fairy=n?{name:n,level:Math.max(1,Math.min(20,+$('fairylevel').value||1))}:null;logChange('settings','Fairy: '+(n||'ingen'));save();fairyView();recompute()};
$('fairylevel').onchange=()=>{if(!data.opt.fairy)return;record();data.opt.fairy={...data.opt.fairy,level:Math.max(1,Math.min(20,+$('fairylevel').value||1))};save();fairyView();recompute()};
function metaView(){
 const m=metaNow(),L=GD.STAT_LABELS,top=Object.entries(m.target).sort((a,b)=>b[1]-a[1]).map(([k,v])=>esc(L[k]||k)+' '+fmt(v)+' %').join(' · ');
 $('metainfo').innerHTML='<b>Mål: #1-spilleren ('+(data.opt.kind==='ra'?'ranged':'melee')+(m.players.length?', server '+m.players[0]+', forge level '+(m.fl??'?')+', Power '+powerTxt(m.power[0]):'')+'):</b> '+top+(m.fairy?'<br><span class="small">#1 bruker fairyen '+esc(m.fairy.name)+' Lv '+m.fairy.level+(m.fairy.name==='Tira'?'. Skaden Tira gir, er trukket fra målet.':'.')+'</span>':'')+'<br><span class="small">Kilde: forgemaster.pro, #1 på hver server · '+esc(m.date)+(data.meta?'':' (innebygd)')+' · '+(metaOn()?'i bruk':'velg profilen «Meta (topspillere)» øverst for å bruke den')+'</span>';
 const L2=GD.STAT_LABELS;$('autofilter').checked=data.opt.autoFilter!==false;$('filterwant').innerHTML='Filteret blir: '+autoFilterWant().map(k=>esc(L2[k]||k)).join(', ')+'. Resten hukes av.';
 $('metamix').value=data.opt.metaMix??75;txt('metamixout',(data.opt.metaMix??75)+' %')
}
async function refreshMeta(quiet){
 if(!auto.token){if(!quiet)txt('metastate','Lim inn nøkkelen fra hjelperen først (Klikk-hjelper).');return}
 try{txt('metastate','Henter fra forgemaster.pro …');const r=await helper('/meta');
  if(!r.ok||!r.players||!r.players.length)throw new Error(r.error||'ingen data');
  data.meta={source:r.source,date:r.date,players:r.players,fetched:Date.now()};save();metaCacheKey=null;metaView();recompute();
  txt('metastate','Oppdatert: '+r.players.length+' bygg fra '+r.date+'.')}
 catch(e){txt('metastate',(quiet?'':'')+'Kunne ikke hente ny meta ('+(e.message||e)+'). Bruker '+(data.meta?'sist hentede':'den innebygde')+' listen. Krever at hjelperen er startet på nytt etter oppdateringen.')}
}
function syncProfile(){$('profile').value=data.opt.profile||'balanced';$('customAttack').value=data.opt.customAttack??60;$('customWrap').hidden=data.opt.profile!=='custom';txt('customOut',(data.opt.customAttack??60)+' % skade')}
$('profile').onchange=()=>{record();data.opt.profile=$('profile').value;logChange('settings','Profil: '+E.PROFILES[data.opt.profile].label);syncProfile();metaView();recompute()};
$('metamix').oninput=()=>{data.opt.metaMix=Math.max(0,Math.min(100,+$('metamix').value||0));txt('metamixout',data.opt.metaMix+' %');save();recompute()};
$('metanow').onclick=()=>refreshMeta(false);
$('autofilter').onchange=()=>{data.opt.autoFilter=$('autofilter').checked;loop.filterKey=null;save();metaView()};
$('customAttack').oninput=()=>txt('customOut',$('customAttack').value+' % skade');
$('customAttack').onchange=()=>{data.opt.customAttack=+$('customAttack').value;recompute()};
window.addEventListener('pagehide',stop);
if(window.speechSynthesis)speechSynthesis.getVoices();
syncProfile();metaView();fairyView();profile();renderPage();clearPair('Velg spillvinduet og vis et kort: forge-sammenligning, pet eller mount.');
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
