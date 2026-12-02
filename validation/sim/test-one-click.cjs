// Exercise the real transport and result binding without making paid or network calls.
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const root=path.resolve(process.argv[2] || path.join(__dirname,".."));
const helper=fs.existsSync(path.join(root,"companion-helper")) ? path.join(root,"companion-helper") : path.join(root,"helper");
const uiPath=fs.existsSync(path.join(root,"dist")) ? path.join(root,"dist","trial-ui.js") : path.join(root,"run-ui.js");
const read=file=>fs.readFileSync(file,"utf8");
const source="https://naru-verse.github.io/arena-atlas/";
const provider="https://nikke-synergy.com/arena-ex-s_en";
const id="fb230389-dfcf-4283-9c64-64e27e874e50";
const packet={format:"arena-atlas.matchup.v1",mode:"rookie",lane:1};
for (const role of ["attacker","defender"]) packet[role]={slots:Array.from({length:5},(_,i)=>({position:i+1,name:role+i,id:role+i}))};
const result={schema:"arena-atlas.synergy-results.v1",batches:[{attackWins:7,defenseWins:3}]};
async function transport(){
  const saved={},tabMap=new Map([[1,{id:1,active:true}]]), deliveries=[], handlers={};
  const chrome={
    runtime:{onMessage:{addListener:fn=>{handlers.handle=fn;}}},
    storage:{session:{get:async k=>k==null?{...saved}:{[k]:saved[k]},set:async o=>Object.assign(saved,o),remove:async k=>{delete saved[k];}}},
    tabs:{onRemoved:{addListener:fn=>{handlers.closed=fn;}},
      create:async()=>{const t={id:5,active:true};tabMap.set(5,t);return t;},
      get:async k=>{if(!tabMap.has(k))throw Error();return tabMap.get(k);},
      update:async (k,p)=>Object.assign(tabMap.get(k),p),
      remove:async k=>tabMap.delete(k),
      sendMessage:async (tab,message,options)=>deliveries.push({tab,message,options})}
  };
  const context={chrome,URL,AtlasReceiptCore:{supportsURL:url=>new URL(url).origin+new URL(url).pathname===provider}};
  const startWorker=()=>vm.runInNewContext(read(path.join(helper,"delivery.js")),context);
  const call=(m,s)=>new Promise(resolve=>handlers.handle(m,{frameId:0,...s},resolve));
  const a={tab:{id:1},url:source,documentId:"source-1"};
  const b={tab:{id:5,active:true},url:provider+"#atlas-trial="+id,documentId:"provider-5"};
  startWorker();
  assert.equal((await call({type:"launch",id,packet},{...a,url:"https://example.org/"})).ok,false);
  assert.equal((await call({type:"launch",id,packet},a)).ok,true);
  assert.equal(tabMap.get(5).url,b.url);
  assert.equal((await call({type:"launch",id,packet},a)).ok,false);
  assert.equal((await call({type:"claim",id},{...b,tab:{id:99}})).packet,undefined);
  assert.equal((await call({type:"claim",id},b)).packet.format,packet.format);
  startWorker();
  await call({type:"done",id,receipt:result,assumptions:["test preset"]},{...b,documentId:"wrong"});
  assert.equal(deliveries.at(-1).message.update.type,"progress");
  await call({type:"done",id,receipt:result,assumptions:["test preset"]},b);
  assert.equal(deliveries.at(-1).message.update.type,"done");
  assert.equal(deliveries.at(-1).options.documentId,a.documentId);
  assert.equal(deliveries.at(-1).tab,1);
  assert.equal(Object.keys(saved).length,0);
  await call({type:"launch",id,packet},a);
  await handlers.closed(5);
  assert.equal(deliveries.at(-1).message.update.type,"failed");
  assert.ok(deliveries.at(-1).message.update.message.includes("closed"));
}
async function card(){
  class Custom extends Event {constructor(type,input){super(type);this.detail=input.detail;}}
  const window=new EventTarget(), document={documentElement:{dataset:{atlasExsHelper:"1.2"}},createElement:()=>({})};
  const all=read(uiPath);
  vm.runInNewContext(all.slice(all.indexOf("// Initiate a native EX-S x10 trial")), {window,document,CustomEvent:Custom,setTimeout,clearTimeout});
  const button={dataset:{atlasGrant:id}}, list={replaceChildren(...wire){this.items=wire;}}, detail={querySelector:()=>list};
  const status={dataset:{runLane:"0"},parentElement:{querySelector:s=>s==="[data-run-builds]"?detail:button}};
  const cards={isConnected:true,querySelectorAll:()=>[status]};let stats,imports=0;
  const board={duels:[{id:"correct",handoff:{packet}}],attackOptions:[{ids:["correct"]}],get:()=>stats,
    importReceipt(duel,receipt,provider,warnings) {
      assert.equal(duel,"correct");assert.equal(provider,"synergy-ex-s");
      assert.equal(receipt.batches[0].attackWins,7);assert.equal(warnings[0],"DEF simulated CP 210,000 (Atlas 220,000).");
      stats={losses:7,wins:3,games:10,warnings};imports++;return {ok:true,added:1};
    }};
  const ctrl=window.ArenaOneClick.create(board,()=>{});
  ctrl.mount(cards,0);
  let outbound;window.addEventListener("atlas-exs-run",e=>{outbound=JSON.parse(e.detail);});
  ctrl.run(0,0,button);assert.equal(outbound.id,id);assert.deepEqual(outbound.packet,packet);assert.equal(button.disabled,true);
  const update=value=>window.dispatchEvent(new Custom("atlas-exs-update",{detail:JSON.stringify(value)}));
  update({id:"unrelated",type:"done",receipt:result});assert.equal(imports,0);
  update({id,type:"progress",message:"Working"});assert.equal(status.textContent,"Working");
  update({id,type:"done",receipt:result,assumptions:[...Array.from({length:24},(_,i)=>"Test preset "+i),"DEF simulated CP 210,000 (Atlas 220,000).","ATK simulated CP 190,000 (Atlas 195,000)."]});
  assert.equal(imports,1);assert.equal(button.disabled,false);assert.match(status.textContent,/7 attacking wins and 3 defending wins/);assert.match(status.textContent,/DEF simulated CP 210,000/);
  assert.match(status.textContent,/ATK simulated CP 190,000/);assert.equal(list.items.length,26);assert.equal(detail.hidden,false);
  update({id,type:"done",receipt:result});assert.equal(imports,1);
  delete document.documentElement.dataset.atlasExsHelper;ctrl.run(0,0,button);assert.match(status.textContent,/Install or reload/);assert.equal(imports,1);
}
Promise.all([transport(),card()]).then(()=>console.log("PASS one-click session transport, same-document/duel receipt binding, missing extension and native action counts")).catch(err=>{console.error(err);process.exitCode=1;});
