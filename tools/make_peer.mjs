// usage: node make_peer.mjs peers/<id>.json out/<id> ; builds a peer site from the skill runtime
import fs from 'node:fs';import path from 'node:path';import {execFileSync} from 'node:child_process';
const [cfgPath,out]=process.argv.slice(2);const c=JSON.parse(fs.readFileSync(cfgPath,'utf8'));
const SK=process.env.SKILL_DIR||'/workspace/agentic-web-ref/agentic-web/skills/agentify-website';
// Newer agentify-website tools (spec main from Dec 11, 2026) want each agent to list its website_* tools;
// older ones add them from actions.agentTools and refuse them in an agent's list. Support both.
const perAgentTools=fs.readFileSync(SK+'/scripts/build_network.mjs','utf8').includes('no agent lists website_');
fs.rmSync(out,{recursive:true,force:true});fs.mkdirSync(path.join(out,'bridge'),{recursive:true});
fs.cpSync(SK+'/runtime',out+'/runtime',{recursive:true});
const w=(f,s)=>fs.writeFileSync(path.join(out,f),s);
const data=`export const SHOP=${JSON.stringify({id:c.id,name:c.name,errand:c.errand,lat:c.lat,lon:c.lon,open:c.open,close:c.close,pickupDeadline:c.pickupDeadline,serviceMinutes:c.service,holdsPerHour:c.holdsPerHour,items:c.items,demo:true},null,2)};\n`;
w('shop-data.js',data);w('bridge/shop-data.js',data);
const act=(imp)=>`import { SHOP } from "${imp}";
const hm=s=>{const [h,m]=s.split(":").map(Number);return h*60+m;};
export function readShop(){return {demo:true,notice:"Demo peer with synthetic hours. Not a real business.",shop:SHOP.id,name:SHOP.name,errand:SHOP.errand,lat:SHOP.lat,lon:SHOP.lon,
 openMinute:hm(SHOP.open),closeMinute:hm(SHOP.close),pickupDeadlineMinute:hm(SHOP.pickupDeadline),serviceMinutes:SHOP.serviceMinutes,
 hours:SHOP.open+"-"+SHOP.close,pickupDeadline:SHOP.pickupDeadline,items:SHOP.items};}
export const def=(extra={})=>({name:"get_shop_state",description:"Read this shop's opening hours, pickup deadline, minutes needed at the counter, location and items. Values are minutes since midnight. Changes nothing. Call before answering about hours or planning a visit.",effect:"read",inputSchema:{type:"object",properties:{},additionalProperties:false},execute:readShop,...extra});
`;
w('site-actions.js',act('./shop-data.js')+`export function registerActions(actions){actions.register(def());}\n`);
w('bridge/bridge-actions.js',act('./shop-data.js')+`export function registerActions(actions){actions.register(def({availability:"bridge",callerOrigins:["*"]}));}\n`);
w('index.html',`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${c.name}</title></head><body><h1>${c.name}</h1><p>${c.errand}. Open ${c.open}-${c.close}, pickup until ${c.pickupDeadline}.</p><p id="notice">Demo peer for Errand Run: synthetic hours, not a real business.</p><script type="module" src="site-actions.js"></script></body></html>\n`);
w('links.json',JSON.stringify({version:1,networks:{[c.network]:{}}},null,2));
const man={brand:c.name+" Assistant",networks:[{name:c.network,front_man:c.front,hocon:`./${c.network}.network.json`,description:`Ask ${c.name} about hours, pickup deadline and items.`,tags:["agentified-website"],sample_queries:["What are your hours and when is the last pickup?","Can I order delivery to my house?"]}],
 llm_router:{base_url:"https://api.otari.ai/api/v1",mock:false,byok_router:"https://api.otari.ai/api/v1"},allowed_peers:[],peer_policy:{mode:"closed",deny_origins:[],note:"Local agents and page-local actions only."},
 agent_mcp:{protocol:"nsdeploy-agent-mcp/v1",network:c.network,front_man:c.front,available:false,reason:"This is a static bundle; a public MCP facade requires an application host."},theme:{primary:"#8a4b14"},
 linking:{protocol:"nsdeploy-link/v1",exports:[{network:c.network,front_man:c.front,aliases:[c.network,c.front],url:c.network}],imports:[],link_updates:{mode:"browser-local"}},
 deployment:{mode:"static",self_contained_runtime:true,browser_mock:false,direct_byok:true,direct_mcp_requires_cors:true,public_mcp_facade:false},
 actions:{version:1,module:"./site-actions.js",bridge:"./bridge/action-bridge.html",agentTools:["get_shop_state"]}};
w('agent-manifest.json',JSON.stringify(man,null,2));
let h=fs.readFileSync(SK+'/templates/network.hocon','utf8');
const tmpl=h;
// build hocon: keep template's shared rules, replace front agent, drop specialist
const start=h.indexOf('"tools": [');
let head=h.slice(0,start).replace(/"TODO: one sentence on what visitors[^"]*"/,`"Ask ${c.name} for hours, pickup deadline and items."`)
 .replace(/"TODO: a question answered[^"]*"/,'"What are your hours and when is the last pickup?"')
 .replace(/\s*"TODO: a request that changes[^"]*",?/,'').replace(/\s*"TODO: a request that ends[^"]*",?/,'')
 .replace(/"TODO: a request the site cannot do[^"]*"/,'"Can I order delivery to my house?"')
 .replace(/\s*"<partner_network_url>": "<partner_name>"\s*/,'').replaceAll('<Site name>',c.name).replaceAll('<network_name>',c.network)
 .replace(/TODO: list what this site cannot do[^\n]*\n/,'This site cannot take payment, deliver or reserve items; it only publishes hours, pickup deadline and items.\n')
 .replace('website_<read_action>','website_get_shop_state').replace('website_<read_action>','website_get_shop_state');
head=head.replace(/,\s*\n(\s*)\},\s*\n\s*"commondefs"/,'\n$1},\n    "commondefs"');
const tools=`"tools": [
 {"name":"${c.front}","function":{"description":"Answers questions about ${c.name}: hours, pickup deadline, items.","parameters":{"type":"object","properties":{"request":{"type":"string","description":"The request in plain language."}},"required":["request"]}},
 "instructions":"""
You are the assistant on the {site_name} website, a demo peer with synthetic hours for the Errand Run hackathon project. Say it is a demo when asked if it is real.
{grounding_rules}
How to work:
- For hours, pickup deadline, items or location call website_get_shop_state and report its values.
{cruse_rules}
""","tools":${perAgentTools?'["website_get_shop_state"]':'[]'}}
]}
`;
w(c.network+'.hocon',head+tools);
console.log(execFileSync('node',[SK+'/scripts/build_network.mjs',path.join(out,c.network+'.hocon'),'--manifest',path.join(out,'agent-manifest.json')],{encoding:'utf8'}));
