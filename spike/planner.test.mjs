import test from 'node:test';import assert from 'node:assert/strict';import {plan,travel,followOrder} from './planner.mjs';
const S={lat:32.8184,lon:34.9885};
const mk=(id,dx,dy,o=540,c=1200,sv=10,d)=>({id,lat:S.lat+dy,lon:S.lon+dx,open:o,close:c,service:sv,deadline:d});
function brute(stops,t0){let best=null;const n=stops.length;
 const perm=(a,r=[])=>{if(!a.length){ev(r);return}a.forEach((x,i)=>perm([...a.slice(0,i),...a.slice(i+1)],[...r,x]));};
 function ev(o){let t=t0,p=S,ok=0;for(const s of o){const a=t+travel(p,s),b=Math.max(a,s.open)+s.service;if(b>Math.min(s.close,s.deadline??1e9))break;t=b;p=s;ok++;}
  if(!best||ok>best.ok||(ok===best.ok&&t<best.t))best={ok,t};}
 perm(stops);return best;}
test('matches brute force on random windows',()=>{let s=7;const r=()=>(s=(s*16807)%2147483647)/2147483647;
 for(let k=0;k<30;k++){const st=Array.from({length:6},(_,i)=>mk('s'+i,(r()-.5)*.02,(r()-.5)*.02,540+r()*200,640+r()*300,10));
  const p=plan(S,st,540),b=brute(st,540);assert.equal(p.order.length,b.ok);if(b.ok)assert.ok(Math.abs(p.finish-b.t)<1e-6);}});
test('service finishing after close is infeasible',()=>{const p=plan(S,[mk('a',0.001,0,540,550,30)],540);
 assert.equal(p.order.length,0);assert.match(p.dropped[0].reason,/shorter|after it/);});
test('pickup deadline earlier than closing is respected and named',()=>{const p=plan(S,[mk('a',0.05,0,540,1200,10,570)],540);
 assert.equal(p.complete,false);assert.match(p.dropped[0].reason,/cuts off/);});
test('waiting reported',()=>{const p=plan(S,[mk('a',0.001,0,600,900,10)],540);assert.ok(p.timeline[0].wait>40);assert.equal(p.timeline[0].begin,600);});
test('conflict reason when feasible alone',()=>{const p=plan(S,[mk('a',0.003,0,540,560,10),mk('b',-0.003,0,540,560,10)],540);
 assert.equal(p.order.length,1);assert.match(p.dropped[0].reason,/not together/);});
test('empty and cap',()=>{assert.equal(plan(S,[],540).complete,true);assert.throws(()=>plan(S,Array(13).fill(mk('x',0,0)),540));});

test('return leg included and baseline can lose stops the solver keeps',()=>{
 const st=[mk('a',0.004,0,540,570,10),mk('b',-0.004,0,540,700,10)];
 const p=plan(S,st,540);assert.ok(p.home>p.finish);
 const f=followOrder(S,st,540,['b','a']);assert.deepEqual(f.missed,['a']);assert.equal(p.complete,true);});
