import {plan} from './planner.mjs';
// Real coordinates of public places in central Haifa neighbourhood used only as demo geography.
const base={lat:32.8184,lon:34.9885};let s=1;const rnd=()=>(s=(s*16807)%2147483647)/2147483647;
for(const n of [4,6,8,10,12]){
 const stops=Array.from({length:n},(_,i)=>({id:'s'+i,lat:base.lat+(rnd()-.5)*.02,lon:base.lon+(rnd()-.5)*.02,
  open:540+Math.floor(rnd()*120),close:900+Math.floor(rnd()*300),service:10}));
 const t=performance.now();const r=plan(base,stops,540);
 console.log(n,'stops',(performance.now()-t).toFixed(1)+'ms','complete',r.complete,'dropped',r.dropped.join(','),'finish',r.finish.toFixed(0));}
