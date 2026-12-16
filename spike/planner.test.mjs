import {readFileSync} from 'node:fs';
import test from 'node:test';import assert from 'node:assert/strict';import {plan,travel,followOrder} from './planner.mjs';
const S={lat:32.8184,lon:34.9885};
const mk=(id,dx,dy,o=540,c=1200,sv=10,d)=>({id,lat:S.lat+dy,lon:S.lon+dx,open:o,close:c,service:sv,deadline:d});
function brute(stops,t0){let best=null;const n=stops.length;
 const perm=(a,r=[])=>{if(!a.length){ev(r);return}a.forEach((x,i)=>perm([...a.slice(0,i),...a.slice(i+1)],[...r,x]));};
 function ev(o){let t=t0,p=S,ok=0;for(const s of o){const a=t+travel(p,s),b=Math.max(a,s.open)+s.service;if(b>Math.min(s.close,s.deadline??1e9))break;t=b;p=s;ok++;}
  const h=ok?t+travel(p,S):t0;if(!best||ok>best.ok||(ok===best.ok&&h<best.h))best={ok,t,h};}
 perm(stops);return best;}
test('matches brute force on random windows',()=>{let s=7;const r=()=>(s=(s*16807)%2147483647)/2147483647;
 for(let k=0;k<30;k++){const st=Array.from({length:6},(_,i)=>mk('s'+i,(r()-.5)*.02,(r()-.5)*.02,540+r()*200,640+r()*300,10));
  const p=plan(S,st,540),b=brute(st,540);assert.equal(p.order.length,b.ok);if(b.ok)assert.ok(Math.abs(p.home-b.h)<1e-6);}});
test('service finishing after close is infeasible',()=>{const p=plan(S,[mk('a',0.001,0,540,550,30)],540);
 assert.equal(p.order.length,0);assert.match(p.dropped[0].reason,/shorter|after it/);});
test('pickup deadline earlier than closing is respected and named',()=>{const p=plan(S,[mk('a',0.05,0,540,1200,10,570)],540);
 assert.equal(p.complete,false);assert.match(p.dropped[0].reason,/cuts off/);});
test('waiting reported',()=>{const p=plan(S,[mk('a',0.001,0,600,900,10)],540);assert.ok(p.timeline[0].wait>40);assert.equal(p.timeline[0].begin,600);});
test('conflict reason when feasible alone',()=>{const p=plan(S,[mk('a',0.003,0,540,560,10),mk('b',-0.003,0,540,560,10)],540);
 assert.equal(p.order.length,1);assert.match(p.dropped[0].reason,/another choice of 1 errands includes it/);});
test('empty and cap',()=>{assert.equal(plan(S,[],540).complete,true);assert.throws(()=>plan(S,Array(13).fill(mk('x',0,0)),540));});

test('return leg included and baseline can lose stops the solver keeps',()=>{
 const st=[mk('a',0.004,0,540,570,10),mk('b',-0.004,0,540,700,10)];
 const p=plan(S,st,540);assert.ok(p.home>p.finish);
 const f=followOrder(S,st,540,['b','a']);assert.deepEqual(f.missed,['a']);assert.equal(p.complete,true);});

test('tight morning on the demo shops: list order gets 3 of 4, solver 4 of 4',()=>{
 const hm=x=>{const [h,m]=x.split(':').map(Number);return h*60+m;};
 const st=['bakery','pharmacy','cobbler','post'].map(i=>{const c=JSON.parse(readFileSync(new URL(`../peers/${i}.json`,import.meta.url)));
  return{id:c.id,lat:c.lat,lon:c.lon,open:hm(c.open),close:hm(c.close),deadline:hm(c.pickupDeadline),service:c.service};});
 assert.equal(followOrder(S,st,720,st.map(x=>x.id)).done.length,3);assert.equal(plan(S,st,720).order.length,4);});
test('12 stops solve quickly',()=>{const st=Array.from({length:12},(_,i)=>mk('s'+i,(i%4-2)*.003,(i%3-1)*.003));
 const t=performance.now();assert.equal(plan(S,st,540).order.length,12);console.log('12 stops ms',(performance.now()-t).toFixed(1));});
