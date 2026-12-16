// Errand planner engine: exact ordering of stops with time windows (Held-Karp DP over subsets).
// Stop: {id, lat, lon, open, close, service, deadline?}  minutes since midnight.
// Service must FINISH by min(close, deadline). Waiting for opening is allowed and reported.
export function travel(a,b){const R=6371000,r=x=>x*Math.PI/180;
 const dLat=r(b.lat-a.lat),dLon=r(b.lon-a.lon);
 const h=Math.sin(dLat/2)**2+Math.cos(r(a.lat))*Math.cos(r(b.lat))*Math.sin(dLon/2)**2;
 return 1.3*2*R*Math.asin(Math.sqrt(h))/80;}
const lim=s=>Math.min(s.close,s.deadline??Infinity);
export function plan(start,stops,t0,{home=true}={}){
 const n=stops.length,N=1<<n,INF=1e9;
 if(n>12)throw new Error('max 12 stops');
 const T=(i,j)=>travel(i<0?start:stops[i],stops[j]);
 const fin=new Float64Array(N*n).fill(INF),par=new Int8Array(N*n).fill(-2);
 const fits=(j,a)=>Math.max(a,stops[j].open)+stops[j].service<=lim(stops[j]);
 for(let j=0;j<n;j++){const a=t0+T(-1,j);if(fits(j,a)){fin[(1<<j)*n+j]=Math.max(a,stops[j].open)+stops[j].service;par[(1<<j)*n+j]=-1;}}
 for(let m=1;m<N;m++)for(let l=0;l<n;l++){const f=fin[m*n+l];if(f>=INF)continue;
  for(let j=0;j<n;j++){if(m>>j&1)continue;const a=f+T(l,j);if(!fits(j,a))continue;
   const nm=m|1<<j,v=Math.max(a,stops[j].open)+stops[j].service;
   if(v<fin[nm*n+j]){fin[nm*n+j]=v;par[nm*n+j]=l;}}}
 let bm=0,bl=-1,bf=INF,bh=INF,bc=0;
 for(let m=1;m<N;m++){let c=0;for(let x=m;x;x&=x-1)c++;
  for(let l=0;l<n;l++){const f=fin[m*n+l];if(f>=INF)continue;const h=f+travel(stops[l],start);if(c>bc||(c===bc&&h<bh)){bc=c;bm=m;bl=l;bf=f;bh=h;}}}
 const idx=[];let m=bm,l=bl;while(l>=0){idx.unshift(l);const p=par[m*n+l];m^=1<<l;l=p;}
 // timeline with arrival, wait, start, depart
 let t=t0,pos=start;const timeline=idx.map(i=>{const s=stops[i];const arrive=t+travel(pos,s);
  const begin=Math.max(arrive,s.open);const depart=begin+s.service;t=depart;pos=s;
  return{id:s.id,arrive,wait:begin-arrive,begin,depart};});
 const done=new Set(idx);
 const fitsSomePlan=i=>{for(let k=1;k<N;k++){if(!(k>>i&1))continue;let c=0;for(let x=k;x;x&=x-1)c++;if(c!==bc)continue;for(let q=0;q<n;q++)if(fin[k*n+q]<INF)return true;}return false;};
 const dropped=stops.map((s,i)=>i).filter(i=>!done.has(i)).map(i=>{const s=stops[i];
  const direct=t0+travel(start,s);const earliest=Math.max(direct,s.open)+s.service;
  let reason;
  if(s.service>lim(s)-s.open&&lim(s)-s.open<s.service)reason=`window ${fmt(s.open)}-${fmt(lim(s))} is shorter than the ${s.service} min service`;
  else if(earliest>lim(s))reason=`even going there first you finish ${fmt(earliest)}, after it ${s.deadline!=null&&s.deadline<s.close?'cuts off':'closes'} at ${fmt(lim(s))}`;
  else if(fitsSomePlan(i))reason=`another choice of ${bc} errands includes it; this plan was picked because it gets you home sooner`;
  else reason=`feasible alone (done ${fmt(earliest)} by ${fmt(lim(s))}), but every plan that includes it gets fewer errands done`;
  return{id:s.id,reason};});
 const homeAt=timeline.length?t+travel(pos,start):t0;
 return{order:timeline.map(x=>x.id),timeline,finish:bf<INF?bf:t0,home:homeAt,complete:dropped.length===0,dropped};
}
export const fmt=x=>{const m=Math.round(x);return `${String(Math.floor(m/60)).padStart(2,'0')}:${String(m%60).padStart(2,'0')}`;};

// Baseline a person might follow: visit stops in the given order, skipping any that no longer fit.
export function followOrder(start,stops,t0,order){
 let t=t0,pos=start;const done=[],missed=[];
 for(const id of order){const s=stops.find(x=>x.id===id);const a=t+travel(pos,s);const b=Math.max(a,s.open)+s.service;
  if(b<=lim(s)){done.push(id);t=b;pos=s;}else missed.push(id);}
 return{done,missed,home:done.length?t+travel(pos,start):t0};}
