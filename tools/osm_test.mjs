import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {hoursFor,usable,search} from '../hubsrc/osm.mjs';
const data=JSON.parse(fs.readFileSync(new URL('./fixtures/osm-pharmacies-london.json',import.meta.url))).elements;
test('weekday ranges, Saturday, Sunday off',()=>{const s='Mo-Fr 08:00-19:00; Sa 09:00-14:00';
 assert.deepEqual(hoursFor(s,2),[[480,1140]]);assert.deepEqual(hoursFor(s,5),[[540,840]]);assert.deepEqual(hoursFor(s,6),[]);});
test('split day, later rule overrides, 24/7, wrapped days',()=>{
 assert.deepEqual(hoursFor('Mo-Sa 08:00-13:00,16:00-19:00; We off',0),[[480,780],[960,1140]]);
 assert.deepEqual(hoursFor('Mo-Sa 08:00-13:00; We off',2),[]);
 assert.deepEqual(hoursFor('24/7',4),[[0,1440]]);assert.deepEqual(hoursFor('Su-Th 09:00-17:00',6),[[540,1020]]);});
test('refuses what it does not understand',()=>{
 for(const s of ['Mo-Fr 09:00-07:00','sunrise-sunset','Jan-Mar Mo 09:00-12:00','Mo-Fr 09:00+','by appointment',''])assert.equal(hoursFor(s,0),null,s);});
test('real London pharmacies, Saturday 15:00',()=>{const r=usable(data,5,900);
 assert.deepEqual(r.places.map(p=>p.url.split('/').pop()),['291643499','294646433','294873222']);
 assert.deepEqual(r.skipped,{noHours:5,unclear:1,closed:1});});
test('split day picks the window still ahead',()=>{const r=usable([{type:'node',id:1,lat:1,lon:1,tags:{name:'x',opening_hours:'Mo 08:00-13:00,16:00-19:00'}}],0,840);
 assert.equal(r.places[0].open,960);});
test('search falls back, then fails with a readable message',async()=>{let n=0;
 assert.deepEqual(await search('pharmacy',1,1,async()=>++n===1?{ok:false,status:504}:{ok:true,json:async()=>[]}),[]);
 await assert.rejects(search('pharmacy',1,1,async()=>({ok:false,status:504})),/did not answer/);});
test('a public holiday is planned only from an explicit PH rule',()=>{
 assert.deepEqual(hoursFor('Mo-Sa 09:00-18:00; PH off',7),[]);
 assert.deepEqual(hoursFor('Mo-Sa 09:00-18:00; Su,PH 11:00-15:00',7),[[660,900]]);
 assert.equal(hoursFor('Mo-Sa 09:00-18:00',7),null);assert.equal(hoursFor('24/7',7),null);
 assert.equal(usable(data,7,600).places.length,0);});
test('when Overpass is busy, Nominatim answers with the same hours',async()=>{const seen=[];
 const els=await search('pharmacy',51.5246,-0.134,async u=>{seen.push(new URL(u).host);
  return u.includes('overpass')?{ok:false,status:502}:{ok:true,json:async()=>[{osm_type:'way',osm_id:287931042,lat:'51.5243054',lon:'-0.1379480',name:'Grafton Pharmacy',extratags:{opening_hours:'Mo-Fr 08:00-19:00; Sa 09:00-14:00'}},{osm_type:'node',osm_id:2,lat:'51.5',lon:'-0.13',name:'No hours',extratags:null}]};});
 assert.deepEqual(seen,['overpass-api.de','nominatim.openstreetmap.org']);
 const r=usable(els,5,600);assert.equal(r.places[0].close,840);assert.equal(r.skipped.noHours,1);});
