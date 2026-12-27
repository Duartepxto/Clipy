// Uma equipa de demonstração com conversas, rotinas e projetos inventados (usada por scripts/media.mjs).
import fs from 'node:fs';import path from 'node:path';
export function seed(H,WS){
fs.mkdirSync(H,{recursive:true});const f=path.join(H,'state.json'),s=JSON.parse(fs.readFileSync(new URL('./team.json',import.meta.url),'utf8'));
for(const a of s.agents){a.cwd=path.join(WS,a.name);fs.mkdirSync(a.cwd,{recursive:true})}
const N=Date.now(),m=60000,h=60*m;
const A=Object.fromEntries(s.agents.map(a=>[a.name,a]));let n=0;const id=p=>p+'_demo'+(++n);
const ph={version:0};const T=(ag,title,ago,items,x={})=>{const t={id:id('th'),agentId:A[ag].id,title,engineSessionId:null,createdAt:N-ago-h,updatedAt:N-ago,origin:{kind:'user'},...x};if(items.at(-1).kind!=='turn')items=[...items,{kind:'turn',durationMs:38000,costUsd:.05,tokens:9000,estimated:true}];s.threads.push(t);fs.mkdirSync(path.join(H,'threads'),{recursive:true});fs.writeFileSync(path.join(H,'threads',t.id+'.jsonl'),items.map((i,k)=>JSON.stringify({id:id('it'),ts:N-ago-(items.length-k)*20000,...i})).join('\n')+'\n');return t};
const tool=(name,title,category,o={})=>({kind:'tool',toolId:id('tl'),name,title,status:'ok',category,...o});
s.threads=[];s.artifacts=[];
const mx=T('Max','Launch page',4*m,[
{kind:'user',text:'The launch page is missing the pricing table. Can you add it and make sure nothing breaks?'},
tool('Read','Read index.html','read',{paths:['index.html']}),tool('Read','Read pricing.json','read',{paths:['pricing.json']}),
{kind:'text',text:'The page has a slot for it already. I’ll build the table from `pricing.json`, so prices only live in one place.'},
tool('Edit','Edited index.html','edit',{paths:['index.html']}),tool('Edit','Edited styles.css','edit',{paths:['styles.css']}),tool('Bash','Ran npm test','run',{input:'npm test',output:'118 passed, 0 failed'}),
{kind:'text',text:'Done. The table is in, on phone and desktop, and all **118 tests** pass.\n\n- Three plans, read from `pricing.json`\n- The yearly price shows the saving\n- Works with the keyboard\n\nIris is checking it now. Want me to publish when she is happy?'},
{kind:'turn',durationMs:94000,costUsd:.21,tokens:48200,estimated:true},
{kind:'user',text:'Yes, publish it once Iris says it’s fine.'},
{kind:'handoff',toAgentId:A.Iris.id,fromAgentId:A.Max.id,text:'Check the pricing table on phone and desktop',status:'done',result:'Looks right on both. One label was cut off at 320 px, I fixed it.',agentName:'Iris'},
{kind:'text',text:'Iris fixed one label that was cut off on small phones. Everything is green.'}]);
T('Max','Speed up the build',26*h,[{kind:'user',text:'Why is the build so slow?'},{kind:'text',text:'Images were being resized on every build. Now they are cached: 74 s down to 11 s.'}]);
T('Max','Weekly dependencies',3*24*h,[{kind:'user',text:'Update the dependencies'},{kind:'text',text:'Updated 14 packages. Tests pass.'}]);
T('Iris','Pricing table on small phones',9*m,[{kind:'user',text:'Check the pricing table on phone and desktop'},{kind:'text',text:'One label was cut off at 320 px. Fixed.'}]);
T('Nova','What customers ask first',38*m,[{kind:'user',text:'What do new customers ask in the first week?'},tool('WebSearch','Searched 6 sources','web'),{kind:'text',text:'Most ask three things: how to connect their computer, what an agent can touch, and what it costs.'}]);
T('Memo','Monday notes',2*h,[{kind:'user',text:'Turn my notes into a list'},{kind:'text',text:'Five decisions and three open questions. Saved in notes/monday.md.'}]);
T('Mila','Emails to answer',50*m,[{kind:'user',text:'Anything urgent?'},{kind:'text',text:'Three emails need an answer today. The one from the printer is the most urgent.'}]);
T('Clipy','Set up the team',28*h,[{kind:'user',text:'Set up a team for the launch'},{kind:'text',text:'Max leads Engineering, Nova leads Research. I’ll keep an eye on everyone.'}]);
const ch=T('Max','#launch',12*m,[{kind:'user',text:'How are we doing for Friday?'},{kind:'text',from:A.Max.id,text:'The page is ready. Waiting for the last check.'},{kind:'text',from:A.Nova.id,text:'The three questions people ask most are now in the FAQ.'}],{origin:{kind:'agent',agentId:A.Max.id}});s.threads=s.threads.filter(t=>t.id!==ch.id);
s.channels=[{id:id('ch'),name:'launch',memberIds:[A.Max.id,A.Nova.id,A.Iris.id],rule:'everyone',leadId:A.Max.id,threadId:ch.id,createdAt:N-3*24*h}];
fs.writeFileSync(path.join(A.Max.cwd,'dashboard.html'),`<!doctype html><meta charset=utf-8><body style="margin:0;padding:36px;font:15px system-ui;background:#fbf8f1;color:#1c1912"><h1 style="margin:0 0 4px">Launch, week 3</h1><p style="color:#6d6656">Signups are up 18%</p><div style="display:flex;gap:12px;align-items:flex-end;height:180px;margin-top:28px">${[30,42,38,55,61,74,92].map(v=>`<i style="flex:1;height:${v}%;background:#e98f3c;border-radius:6px 6px 0 0"></i>`).join('')}</div>`);
for(const f of['index.html','styles.css','pricing.json','notes.md'])fs.writeFileSync(path.join(A.Max.cwd,f),'# '+f+'\n');
s.artifacts=[{id:id('ar'),agentId:A.Max.id,threadId:mx.id,title:'Launch dashboard',note:'Signups are up 18% this week',kind:'file',path:path.join(A.Max.cwd,'dashboard.html'),mime:'text/html',look:false,createdAt:N-30*m}];
const R=(ag,title,schedule,o={})=>({id:id('rt'),agentId:A[ag].id,title,prompt:title,schedule,enabled:true,lastRunAt:N,createdAt:N-9*24*h,...o});const wd=[1,2,3,4,5];
s.routines=[R('Mila','Morning summary',{kind:'daily',time:'08:30',days:wd}),R('Max','Check the builds',{kind:'interval',minutes:60},{quiet:true,light:true,lastRunAt:N}),R('Clipy','Team stand-up',{kind:'daily',time:'10:30',days:[1,4]}),R('Nova','Industry news',{kind:'daily',time:'18:00',days:[1,3,5]}),R('Iris','Test the live site',{kind:'daily',time:'14:00',days:[2,5]}),R('Memo','Tidy the notes',{kind:'daily',time:'16:30',days:[5]}),R('Nova','Weekly reading',{kind:'daily',time:'11:00',days:[6]})];
s.projects=[{id:id('pr'),name:'Launch site',path:A.Max.cwd,notes:'',createdAt:N-9*24*h},{id:id('pr'),name:'Research notes',path:A.Nova.cwd,notes:'',createdAt:N-6*24*h}];
s.agents.forEach(a=>{a.approvals=a.name==='Max'?'ask':'edits'});
for(const[t,x]of[['Engineering','# Engineering — team notes\n\n- The launch is on Friday. Nothing ships after Thursday at 18:00.\n- Prices live in pricing.json, never in the page.\n- Max reviews, Iris tests on a small phone before anything goes live.\n'],['Research','# Research — team notes\n\n- Always link the source.\n']]){const d=path.join(WS,'_teams',t);fs.mkdirSync(path.join(d,'shared'),{recursive:true});fs.writeFileSync(path.join(d,'TEAM.md'),x)}
fs.writeFileSync(f,JSON.stringify(s));
}
