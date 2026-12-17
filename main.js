const $=id=>document.getElementById(id);
let worker;
async function recognize(canvas){
 if(!worker){
  const bytes=b=>Uint8Array.from(atob(b),c=>c.charCodeAt(0));
  const src=URL.createObjectURL(new Blob([bytes('WORKER_HERE')],{type:'text/javascript'}));
  worker=await Tesseract.createWorker('eng',1,{workerPath:src,workerBlobURL:false,cacheMethod:'none',gzip:false});
  URL.revokeObjectURL(src);
  await worker.setParameters({tessedit_pageseg_mode:'6'});
 }
 return (await worker.recognize(canvas)).data.text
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
const labels={cc:'Critical Chance',cd:'Critical Damage',as:'Attack Speed',dc:'Double Chance',me:'Melee Damage',ra:'Ranged Damage',d:'Damage',h:'Health',ls:'Lifesteal',bl:'Block Chance',rg:'Health Regen',sd:'Skill Damage',sc:'Skill Cooldown'};
const caps={cc:12,cd:80,as:40,dc:20,me:50,ra:15,d:15,h:15,ls:20,bl:5,rg:4,sd:30,sc:7};
const slots=['Hode','Rustning','Hansker','Hals','Ring','Våpen','Støvler','Belte','Mount','Pet 1','Pet 2','Pet 3'];
const seed=[
 ['Feather Hat',0,36400,{cd:45.6,h:5.13}],['ArmorSkirt',0,43600,{cd:47.9,as:34.6}],
 ['Gauntlet',1190,0,{cc:6.31,me:49.5}],['Treasure Key',4890,0,{cd:78.6,d:11.6}],['Emerald',9930,0,{ls:17.7,cd:52.8}],
 ['Rapier',15500,0,{d:6.62,cc:9.48}],['Leather Boots',0,54300,{ls:9.25,me:20}],['Harness',0,40700,{me:40.4,dc:7.79}],
 ['Droid',3920000,31300000,{as:9.39,cc:10.5}],['Enchanted Elk',855000,6960000,{ls:19.6,dc:14.8}],
 ['Spectral Tiger',2730000,7420000,{h:11.8,me:38.6}],['Genie',912000,22200000,{cd:32.2,as:32.3}]
].map(([name,d,h,stats])=>({name,d,h,stats}));
const boots={name:'Riding Boots',d:0,h:99600,stats:{cc:6.33,bl:1.4}};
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
const signature=a=>a?JSON.stringify([a.d,a.h,Object.entries(a.stats).filter(([,v])=>v>0).sort()]):'';
const match=(a,b)=>signature(a)===signature(b);
function stats(gear){
 let r=Object.fromEntries(Object.keys(labels).map(k=>[k,0]));
 for(let a of gear) for(let [k,v] of Object.entries(a.stats))r[k]+=v;
 return r;
}
function speed(v){return (Math.floor(15/(1+v/100)+1e-8)+2)/10}
const chance=v=>Math.min(1,Math.max(0,v/100));
const fmt=(v,n=2)=>Number(v).toLocaleString('nb-NO',{maximumFractionDigits:n});
const pct=v=>v===Infinity?'Ny heling':(v>1e-7?'+':'')+fmt(Math.abs(v)<1e-7?0:100*v)+' %';
const unit=v=>v>=1e9?fmt(v/1e9,3)+'b':v>=1e6?fmt(v/1e6,3)+'m':v>=1000?fmt(v/1e3,3)+'k':fmt(v);
const sign=v=>v>1e-6?'up':v< -1e-6?'down':'';
const odds=[[100,0,0,0,0,0],[99.5,0.5,0,0,0,0],[99,1,0,0,0,0],[98,2,0,0,0,0],[95,5,0,0,0,0],[90,10,0,0,0,0],[79.664,20,0.336,0,0,0],[77.64,21.8,0.56,0,0,0],[75.305,23.762,0.933,0,0,0],[72.544,25.901,1.555,0,0,0],[69.176,28.232,2.592,0,0,0],[64.908,30.772,4.32,0,0,0],[59.258,33.542,7.2,0,0,0],[51.439,36.561,12,0,0,0],[40.149,39.851,20,0,0,0],[35.862,43.438,20.7,0,0,0],[31.228,47.347,21.425,0,0,0],[26.217,51.609,22.174,0,0,0],[20.796,56.253,22.95,0,0,0],[15,61.246,23.754,0,0,0],[15,60.415,24.585,0,0,0],[15,59.554,25.446,0,0,0],[15,58.664,26.336,0,0,0],[15,57.742,27.258,0,0,0],[15,56.788,28.212,0,0,0],[15,55.801,29.199,0,0,0],[15,54.779,30.221,0,0,0],[15,53.648,31.279,0.073,0,0],[15,52.505,32.374,0.121,0,0],[15,51.291,33.507,0.202,0,0],[15,49.984,34.68,0.336,0,0],[15,48.547,35.894,0.56,0,0],[15,46.917,37.15,0.933,0,0],[15,44.995,38.45,1.555,0,0],[15,42.612,39.796,2.592,0,0],[15,39.491,41.189,4.32,0,0],[15,35.17,42.63,7.2,0,0],[15,28.878,44.122,12,0,0],[15,19.333,45.667,20,0,0],[15,15,49.5,20.5,0,0],[15,15,48.988,21.013,0,0],[15,15,48.462,21.538,0,0],[15,15,47.924,22.076,0,0],[15,15,47.372,22.628,0,0],[15,15,46.806,23.194,0,0],[15,15,46.154,23.774,0.073,0],[15,15,45.511,24.368,0.121,0],[15,15,44.821,24.977,0.202,0],[15,15,44.062,25.602,0.336,0],[15,15,43.198,26.242,0.56,0],[15,15,42.169,26.898,0.933,0],[15,15,40.875,27.57,1.555,0],[15,15,39.149,28.259,2.592,0],[15,15,36.714,28.966,4.32,0],[15,15,33.11,29.69,7.2,0],[15,15,27.568,30.432,12,0],[15,15,18.807,31.193,20,0],[15,15,15,34.84,20.16,0],[15,15,15,34.679,20.321,0],[15,15,15,34.516,20.484,0],[15,15,15,34.352,20.648,0],[15,15,15,34.187,20.813,0],[15,15,15,34.021,20.979,0],[15,15,15,33.853,21.147,0],[15,15,15,33.684,21.316,0],[15,15,15,33.513,21.487,0],[15,15,15,33.341,21.659,0],[15,15,15,33.168,21.832,0],[15,15,15,32.993,22.007,0],[15,15,15,32.817,22.183,0],[15,15,15,32.567,22.36,0.073],[15,15,15,32.34,22.539,0.121],[15,15,15,32.079,22.719,0.202],[15,15,15,31.763,22.901,0.336],[15,15,15,31.356,23.084,0.56],[15,15,15,30.798,23.269,0.933],[15,15,15,29.99,23.455,1.555],[15,15,15,28.765,23.643,2.592],[15,15,15,26.848,23.832,4.32],[15,15,15,23.777,24.023,7.2],[15,15,15,18.785,24.215,12],[15,15,15,15,20,20],[15,15,15,15,19.74,20.26],[15,15,15,15,19.477,20.523],[15,15,15,15,19.21,20.79],[15,15,15,15,18.94,21.06],[15,15,15,15,18.666,21.334],[15,15,15,15,18.388,21.612],[15,15,15,15,18.107,21.893],[15,15,15,15,17.823,22.177],[15,15,15,15,17.535,22.465],[15,15,15,15,17.243,22.757],[15,15,15,15,16.947,23.053],[15,15,15,15,16.647,23.353],[15,15,15,15,16.343,23.657],[15,15,15,15,16.036,23.964],[15,15,15,15,15.724,24.276],[15,15,15,15,15.409,24.591],[15,15,15,15,15.089,24.911],[15,15,15,15,15,25]],cost=[2,2,3,3,4,4,5,5,6,6,7,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,0];
const mountOdds=[[100,0,0,0,0,0],[99.99,0.01,0,0,0,0],[99.983,0.017,0,0,0,0],[99.971,0.029,0,0,0,0],[99.951,0.049,0,0,0,0],[99.916,0.084,0,0,0,0],[99.858,0.142,0,0,0,0],[99.759,0.241,0,0,0,0],[99.59,0.41,0,0,0,0],[99.302,0.698,0,0,0,0],[98.814,1.186,0,0,0,0],[97.984,2.016,0,0,0,0],[96.573,3.427,0,0,0,0],[94.174,5.826,0,0,0,0],[90.095,9.905,0,0,0,0],[83.162,16.838,0,0,0,0],[80,20,0,0,0,0],[75,25,0,0,0,0],[68.75,31.25,0,0,0,0],[60.938,39.063,0,0,0,0],[51.172,48.828,0,0,0,0],[38.892,61.035,0.073,0,0,0],[23.585,76.294,0.121,0,0,0],[15,84.798,0.202,0,0,0],[15,84.664,0.336,0,0,0],[15,84.44,0.56,0,0,0],[15,84.067,0.933,0,0,0],[15,83.445,1.555,0,0,0],[15,82.408,2.592,0,0,0],[15,80.68,4.32,0,0,0],[15,77.8,7.2,0,0,0],[15,73,12,0,0,0],[15,65,20,0,0,0],[15,61,24,0,0,0],[15,56.2,28.8,0,0,0],[15,50.44,34.56,0,0,0],[15,43.528,41.472,0,0,0],[15,35.161,49.766,0.073,0,0],[15,25.159,59.72,0.121,0,0],[15,15,69.798,0.202,0,0],[15,15,69.664,0.336,0,0],[15,15,69.44,0.56,0,0],[15,15,69.067,0.933,0,0],[15,15,68.445,1.555,0,0],[15,15,67.408,2.592,0,0],[15,15,65.68,4.32,0,0],[15,15,62.8,7.2,0,0],[15,15,58,12,0,0],[15,15,50,20,0,0],[15,15,48.5,21.5,0,0],[15,15,46.888,23.113,0,0],[15,15,45.154,24.846,0,0],[15,15,43.291,26.709,0,0],[15,15,41.287,28.713,0,0],[15,15,39.061,30.866,0.073,0],[15,15,36.698,33.181,0.121,0],[15,15,34.129,35.67,0.202,0],[15,15,31.319,38.345,0.336,0],[15,15,28.219,41.221,0.56,0],[15,15,24.755,44.312,0.933,0],[15,15,20.809,47.636,1.555,0],[15,15,15,52.408,2.592,0],[15,15,15,50.68,4.32,0],[15,15,15,47.8,7.2,0],[15,15,15,43,12,0],[15,15,15,35,20,0],[15,15,15,34.26,20.74,0],[15,15,15,33.493,21.507,0],[15,15,15,32.697,22.303,0],[15,15,15,31.872,23.128,0],[15,15,15,30.943,23.984,0.073],[15,15,15,30.008,24.872,0.121],[15,15,15,29.007,25.792,0.202],[15,15,15,27.918,26.746,0.336],[15,15,15,26.704,27.736,0.56],[15,15,15,25.305,28.762,0.933],[15,15,15,23.619,29.826,1.555],[15,15,15,21.478,30.93,2.592],[15,15,15,18.606,32.074,4.32],[15,15,15,15,32.8,7.2],[15,15,15,15,28,12],[15,15,15,15,20,20],[15,15,15,15,19.74,20.26],[15,15,15,15,19.477,20.523],[15,15,15,15,19.21,20.79],[15,15,15,15,18.94,21.06],[15,15,15,15,18.666,21.334],[15,15,15,15,18.388,21.612],[15,15,15,15,18.107,21.893],[15,15,15,15,17.823,22.177],[15,15,15,15,17.535,22.465],[15,15,15,15,17.243,22.757],[15,15,15,15,16.947,23.053],[15,15,15,15,16.647,23.353],[15,15,15,15,16.343,23.657],[15,15,15,15,16.036,23.964],[15,15,15,15,15.724,24.276],[15,15,15,15,15.409,24.591],[15,15,15,15,15.089,24.911],[15,15,15,15,15,25]], trees=[{"names":["Forge Timer","Forge Upgrade Cost","Equipment Sell Price","Hammer Thief Hammer Bonus","Hammer Thief Coin Bonus","Auto Forge","Free Forge Chance","Max Offline Time","Coin Offline Reward","Hammer Offline Reward"],"nodes":[[0,[],1],[1,[],1],[2,[0,1],1],[3,[2],1],[4,[2],1],[5,[3,4],1],[6,[5],1],[7,[6],1],[8,[7],1],[9,[7],1],[0,[8],2],[1,[9],2],[2,[10,11],2],[3,[12],2],[4,[12],2],[5,[13,14],2],[6,[15],2],[7,[16],2],[8,[17],2],[9,[17],2],[0,[18],3],[1,[19],3],[2,[20,21],3],[3,[22],3],[4,[22],3],[5,[23,24],3],[6,[25],3],[7,[26],3],[8,[27],3],[9,[27],3],[0,[28],4],[1,[29],4],[2,[30,31],4],[3,[32],4],[4,[32],4],[5,[33,34],4],[6,[35],4],[7,[36],4],[8,[37],4],[9,[37],4],[0,[38],5],[1,[39],5],[2,[40,41],5],[3,[42],5],[4,[42],5],[5,[43,44],5],[6,[45],5],[7,[46],5],[8,[47],5],[9,[47],5],[0,[48],6],[1,[49],6],[2,[50,51],6],[3,[52],6],[4,[52],6],[8,[53],6],[9,[54],6]]},{"names":["Tech Research Timer","Skill Damage Mastery","Skill Passive Damage","Skill Passive Health","Tech Node Upgrade Cost","Pet Damage Mastery","Pet Health Mastery","Skill Summon Cost","Common Egg Timer","Rare Egg Timer","Epic Egg Timer","Legendary Egg Timer","Ultimate Egg Timer","Mythic Egg Timer","Extra Egg Chance","Ghost Town Skill Ticket Bonus","Zombie Rush Tech Potion Bonus","Heroic Egg Timer","Infinite Egg Timer","Eternal Egg Timer"],"nodes":[[0,[],1],[1,[0],1],[2,[1],1],[3,[1],1],[4,[2,3],1],[5,[4],1],[6,[4],1],[7,[5,6],1],[8,[7],1],[9,[7],1],[10,[8],1],[11,[9],1],[12,[10],1],[13,[11],1],[14,[12,13],1],[15,[14],1],[16,[14],1],[0,[15,16],2],[1,[17],2],[2,[18],2],[3,[18],2],[4,[19,20],2],[5,[21],2],[6,[21],2],[7,[22,23],2],[8,[24],2],[9,[24],2],[10,[25],2],[11,[26],2],[12,[27],2],[13,[28],2],[14,[29,30],2],[15,[31],2],[16,[31],2],[0,[32,33],3],[1,[34],3],[2,[35],3],[3,[35],3],[4,[36,37],3],[5,[38],3],[6,[38],3],[7,[39,40],3],[8,[41],3],[9,[41],3],[10,[42],3],[11,[43],3],[12,[44],3],[13,[45],3],[14,[46,47],3],[15,[48],3],[16,[48],3],[0,[49,50],4],[1,[51],4],[2,[52],4],[3,[52],4],[4,[53,54],4],[5,[55],4],[6,[55],4],[7,[56,57],4],[8,[58],4],[9,[58],4],[10,[59],4],[11,[60],4],[12,[61],4],[13,[62],4],[14,[63,64],4],[15,[65],4],[16,[65],4],[0,[66,67],5],[1,[68],5],[2,[69],5],[3,[69],5],[4,[70,71],5],[5,[72],5],[6,[72],5],[7,[73,74],5],[8,[75],5],[9,[75],5],[10,[76],5],[11,[77],5],[12,[78],5],[13,[79],5],[14,[80,81],5],[15,[82],5],[16,[82],5],[1,[83,84],6],[2,[85],6],[3,[85],6],[4,[86,87],6],[5,[88],6],[6,[88],6],[7,[89,90],6],[8,[91],6],[9,[91],6],[10,[92],6],[11,[93],6],[12,[94],6],[13,[95],6],[17,[96],6],[18,[97],6],[19,[98,99],6],[15,[100],6],[16,[100],6]]},{"names":["Weapon Mastery","Helmet Mastery","Glove Mastery","Body Mastery","Necklace Mastery","Shoe Mastery","Ring Mastery","Belt Mastery","Mount Damage Mastery","Mount Health Mastery","Weapon Level Up","Helmet Level Up","Glove Level Up","Body Level Up","Necklace Level Up","Shoe Level Up","Ring Level Up","Belt Level Up","Mount Summon Cost","Extra Mount Chance"],"nodes":[[0,[],1],[1,[],1],[2,[0],1],[3,[1],1],[4,[2],1],[5,[3],1],[6,[4],1],[7,[5],1],[8,[6,7],1],[9,[8],1],[10,[9],1],[11,[9],1],[12,[10],1],[13,[11],1],[14,[12],1],[15,[13],1],[16,[14],1],[17,[15],1],[18,[16,17],1],[19,[18],1],[0,[19],2],[1,[19],2],[2,[20],2],[3,[21],2],[4,[22],2],[5,[23],2],[6,[24],2],[7,[25],2],[8,[26,27],2],[9,[28],2],[10,[29],2],[11,[29],2],[12,[30],2],[13,[31],2],[14,[32],2],[15,[33],2],[16,[34],2],[17,[35],2],[18,[36,37],2],[19,[38],2],[0,[39],3],[1,[39],3],[2,[40],3],[3,[41],3],[4,[42],3],[5,[43],3],[6,[44],3],[7,[45],3],[8,[46,47],3],[9,[48],3],[10,[49],3],[11,[49],3],[12,[50],3],[13,[51],3],[14,[52],3],[15,[53],3],[16,[54],3],[17,[55],3],[18,[56,57],3],[19,[58],3],[0,[59],4],[1,[59],4],[2,[60],4],[3,[61],4],[4,[62],4],[5,[63],4],[6,[64],4],[7,[65],4],[8,[66,67],4],[9,[68],4],[10,[69],4],[11,[69],4],[12,[70],4],[13,[71],4],[14,[72],4],[15,[73],4],[16,[74],4],[17,[75],4],[18,[76,77],4],[19,[78],4],[0,[79],5],[1,[79],5],[2,[80],5],[3,[81],5],[4,[82],5],[5,[83],5],[6,[84],5],[7,[85],5],[8,[86,87],5],[9,[88],5],[10,[89],5],[11,[89],5],[12,[90],5],[13,[91],5],[14,[92],5],[15,[93],5],[16,[94],5],[17,[95],5],[18,[96,97],5],[19,[98],5],[0,[99],6],[1,[99],6],[2,[100],6],[3,[101],6],[4,[102],6],[5,[103],6],[6,[104],6],[7,[105],6],[8,[106,107],6],[9,[108],6],[18,[109],6]]}];
const trinity={name:'Trinity',d:12700,h:0,stats:{rg:1.33,as:15.9}};
const nowOpts={kind:'me',extra:20,dmg:29e6,hp:99.9e6,weight:50,te:15,tp:12,uptime:80,usable:55,fifth:60,enemy:5,skills:[]};
const sum=(g,k)=>g.reduce((a,t)=>a+t[k],0);
const change=(b,a)=>a?b/a-1:b?Infinity:0;
function anchor(gear,o){
 const s=stats(gear);
 return {d:o.dmg/(1+s.d/100)/(1+s[o.kind]/100)-sum(gear,'d'),h:o.hp/(1+s.h/100)-sum(gear,'h')};
}
function build(gear,o,base,kind=o.kind,skills=o.skills){
 const s=stats(gear),d=Math.max(1,base.d+sum(gear,'d'))*(1+s.d/100)*(1+s[kind]/100),h=Math.max(1,base.h+sum(gear,'h'))*(1+s.h/100);
 const cc=chance(s.cc),dc=chance(s.dc),interval=speed(s.as),crit=1+cc*(s.cd+o.extra)/100,open=1-((1-cc)*(1-dc*cc))**3;
 const rate=crit*(1+dc)*(1+o.fifth/500)/interval;
 const ss=(1+s.sd/100),sd=ss*(1+s.d/100)*1e6,sh=ss*(1+s.h/100)*1e6;
 function fight(arena){
  const t=arena?o.tp:o.te,block=arena?1-o.enemy/100:1;
  let buff=0,boost=0,sk=0;
  for(const k of skills){
   const cycle=k.dur+k.cd*Math.max(.01,1-s.sc/100);
   const cycles=Math.floor(t/cycle),left=t-cycles*cycle,casts=cycles+(left>1e-8?1:0);
   const active=(cycles*k.dur+Math.min(k.dur,left))/t;
   if(k.dur&&k.hits===0)buff+=sd*k.damage*active;
   else sk+=sd*k.damage*(k.dur?k.hits*active/k.dur:casts/t);
   boost+=sh*k.life*(k.dur?active:casts);
  }
  const weapon=(d+buff)*rate*o.uptime/100*block;
  const ls=weapon*s.ls/100,rg=Math.floor(t)*h*s.rg/100/t;
  const healing=ls+rg,health=(h*(arena?6:1)+boost)/Math.max(.01,1-s.bl/100);
  const sustain=health+healing*t*o.usable/100/Math.max(.01,1-s.bl/100);
  const dps=weapon+sk,attackWeight=arena?.55:.60;
  const score=Math.pow(Math.max(1,dps),attackWeight)*Math.pow(sustain,1-attackWeight);
  return {score,dps,weapon,sk,health,sustain,healing,ls,rg}
 }
 const e=fight(false),p=fight(true),w=o.weight/100;
 return {s,d,h,e,p,interval,open,score:e.score**(1-w)*p.score**w}
}
function compare(gear,slot,item,opt,kind=opt.kind){
 const base=anchor(gear,opt),next=gear.slice();next[slot]=item;
 const a=build(gear,opt,base),b=build(next,opt,base,kind);
 return {a,b,pre:a.s,post:b.s,dps:change(b.e.dps,a.e.dps),ehp:change(b.e.health,a.e.health),heal:change(b.e.healing,a.e.healing),pve:change(b.e.score,a.e.score),pvp:change(b.p.score,a.p.score),total:change(b.score,a.score)}
}
function verdict(gain){return gain>0.000001?'BYTT':'SELG'}
function forecast(gear,opt){
 const base=anchor(gear,opt),a=build(gear,opt,base);
 return Object.keys(labels).filter(k=>!['sd','sc','ra','me'].includes(k)||k===opt.kind).map(k=>{
 const extra={d:0,h:0,stats:{[k]:caps[k]}};
 return [k,change(build(gear.concat(extra),opt,base).score,a.score)]
 }).sort((a,b)=>b[1]-a[1])
}
function* triples(all){
 for(let i=0;i<all.length-2;i++)for(let j=i+1;j<all.length-1;j++)for(let k=j+1;k<all.length;k++) yield [all[i],all[j],all[k]]
}
function optimize(g,o,pool,skills,base=anchor(g,o),kind=o.kind){
 const pets=g.slice(9).concat(pool.filter(z=>z.role==='pet')),mounts=[g[8],...pool.filter(z=>z.role==='mount')],sets=[[]];
 const best={value:-1,count:0};
 for(const mount of mounts)for(const trio of triples(pets)){
  const gear=[...g.slice(0,8),mount,...trio];
  for(const active of sets){
   const score=build(gear,o,base,kind,active);
   best.count++;
   if(score.score>best.value){best.value=score.score;best.gear=gear;best.skills=active;best.score=score}
  }
 }
 return best
}
const rarities=['Common','Rare','Epic','Legendary','Ultimate','Mythic'],hours=[.5,2,4,8,16,32],xp=[100,500,7000,150000,750000,1600000],petBase=[100,500,15000,150000,750000,1600000];
const examples=[
 {name:'Genie · Lv. 44',role:'pet',d:1390000,h:34100000,stats:{as:24.4,h:3.66}},
 {name:'Spectral Tiger · Lv. 1',role:'pet',d:2730000,h:7420000,stats:{rg:1.52,d:10.1}}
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
try{const d=JSON.parse(localStorage.getItem(key));if(d?.gear?.length===12&&d.opt.hp>0&&d.tech&&d.egg)data=d;else{const old=JSON.parse(localStorage.getItem('forge.local.v1'));if(old?.gear?.length===12){data.gear=old.gear;Object.assign(data.opt,old.opt)}}}catch{}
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
data.opt.weight=50;let manualSlot=null,unhatched=false;
let pair=null,back=null,stream=null,epoch=0,timer=null,last=null,locked=false,editing=false,mode='Eksempel fra bildet ditt',busy=false;
const txt=(id,val)=>$(id).textContent=val;
function status(s,c='up'){txt('state',s);$('state').className=c}
function save(){
 try{localStorage.setItem(key,JSON.stringify(data));txt('persist','Profil lagret lokalt i denne nettleseren.')}
 catch{txt('persist','Lagring er av. Profilen gjelder bare denne økten.')}
}
function record(){back=structuredClone(data);$('undo').disabled=false}
function apply(i,n,kind=data.opt.kind){
 const {b}=compare(data.gear,i,n,data.opt,kind);
 data.opt.dmg=b.d;data.opt.hp=b.h;data.opt.kind=kind;data.gear[i]=n;
}
function lines(a){return Object.entries(a.stats).map(([k,v])=>'+'+fmt(v)+' % '+labels[k])}
function profile(){
 const {gear,opt}=data,s=stats(gear);
 txt('kindLabel',opt.kind==='me'?'Melee':'Ranged');
 $('totals').innerHTML='<div class="split"><div class="tile"><small>Skade</small><strong>'+unit(opt.dmg)+'</strong></div><div class="tile"><small>Helse</small><strong>'+unit(opt.hp)+'</strong></div></div>'+Object.keys(labels).filter(k=>s[k]>0).map(k=>'<div class="line"><span>'+labels[k]+'</span><b>'+fmt(s[k])+' %</b></div>').join('');
 $('gearlist').replaceChildren();
 gear.forEach((a,i)=>{const b=document.createElement('button');b.textContent=slots[i]+' · '+a.name;const z=document.createElement('span');z.textContent=lines(a).join('  /  ');b.append(z);b.onclick=()=>gearEdit(i);$('gearlist').append(b)});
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
  teamNote=note('Beste lag med '+(r.total>.000001?'nytt':'nåværende')+' kort · '+lineup.map(t=>esc(t.name)+' ('+unit(t.d)+')').join(' / ')+'. Samlet råd forutsetter beste lag på hver side. Med samme lag som nå er endringen '+pct(direct)+'. Tallene nedenfor for skade og helse gjelder det aktive laget.');
 }
 const call=verdict(r.total);
 $('equip').className=call==='BYTT'?'primary':'';
 $('result').innerHTML='<div role="status" class="hero '+(call==='BYTT'?'swap':'sellhero')+'">'+call+'</div>'+
 (i===5?'<label>Nytt våpen <select id="weapon"><option value="me">Melee</option><option value="ra">Ranged</option></select></label><p>Bekreft typen før du følger rådet. Bytte mellom typene er et estimat.</p>':'')+
 '<details><summary>Vis beregning</summary>'+row('Samlet endring',pct(r.total))+teamNote+'<div class="split">'+tile(a,'I bruk')+tile(b,b.name==='Trinity'?'Trinity':'Nytt')+'</div><div class="metrics">'+[[r.dps,'PvE-skade/s'],[r.ehp,'Effektiv helse'],[r.heal,'Heling/s inkl. regen']].map(([v,n])=>'<div><small>'+n+'</small><strong class="'+sign(v)+'">'+pct(v)+'</strong></div>').join('')+'</div>'+
 '<div class="split">'+[['PvE',r.pve,r.a.e,r.b.e],['PvP',r.pvp,r.a.p,r.b.p]].map(([name,v,a,b])=>'<div class="tile"><span class="cap gold">'+name+'</span><strong>'+pct(v)+'</strong><div>Heling/s '+unit(a.healing)+' → '+unit(b.healing)+'</div></div>').join('')+'</div>'+
 row('Fra Lifesteal / s · PvE',unit(r.a.e.ls)+' → '+unit(r.b.e.ls))+row('Fra Health Regen / s',unit(r.a.e.rg)+' → '+unit(r.b.e.rg))+row('Tid per angrep',fmt(r.a.interval)+' → '+fmt(r.b.interval)+' s')+
 Object.keys(labels).filter(k=>Math.abs(r.pre[k]-r.post[k])>.0001).map(k=>row(labels[k],fmt(r.pre[k])+' → '+fmt(r.post[k])+' %')).join('')+
 '<p class="hint">Poengsummen veier skade mot helse, blokk og nyttig heling. Skills er utelatt. '+(Math.abs(r.total)<.01?'Liten forskjell. Avrunding og kampforløp kan snu resultatet. ':'')+'Trykk kun på profilknappen under hvis du faktisk byttet.</p></details>';
 if(i===5){$('weapon').value=kind;$('weapon').onchange=()=>{const n=$('weapon').value;showPair(i,b,false,n);if(data.history[0]&&match(data.history[0].item,b)){data.history[0].kind=n;save()}}}
 if(log){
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
$('undo').onclick=()=>{if(!back)return;data=back;back=null;$('undo').disabled=true;profile();forgetAnimal();clearPair('Profilendringen er angret.');last=null;renderPage()};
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
async function scan(frame,live){
 if(busy||editing)return;if(page!==0)return scanOther(frame,live);
 let box=locate(frame);
 if(!box){last=null;if(live){status('Venter på Sell og Equip','gold');if(pair){txt('tag','Forrige kort');$('result').hidden=true}}else{clearPair('Vis hele sammenligningen med begge knappene.');status('Fant ikke kortet','gold')}return}
 let crops=[crop(frame,box,false,1),crop(frame,box,true,1)],hash=fingerprint(crops);
 if(live&&sameFrame(hash,last))return;
 last=hash;const id=epoch;busy=true;mode=live?'Direkte':'Fra fil';
 clearPair('Leser begge kortene …');status('Kontrollerer avlesningen','gold');
 try{
  let limit;const res=await Promise.race([readPair(frame,box),new Promise((_,reject)=>{limit=setTimeout(()=>reject(new Error('Timeout')),25000)})]).finally(()=>clearTimeout(limit));if(id!==epoch)return;
  if(live){const check=frameNow(),box2=check&&locate(check);
   if(!box2||!sameFrame(fingerprint([crop(check,box2,false,1),crop(check,box2,true,1)]),hash)){
    last=null;clearPair('Venter på et stabilt kort.');return}}
  receive(res,crops)
 }catch(e){if(id===epoch){clearPair('Kunne ikke lese bildet. Åpne filen på nytt i Chrome.');status('Avlesning feilet','down');$('manual').hidden=false;console.error(e)}}finally{busy=false}
}
function frameNow(){
 let v=$('vid');if(!v.videoWidth||v.readyState<2)return null;
 let a=canvas(v.videoWidth,v.videoHeight);ctx(a).drawImage(v,0,0);return a
}
function stop(){
 if(page===1||page===2){forgetAnimal();snap=null;region=null;manual=false;startPoint=null;$('viewer').hidden=true;txt('readmsg','Velg spillvindu eller åpne et bilde av kortet.')}
 epoch++;clearInterval(timer);if(stream)stream.getTracks().forEach(t=>t.stop());stream=null;$('vid').srcObject=null;last=null;editing=false;
 $('start').hidden=false;$('refresh').hidden=$('stop').hidden=true;status('Deling stoppet','gold');if(pair){txt('tag','Forrige kort');$('result').hidden=true};if(window.speechSynthesis)speechSynthesis.cancel()
}
async function tick(){if(!stream||busy||editing||locked||page===3||((page===1||page===2)&&$('entry').open))return;const frame=frameNow();if(frame)await scan(frame,true)}
const cfg=['te','tp','usable','uptime','enemy','fifth'];
function syncOptions(){
 $('mix').value=data.opt.weight;txt('ratio',data.opt.weight+' %');
 for(let k of cfg)$(k).value=data.opt[k]
}
function getNum(k,lo,hi,integer=true){let n=num($(k).value);return Math.min(hi,Math.max(lo,Number.isFinite(n)?(integer?Math.round(n):n):lo))}
function recompute(){
 profile();if(pair)showPair(pair.i,pair.b,false,pair.kind);if(page===1||page===2){if(petPick)ratePet(petPick.a);if(page===1)combo()}if(page===2)eggs();if(page===3)tech()
}
$('adjust').onclick=()=>{record();for(let k of cfg)data.opt[k]=getNum(k,+$(k).min,+$(k).max);recompute()};
$('mix').oninput=()=>txt('ratio',$('mix').value+' %');$('mix').onchange=()=>{record();data.opt.weight=+$('mix').value;recompute()};
function renderPage(){
 for(let i=0;i<4;i++){$('tab'+i).className=i===page?'active':'';$('page'+i).hidden=i!==page}
 $('team').hidden=page!==1;$('eggNav').hidden=page!==2;
 $('capture').hidden=page!==1&&page!==2;$('role').hidden=page===2;
 if(page===1){poolView();mountView();combo();txt('ctitle','Vurder kort')}
 if(page===2){$('role').value='pet';txt('ctitle','Vurder klekket pet');eggs()}
 if(page===3)tech();
}
for(let i=0;i<4;i++)$('tab'+i).onclick=()=>{
 if(i===page)return;
 page=i;epoch++;last=null;editing=false;locked=false;
 if(i===0&&pair){showPair(pair.i,pair.b,false,pair.kind);if(stream){txt('tag','Forrige kort');$('result').hidden=true}}
 else if(i===0)clearPair('Vis det neste kortet.');
 region=null;snap=null;manual=false;startPoint=null;forgetAnimal();$('viewer').hidden=true;$('entry').open=false;
 txt('readmsg','Vis et åpent detaljkort i spillvinduet eller velg «Åpne bilde».');
 if(i===2)unhatched=false;
 renderPage();
 if(stream){status(['Venter på kort','Vis pet eller mount','Vis et åpent pet-kort','Avlesning satt på pause under forskning'][page],'gold');tick()}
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
 const swaps=found.gear.slice(8).filter(a=>!g.includes(a));
 $('combo').innerHTML='<div class="tile"><div class="cap">'+fmt(found.count)+' kombinasjoner testet</div><strong>'+(swaps.length?'Bytt lag · '+pct(gain):'Behold laget')+'</strong>'+found.gear.slice(8).map((a,i)=>row(i?'Pet '+i:'Mount',esc(a.name)+(swaps.includes(a)?' · ny':''))).join('')+'</div>'+(!pool.length?'<p>Foreløpig er bare de aktive kortene registrert. Prøv Genie på nivå 44 og dragen på nivå 46 først.</p>':row('PvE / PvP',pct(change(found.score.e.score,before.e.score))+' / '+pct(change(found.score.p.score,before.p.score))));
 $('commit').hidden=!swaps.length;
 $('commit').onclick=()=>{record();const spare=g.slice(8).map((a,i)=>({a,role:i?'pet':'mount'})).concat(pool.map(a=>({a,role:a.role}))).filter(t=>!found.gear.includes(t.a));data.pool=spare.map(t=>({...t.a,role:t.role}));data.gear=found.gear;data.opt.dmg=found.score.d;data.opt.hp=found.score.h;afterPet()};
}
$('best').onclick=combo;
function poolView(){
 $('pool').replaceChildren();
 for(let [i,a] of data.gear.slice(8).concat(data.pool).entries()){
 const div=document.createElement('div'),span=document.createElement('span');div.className='minirow';span.innerHTML='<b>'+esc(a.name)+'</b><small>'+(i<4?'I bruk':a.role==='pet'?'Pet':'Mount')+' · '+unit(a.d)+' / '+unit(a.h)+'</small><small>'+esc(lines(a).join(' · '))+'</small>';div.append(span);
 if(i>=4){const btn=document.createElement('button');btn.textContent='Fjern';btn.onclick=()=>{record();data.pool.splice(i-4,1);save();combo();poolView()};div.append(btn)}
 $('pool').append(div)
 }
}
function afterPet(){forgetAnimal();if(page===2)eggs();$('acceptpet').hidden=true;txt('animalout','Lagret i profilen.');profile();poolView();combo();clearPair('Laget er oppdatert. Åpne et utstyrskort.')}
function getAnimal(){const a=values('animal');if(!a||!a.d||!a.h){if(a)alert('Fyll inn både Damage og Health.');return null}
 a.role=page===2?'pet':$('role').value;a.name=$('nickname').value.trim()||((a.role==='pet'?'Pet ':'Mount ')+unit(a.d)+' / '+unit(a.h));return a}
function ratePet(a){
 if(!a)return;
 const indices=a.role==='mount'?[8]:[9,10,11],list=indices.map(i=>({i,r:compare(data.gear,i,a,data.opt)})).sort((a,b)=>b.r.total-a.r.total),{i,r}=list[0];
 petPick={i,a};const known=indices.some(k=>match(a,data.gear[k])),use=r.total>.000001&&!known;
 const result=known?'I BRUK':use?'BYTT':'SELG';
 $('animalout').innerHTML='<div class="petResult '+(known?'':use?'swap':'sellhero')+'"><b>'+result+'</b><span>'+esc(a.name)+(known?'':use?'<br>Erstatt '+esc(data.gear[i].name):'<br>Behold laget du bruker')+'</span></div>'+
 (!known?'<details><summary>Hvorfor?</summary>'+list.map(({i,r})=>row('Erstatt '+esc(data.gear[i].name),pct(r.total))).join('')+note('Beste plass gir '+pct(r.pve)+' i PvE og '+pct(r.pvp)+' i PvP. Hver teller 50 %. SELG betyr at kortet ikke forbedrer det aktive laget. Sjekk samlingen før du bruker det til XP.')+'</details>':'');
 $('petactions').hidden=known;$('acceptpet').hidden=!use;$('acceptpet').textContent='Jeg byttet ut '+data.gear[i].name;
 $('addpet').hidden=inPool(a)>=0;
 if(page===2)eggTab(false);
 if(!known&&$('voice').checked&&window.speechSynthesis){const v=speechSynthesis.getVoices().find(v=>v.localService&&/^(nb|no)/.test(v.lang));if(v){speechSynthesis.cancel();let msg=new SpeechSynthesisUtterance(result.toLowerCase());msg.voice=v;msg.lang='nb-NO';speechSynthesis.speak(msg)}}
}
function inPool(a){return data.pool.findIndex(z=>z.role===a.role&&match(a,z))}
$('acceptpet').onclick=()=>{if(!petPick)return;const a=getAnimal();if(!a)return;if(!match(a,petPick.a)||a.role!==petPick.a.role){ratePet(a);return}record();const j=inPool(a);if(j>=0)data.pool.splice(j,1);const i=petPick.i;data.pool.push({...data.gear[i],role:a.role});apply(i,a);afterPet()};
$('addpet').onclick=()=>{const a=getAnimal();if(!a)return;
 if(inPool(a)>=0||data.gear.slice(a.role==='mount'?8:9,a.role==='mount'?9:12).some(t=>match(t,a)))return alert('Kort med disse verdiene er allerede registrert.');
 record();data.pool.push(a);save();ratePet(a);poolView();combo()};
$('evaluate').onclick=()=>{const a=getAnimal();if(a){ratePet(a);txt('readmsg','Manuelt lagt inn · '+unit(a.d)+' / '+unit(a.h)+' · '+lines(a).join(' / '))}};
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
 $('nickname').value=a.name;editor('animal',a);ratePet(a);txt('readmsg',unit(a.d)+' Damage · '+unit(a.h)+' Health · '+lines(a).join(' / '));status('Fra bildet ditt')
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
async function scanOther(a,live){
 if((page!==1&&page!==2)||busy||startPoint)return;
 snap=a;
 if(manual&&!region){preview(a);return}
 const r=region||animalPanel(a);
 if(!r){
  if(!live)preview(a);
  if(last||petPick)forgetAnimal();
  last=null;txt('readmsg','Venter på et åpent detaljkort. Velg «Marker felt» hvis kortet ikke blir oppdaget.');status('Venter på detaljkort','gold');return
 }
 const part=cropAnimal(a,r,500),finger=fingerprint([part]);if(live&&sameFrame(finger,last))return;
 last=finger;preview(part);$('viewer').className='mini';$('viewer').hidden=!manual;busy=true;
 const id=epoch,role=page===2?'pet':$('role').value;
 forgetAnimal();txt('readmsg','Leser verdiene …');
 try{
  const z=await readAnimal(a,r);if(epoch!==id||!([1,2].includes(page))||role!==(page===2?'pet':$('role').value))return;
  if(live){const f=frameNow();if(!f||!sameFrame(finger,fingerprint([cropAnimal(f,r,500)]))){last=null;txt('readmsg','Venter på stabilt kort …');return}}
  if(!z){txt('readmsg','Tallene er uklare. Velg «Marker felt» og marker fra Damage til siste bonus.');$('viewer').hidden=false;status('Ingen sikre tall','gold');return}
  z.role=role;
  if(!z.name)z.name=(role==='mount'?'Mount ':'Pet ')+unit(z.d)+' / '+unit(z.h);
  $('nickname').value=z.name;editor('animal',z);ratePet(z);
  if($('autopool').checked&&inPool(z)<0&&!data.gear.slice(8).some(x=>match(x,z))){
   record();data.pool.push(z);save();poolView();combo()
  }
  txt('readmsg',unit(z.d)+' Damage · '+unit(z.h)+' Health · '+lines(z).join('  /  '));status('Kort lest · '+new Date().toLocaleTimeString('nb-NO'))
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
 if(page===3){status('Åpne Utstyr, Pets og mount eller Egg for å lese kort.','gold');return}const f=e.target.files[0];e.target.value='';if(!f||busy)return;stop();if(page===2)eggTab(false);$('entry').open=false;try{const img=await createImageBitmap(f),a=canvas(img.width,img.height);ctx(a).drawImage(img,0,0);img.close();await scan(a,false)}catch{status('Ugyldig bilde','down')}
};
window.addEventListener('pagehide',stop);
if(window.speechSynthesis)speechSynthesis.getVoices();
profile();renderPage();clearPair('Velg spillvinduet og åpne et nytt kort.');
// Read-only Chrome mini view. It mirrors the current advice and never activates the game.
let miniView=null;
function miniState(){
 let title='Venter',hint=$('state').textContent;
 if(page===3){title='Tech Tree';hint=$('road').querySelector('.stepLink b')?.textContent||'Åpne forskningsplanen'}
 else if(!page&&pair&&!$('result').hidden&&!editing){
  title=$('result').querySelector('.hero')?.textContent||title;
  hint=pair.i===5?'Sjekk våpentype · '+pair.kind.toUpperCase():$('heading').textContent
 }else if(page===1||page===2){
  if(petPick){title=$('animalout').querySelector('.petResult b')?.textContent||title;hint=title==='BYTT'?'Erstatt '+data.gear[petPick.i].name:petPick.a.name}
  else hint=$('readmsg').textContent
 }
 if(stream&&$('vid').srcObject?.getVideoTracks()[0]?.muted)return ['Pause','Vinduet sender ingen bilder'];
 return [title,hint]
}
function syncMini(){
 if(!miniView||miniView.closed)return;
 const d=miniView.document,[title,hint]=miniState(),tag=d.getElementById('advice');
 if(!tag)return;
 tag.textContent=title;tag.style.color=title==='BYTT'?'#74dfff':title==='SELG'?'#ff9a99':'#88e0bf';
 d.getElementById('sub').textContent=hint;
}
$('miniView').onclick=async()=>{
 if(miniView&&!miniView.closed){miniView.close();return}
 if(!window.documentPictureInPicture){txt('miniHelp','Bruk Chrome på Mac, eller velg «Les opp rådene».');$('miniHelp').hidden=false;return}
 try{
  const w=await window.documentPictureInPicture.requestWindow({width:320,height:148});
  const d=w.document;d.title='ForgeAnalyse';
  const css=d.createElement('style');
  css.textContent='body{margin:0;padding:8px 14px;box-sizing:border-box;min-height:100vh;background:#101519;color:#ecf2f4;display:grid;align-content:center;text-align:center;font:600 15px/1.25 system-ui}b{font-size:clamp(24px,14vw,60px);letter-spacing:-.04em}span{overflow-wrap:anywhere}';
  d.head.append(css);const title=d.createElement('b'),hint=d.createElement('span');title.id='advice';hint.id='sub';d.body.append(title,hint);
  miniView=w;syncMini();txt('miniView','Lukk minivindu');
  const observer=new MutationObserver(syncMini);
  for(const k of ['state','readmsg','animalout','result','road','heading','nav','loading'])observer.observe($(k),{childList:true,subtree:true,attributes:true,characterData:true});
  const interval=w.setInterval(syncMini,1250);
  w.addEventListener('pagehide',()=>{observer.disconnect();w.clearInterval(interval);if(miniView===w){miniView=null;txt('miniView','Minivindu')}} ,{once:true});
  $('miniHelp').hidden=true
 }catch{txt('miniHelp','Chrome kunne ikke åpne minivindu. Prøv «Les opp rådene» mens spillet har fokus.');$('miniHelp').hidden=false}
};
