// usage: node make_hub.mjs hosts.json out/hub   (hosts.json: {"hub":"origin","peers":{id:"origin"}} )
import fs from 'node:fs';import path from 'node:path';import {execFileSync} from 'node:child_process';
const [hostsPath,out]=process.argv.slice(2);
const H=JSON.parse(fs.readFileSync(hostsPath,'utf8'));
const ROOT=path.resolve(path.dirname(new URL(import.meta.url).pathname),'..');const SK=process.env.SKILL_DIR||'/workspace/agentic-web-ref/agentic-web/skills/agentify-website';
// Newer agentify-website tools (spec main from Dec 11, 2026) want each agent to list its website_* tools;
// older ones add them from actions.agentTools and refuse them in an agent's list. Support both.
const perAgentTools=fs.readFileSync(SK+'/scripts/build_network.mjs','utf8').includes('no agent lists website_');
const ids=Object.keys(H.peers);
const cfg=Object.fromEntries(ids.map(i=>[i,JSON.parse(fs.readFileSync(`${ROOT}/peers/${i}.json`,'utf8'))]));
fs.rmSync(out,{recursive:true,force:true});fs.mkdirSync(out,{recursive:true});
fs.cpSync(SK+'/runtime',out+'/runtime',{recursive:true});
for(const f of ['script.js','site-actions.js','index.html','styles.css'])fs.copyFileSync(`${ROOT}/hubsrc/${f}`,`${out}/${f}`);
fs.copyFileSync(ROOT+'/spike/planner.mjs',out+'/planner.mjs');
const w=(f,s)=>fs.writeFileSync(path.join(out,f),s);
const STARTS=[{id:"home_north",name:"Home (north side)",lat:32.8184,lon:34.9885},{id:"home_south",name:"Home (south side)",lat:32.8152,lon:34.9890},{id:"office",name:"Office (east side)",lat:32.8190,lon:34.9930}];
w('peers.js',`export const PEERS=${JSON.stringify(ids.map(i=>({id:i,name:cfg[i].name,base:H.peers[i],network:cfg[i].network})))};\nexport const STARTS=${JSON.stringify(STARTS)};\n`);
fs.copyFileSync(ROOT+'/hubsrc/osm.mjs',out+'/osm.mjs');
fs.copyFileSync(ROOT+'/hubsrc/claim.mjs',out+'/claim.mjs');
w('claim-files.json',JSON.stringify(fs.readdirSync(out+'/runtime',{withFileTypes:true}).filter(e=>e.isFile()).map(e=>e.name)));
w('favicon.svg','<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect width="24" height="24" rx="5" fill="#1f3fbf"/><circle cx="6" cy="18" r="2.2" fill="#fff"/><circle cx="18" cy="6" r="2.2" fill="#fff"/><path d="M6 15.8C6 9 12 13 12 8.5c0-2 1-3 4-3" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/></svg>');
w('links.json',JSON.stringify({version:1,networks:{errand_run:{}}},null,2));
// assistant mount from the skill's template, with the page's confirm hook and our dialog text
let site=fs.readFileSync(SK+'/templates/site.js','utf8')
 .replace('import { App } from "./script.js";','import { App } from "./script.js";')
 .replace(/"<irreversible_action>": \{[\s\S]*?\n    \},/, `"save_plan": {\n      title: "Save this plan?",\n      sentence: "This saves the route in this tab with a run code. It books nothing at any shop.",\n      confirm: "Save plan",\n      decline: "Not now",\n    },`)
 .replace(/static GREETING = "[^"]*";/,'static GREETING = "Tell me what you need to do and when you can leave. I plan with the same exact solver as the form above.";');
w('site.js',site);
const peerUrls=ids.map(i=>`${H.peers[i]}/${cfg[i].network}`);
const man={brand:"Errand Run Assistant",networks:[{name:"errand_run",front_man:"errand_planner",hocon:"./errand_run.network.json",description:"Plan a run of errands from each shop's own hours.",tags:["agentified-website"],
 sample_queries:["I need the bakery, pharmacy and post counter. I leave at 9:30. What order?","Add the cobbler and leave at 12:30. What no longer fits?","Ask the bakery what its last pickup is.","Can you book the bakery's sourdough for me?"]}],
 llm_router:{base_url:"https://api.otari.ai/api/v1",mock:false,byok_router:"https://api.otari.ai/api/v1"},
 allowed_peers:[...new Set(ids.map(i=>new URL(H.peers[i]).origin))],peer_policy:{mode:"closed",deny_origins:[],note:"Calls only the four demo shops in allowed_peers, after the visitor agrees, plus page-local actions."},
 agent_mcp:{protocol:"nsdeploy-agent-mcp/v1",network:"errand_run",front_man:"errand_planner",available:false,reason:"This is a static bundle; a public MCP facade requires an application host."},theme:{primary:"#1f3fbf"},
 linking:{protocol:"nsdeploy-link/v1",exports:[{network:"errand_run",front_man:"errand_planner",aliases:["errand_run","errand_planner"],url:"errand_run"}],imports:[],link_updates:{mode:"browser-local"}},
 deployment:{mode:"static",self_contained_runtime:true,browser_mock:false,direct_byok:true,direct_mcp_requires_cors:true,public_mcp_facade:false},
 actions:{version:1,module:"./site-actions.js",bridge:"./bridge/action-bridge.html",agentTools:["get_errand_state","plan_route","save_plan"]}};
w('agent-manifest.json',JSON.stringify(man,null,2));
let h=fs.readFileSync(SK+'/templates/network.hocon','utf8');
const start=h.indexOf('"tools": [');
const labels=ids.map(i=>`        "${H.peers[i]}/${cfg[i].network}": "${cfg[i].name.replace(' (demo peer)','')}"`).join(',\n');
let head=h.slice(0,start)
 .replace(/"TODO: one sentence on what visitors[^"]*"/,'"Plan a run of errands from each shop\'s own hours."')
 .replace(/"TODO: a question answered[^"]*"/,`"${man.networks[0].sample_queries[0]}"`)
 .replace(/"TODO: a request that changes[^"]*"/,`"${man.networks[0].sample_queries[1]}"`)
 .replace(/"TODO: a request that ends[^"]*"/,`"${man.networks[0].sample_queries[2]}"`)
 .replace(/"TODO: a request the site cannot do[^"]*"/,`"${man.networks[0].sample_queries[3]}"`)
 .replace(/"<partner_network_url>": "<partner_name>"/,labels)
 .replaceAll('<Site name>','Errand Run').replaceAll('<network_name>','errand_run')
 .replace(/TODO: list what this site cannot do[^\n]*\n/,'This site cannot book, reserve or pay anything at a shop, or deliver. It plans the order of visits and saves the plan in this tab. The shops are demo sites with synthetic hours; say so when asked if they are real.\n')
 .replaceAll('website_<read_action>','website_get_errand_state');
const tools=`"tools": [
 {"name":"errand_planner","function":{"description":"Plans the order of a visitor's errands from each shop's own hours and answers questions about the shops.","parameters":{"type":"object","properties":{"request":{"type":"string","description":"The request in plain language."}},"required":["request"]}},
 "instructions":"""
You are the assistant on the {site_name} website. You help a visitor fit several errands at nearby demo shops into one outing.
{grounding_rules}
How to work:
- Call website_get_errand_state first to see the shops, their hours and the start places.
- To plan or re-plan, call website_plan_route with shop ids, a start time and optionally a start place. Never pass hours or travel times: the tool reads each shop's own site and solves exactly. Report the route times and the reason for every errand left out, from the result only.
- Save the plan only when the visitor asks, with website_save_plan and the latest version. It saves in this tab and books nothing.
${ids.map(i=>`- For a question only ${cfg[i].name.replace(' (demo peer)','')} can answer, such as its policies or items, ask ${new URL(H.peers[i]+'/'+cfg[i].network).pathname.slice(1).replace(/[^a-zA-Z0-9]+/g,'_')}.`).join('\n')}
- Never invent a shop's answer.
{partner_rules}
{cruse_rules}
""","tools":[${perAgentTools?'"website_get_errand_state","website_plan_route","website_save_plan",':''}${peerUrls.map(u=>`"${u}"`).join(',')}]}
]}
`;
w('errand_run.hocon',head.replace(/,\s*\n(\s*)\},\s*\n\s*"commondefs"/,'\n$1},\n    "commondefs"')+tools);
console.log(execFileSync('node',[SK+'/scripts/build_network.mjs',path.join(out,'errand_run.hocon'),'--manifest',path.join(out,'agent-manifest.json')],{encoding:'utf8'}).split('\n').filter(l=>/ERROR|FAILED|OK|WARN/.test(l)).join('\n'));
