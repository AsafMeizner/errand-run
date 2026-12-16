import test from 'node:test';import assert from 'node:assert/strict';
import {plan} from '../spike/planner.mjs';
const home={lat:0,lon:0},at=(id,lon)=>({id,lat:0,lon,open:600,close:625,service:20});
test('a stop dropped on a tie says so, and does not claim it costs other errands',()=>{
 const r=plan(home,[at('near',0.001),at('far',0.002)],600);
 assert.deepEqual(r.order,['near']);assert.match(r.dropped[0].reason,/another choice of 1 errands includes it/);});
test('a stop that fits alone but in no best plan says it would cost errands',()=>{
 const s=(id,service,close)=>({id,lat:0,lon:0,open:600,close,service});
 const r=plan(home,[s('a',10,630),s('b',10,630),s('long',25,630)],600);
 assert.deepEqual(r.order.sort(),['a','b']);assert.match(r.dropped[0].reason,/every plan that includes it gets fewer/);});
