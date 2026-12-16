// "Claim your shop": turn an OpenStreetMap listing into a small static site that speaks the spec's action bridge.
// The zip is built in the browser. The owner edits one file (bridge/shop-data.js) and uploads the folder to any static host.
const crcTable=Array.from({length:256},(_,n)=>{let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;return c>>>0;});
const crc32=b=>{let c=~0;for(const x of b)c=crcTable[(c^x)&255]^(c>>>8);return(~c)>>>0;};
/** Store-only zip of [{name, data:Uint8Array}]. */
export function zip(files){
 const enc=new TextEncoder(),out=[],dir=[];let off=0;
 const u16=n=>[n&255,n>>8&255],u32=n=>[n&255,n>>8&255,n>>16&255,n>>>24];
 for(const f of files){const name=enc.encode(f.name),common=[...u16(20),...u16(0x800),...u16(0),...u16(0),...u16(0x21),...u32(crc32(f.data)),...u32(f.data.length),...u32(f.data.length),...u16(name.length),...u16(0)];
  const head=new Uint8Array([...u32(0x04034b50),...common]);out.push(head,name,f.data);
  dir.push(new Uint8Array([...u32(0x02014b50),...u16(20),...common,...u16(0),...u16(0),...u16(0),...u32(0),...u32(off)]),name);
  off+=head.length+name.length+f.data.length;}
 const size=dir.reduce((n,x)=>n+x.length,0);
 out.push(...dir,new Uint8Array([...u32(0x06054b50),...u32(0),...u16(files.length),...u16(files.length),...u32(size),...u32(off),...u16(0)]));
 const all=new Uint8Array(off+size+22);let p=0;for(const x of out){all.set(x,p);p+=x.length;}return all;}
const esc=s=>String(s).replace(/[&<>"']/g,c=>`&#${c.charCodeAt(0)};`);
const ACTIONS=`import { SHOP } from "./shop-data.js";
import { hoursFor } from "./osm.mjs";
export function readShop(){
 const d=new Date(), spans=hoursFor(SHOP.opening_hours,(d.getDay()+6)%7);
 if(spans===null) throw new Error("opening_hours in shop-data.js cannot be read with certainty");
 const now=d.getHours()*60+d.getMinutes();
 const [open,close]=spans.find(([,c])=>c>now)||spans[spans.length-1]||[0,0], end=Math.min(close,1439);
 const t=m=>String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0");
 return {name:SHOP.name,errand:SHOP.errand,lat:SHOP.lat,lon:SHOP.lon,openMinute:open,closeMinute:end,pickupDeadlineMinute:end,serviceMinutes:SHOP.serviceMinutes,openingHours:SHOP.opening_hours,
  hours:spans.length?t(open)+"-"+t(end):"closed today",pickupDeadline:t(end),
  confirmedByOwner:SHOP.confirmedByOwner===true,
  notice:SHOP.confirmedByOwner===true?"The publisher of this site says these hours are confirmed.":"Draft made from OpenStreetMap. Nobody at the shop has confirmed these hours."};
}
export function registerActions(actions){actions.register({name:"get_shop_state",description:"Read this shop's opening hours today and its location. Changes nothing.",effect:"read",availability:"bridge",callerOrigins:["*"],inputSchema:{type:"object",properties:{},additionalProperties:false},execute:readShop});}
`;
/** The generated text files for one place {name, lat, lon, raw, url}. */
export function shopFiles(place,errand){
 const shop={name:place.name,errand,lat:place.lat,lon:place.lon,opening_hours:place.raw,serviceMinutes:10,confirmedByOwner:false,source:place.url};
 return {
 'bridge/shop-data.js':`// This is the only file to edit. Check the hours, then set confirmedByOwner to true.
// opening_hours uses OpenStreetMap's format, for example "Mo-Fr 09:00-18:00; Sa 09:00-13:00".
export const SHOP=${JSON.stringify(shop,null,2)};
`,
 'bridge/agent-manifest.json':JSON.stringify({networks:[{name:'shop'}],actions:{version:1,module:'./bridge-actions.js'}},null,2),
 'bridge/action-bridge.html':'<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>Action bridge</title><script type="module" src="../runtime/action-bridge.js"></script></head><body></body></html>\n',
 'bridge/bridge-actions.js':ACTIONS,
 'index.html':`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(place.name)}</title><h1>${esc(place.name)}</h1><p>Recorded opening hours: ${esc(place.raw)}</p><p>This site shares its hours with agents and planners through <code>bridge/action-bridge.html</code>. Source of the draft: <a href="${esc(place.url)}">OpenStreetMap</a> (ODbL).</p>\n`,
 'READ-ME-FIRST.txt':`Your shop, readable by errand planners and agents

1. Open bridge/shop-data.js. Check your opening hours and set confirmedByOwner to true.
2. Upload this whole folder to any static host (GitHub Pages, Netlify, your own site).
3. Paste the folder's https:// address into Errand Run, "Add a shop by its web address".

No server or key. When your hours change, edit that one file.
Draft data (c) OpenStreetMap contributors, ODbL: ${place.url}
`};}
async function fetchBytes(p){const r=await fetch(p);if(!r.ok)throw new Error('Could not read '+p);return new Uint8Array(await r.arrayBuffer());}
export async function bundle(place,errand,read=fetchBytes){
 const enc=new TextEncoder(),files=Object.entries(shopFiles(place,errand)).map(([name,s])=>({name,data:enc.encode(s)}));
 files.push({name:'bridge/osm.mjs',data:await read('./osm.mjs')});
 for(const f of JSON.parse(new TextDecoder().decode(await read('./claim-files.json'))))files.push({name:'runtime/'+f,data:await read('./runtime/'+f)});
 return zip(files);}
