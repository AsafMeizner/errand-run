// Real places from OpenStreetMap: a deliberately small, strict opening_hours reader.
// Anything it does not fully understand returns null, so a place is never planned on guessed hours.
const D=['Mo','Tu','We','Th','Fr','Sa','Su'];
const DAY='(?:Mo|Tu|We|Th|Fr|Sa|Su|PH)',DAYS=`${DAY}(?:\\s*-\\s*${DAY})?(?:\\s*,\\s*${DAY}(?:\\s*-\\s*${DAY})?)*`;
const SPAN='\\d{1,2}:\\d{2}\\s*-\\s*\\d{1,2}:\\d{2}';
const RULE=new RegExp(`^(?:(${DAYS})\\s*)?(off|closed|${SPAN}(?:\\s*,\\s*${SPAN})*)$`);
const mins=t=>{const [h,m]=t.split(':').map(Number);return h>24||m>59||(h===24&&m)?null:h*60+m;};
function days(spec){const out=new Set();if(!spec){D.forEach((_,i)=>out.add(i));return out;}
 for(const part of spec.split(',')){const [a,b]=part.trim().split(/\s*-\s*/);
  if(a==='PH'||b==='PH'){if(b)return null;out.add(7);continue;}
  let i=D.indexOf(a);const e=b?D.indexOf(b):i;out.add(i);while(i!==e){i=(i+1)%7;out.add(i);}}
 return out;}
/** Intervals [[open,close],...] in minutes for weekday (0=Monday, 7=public holiday), [] if closed, null if not understood.
 *  On a public holiday only an explicit PH rule counts (or 24/7 never does): no PH rule means unknown, so null. */
export function hoursFor(text,weekday){
 if(typeof text!=='string'||!text.trim())return null;
 if(text.trim()==='24/7')return weekday===7?null:[[0,1440]];
 const rules=text.replace(new RegExp(`(?<=\\d|off|closed),\\s*(?=${DAYS}\\s+(?:off|closed|\\d))`,'g'),';').split(';').map(s=>s.trim()).filter(Boolean);
 let today=[],sawPH=false;
 for(const r of rules){const m=RULE.exec(r);if(!m)return null;
  const ds=days(m[1]);if(!ds)return null;
  if(ds.has(7))sawPH=true;
  let spans=[];
  if(!/off|closed/.test(m[2]))for(const s of m[2].split(',')){const [o,c]=s.split('-').map(x=>mins(x.trim()));
   if(o===null||c===null||c<=o)return null;spans.push([o,c]);}
  if(ds.has(weekday))today=spans;}
 return weekday===7&&!sawPH?null:today;}
export const KINDS={pharmacy:'["amenity"="pharmacy"]',bakery:'["shop"="bakery"]',supermarket:'["shop"="supermarket"]',post:'["amenity"="post_office"]',bank:'["amenity"="bank"]',library:'["amenity"="library"]',laundry:'["shop"~"^(laundry|dry_cleaning)$"]'};
export function query(kind,lat,lon,radius=900){return `[out:json][timeout:15];nwr(around:${radius},${lat},${lon})${KINDS[kind]}["name"];out center 60;`;}
/** Split Overpass elements into places usable today after `t0` and counted reasons for the rest. */
export function usable(elements,weekday,t0){
 const places=[],skipped={noHours:0,unclear:0,closed:0};
 for(const e of elements){const lat=e.lat??e.center?.lat,lon=e.lon??e.center?.lon,t=e.tags||{};
  if(!t.name||!Number.isFinite(lat)||!Number.isFinite(lon))continue;
  if(!t.opening_hours){skipped.noHours++;continue;}
  const h=hoursFor(t.opening_hours,weekday);
  if(h===null){skipped.unclear++;continue;}
  const w=h.find(([,c])=>c>t0);
  if(!w){skipped.closed++;continue;}
  places.push({name:t.name,lat,lon,open:w[0],close:Math.min(w[1],1439),raw:t.opening_hours,url:`https://www.openstreetmap.org/${e.type}/${e.id}`});}
 return{places,skipped};}
const PHRASE={pharmacy:'pharmacy',bakery:'bakery',supermarket:'supermarket',post:'post office',bank:'bank',library:'library',laundry:'laundry'};
/** Second source for when Overpass is busy: OpenStreetMap's Nominatim search, which returns the same opening_hours tag. One request per click. */
export async function nominatim(kind,lat,lon,fetcher=fetch,radius=900){
 const a=radius/111320,o=a/Math.max(Math.cos(lat*Math.PI/180),0.05);
 const p=new URLSearchParams({q:`[${PHRASE[kind]}]`,format:'jsonv2',extratags:'1',bounded:'1',limit:'40',viewbox:[lon-o,lat+a,lon+o,lat-a].map(x=>x.toFixed(5)).join(',')});
 const r=await fetcher('https://nominatim.openstreetmap.org/search?'+p,{signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw new Error('HTTP '+r.status);
 const j=await r.json();
 if(!Array.isArray(j))throw new Error('unexpected answer');
 return j.map(x=>({type:x.osm_type,id:x.osm_id,lat:parseFloat(x.lat),lon:parseFloat(x.lon),tags:{name:x.name,opening_hours:x.extratags?.opening_hours}}));}
const HOSTS=['https://overpass-api.de/api/interpreter'];
export async function search(kind,lat,lon,fetcher=fetch){
 let last;
 for(const h of HOSTS){try{
  const r=await fetcher(h,{method:'POST',body:new URLSearchParams({data:query(kind,lat,lon)}),signal:AbortSignal.timeout(8000)});
  if(!r.ok)throw new Error('HTTP '+r.status);
  const j=await r.json();
  if(!Array.isArray(j.elements)||j.remark)throw new Error(j.remark||'no elements');
  return j.elements;}catch(e){last=e;}}
 try{return await nominatim(kind,lat,lon,fetcher);}catch(e){last=e;}
 throw new Error('OpenStreetMap search did not answer ('+last.message+'). Try again, or add the place by hand below.');}
