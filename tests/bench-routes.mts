import { findRoad, metres } from '/root/pages/src/engine/routing/roads.ts';
const T='https://tiles.openfreemap.org/planet/20261220_080001_pt';
const get=async(z,x,y,s)=>{for(let i=0;i<3;i++){try{const r=await fetch(`${T}/${z}/${x}/${y}.pbf`,{signal:s});if(r.status===404||r.status===204)return null;if(!r.ok)throw Error(''+r.status);return await r.arrayBuffer()}catch(e){if(i==2)throw e}}};
const C={agadir:[-9.5981,30.4278],aitm:[-9.497,30.334],mrk:[-7.9811,31.6295],tng:[-5.8129,35.7595],casa:[-7.589,33.573],rabat:[-6.8416,34.0209],kl:[101.6869,3.139],hat:[100.4747,7.0084],taksim:[28.985,41.0369],sultan:[28.9768,41.0054],jemaa:[-7.9892,31.6258],majorelle:[-8.0033,31.6417]};
const L=[['Agadir-AitMelloul','agadir','aitm','car'],['Agadir-Marrakech','agadir','mrk','car'],['Agadir-Tangier','agadir','tng','car'],['Casa-Rabat','casa','rabat','car'],['KL-HatYai','kl','hat','car'],['Istanbul','taksim','sultan','car'],['Walk Jemaa-Majorelle','jemaa','majorelle','foot'],['Bike Casa-Rabat','casa','rabat','bike'],['Rail Casa-Rabat','casa','rabat','rail'],['Rail Casa-Tangier','casa','tng','rail'],['Rail Agadir-Marrakech','agadir','mrk','rail']];
import fs from 'fs';const out={};const only=process.argv[2];
for(const [n,a,b,m] of L){if(only&&!n.includes(only))continue;try{const r=await findRoad(C[a],C[b],m,get);let gap=0;for(let i=1;i<r.path.length;i++)gap=Math.max(gap,metres(r.path[i-1],r.path[i]));
console.log(n,m,(r.meters/1000).toFixed(1)+'km',(r.seconds/3600).toFixed(2)+'h',r.path.length+'pts',JSON.stringify(r.stats),'snap',r.snapped.map(Math.round).join(),'maxseg',Math.round(gap),r.ferry,Math.round(process.memoryUsage().rss/1e6)+'MB');out[n]=r.path}catch(e){console.log(n,'FAIL',e.code,e.message,e.stack.split('\n')[1])}}
fs.writeFileSync('/tmp/routes.json',JSON.stringify(out));
