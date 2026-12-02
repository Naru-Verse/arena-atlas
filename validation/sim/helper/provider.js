// Drive the public English EX-S duel controls and observe its own ten-fight report.
(() => {
  "use strict";
  const core = globalThis.AtlasReceiptCore;
  const clean = text => String(text ?? "").replace(/\s+/g," ").trim();
  const key = text => clean(text).normalize("NFKD").replace(/\p{M}/gu,"").toLowerCase().replace(/[^\p{L}\p{N}]/gu,"");
  const shown = el => !!el?.getClientRects().length && getComputedStyle(el).visibility !== "hidden";
  const all = (root, selector) => Array.from(root.querySelectorAll(selector));
  const visible = (root, selector) => all(root,selector).filter(shown);
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  async function until(read, timeout, message, delay = 100) {
    const deadline = Date.now()+timeout;
    do {
      const result = read();
      if (result) return result;
      await pause(delay);
    } while (Date.now() < deadline);
    throw Error(message);
  }
  const draftKey = "arena-atlas:exs:working-draft:v1";
  // The provider initially renders partial teams while its data loads. Only
  // this fully hydrated built-in example matched two independent clean profiles.
  const starterId = "sha256:0ecfe0f24b5cde8bf9b1e85bcecbca33408c6846058efa1ff43445d412f1cfbe";
  const roleNames = {defender:"DEF",attacker:"ATK"};
  const slots = set => visible(set,".character-grid .character-slot");
  function teams() {
    const sets = visible(document,"#sets .set");
    if (sets.length !== 2) return null;
    const result = {};
    for (const [role,label] of Object.entries(roleNames)) {
      const matches = sets.filter(set => clean(set.querySelector(".set-role-label")?.textContent) === label);
      if (matches.length !== 1 || slots(matches[0]).length !== 5) return null;
      result[role] = matches[0];
    }
    return result;
  }
  const portrait = slot => clean(slot.querySelector(".character-image img")?.alt);
  function controls(root, outsideSlots = false) {
    return visible(root,"select,input[type=number],input[type=range],input[type=checkbox],input[type=radio]")
      .filter(el => !outsideSlots || !el.closest(".character-slot"))
      .map(el => [el.classList.item(0) || el.type, el.tagName === "SELECT" ? clean(el.selectedOptions[0]?.textContent) :
        /checkbox|radio/.test(el.type) ? el.checked : el.value]);
  }
  function snapshot() {
    const sides = teams();
    if (!sides) throw Error("The English EX-S duel no longer has one DEF and one ATK team with five slots.");
    const saved = [sides.defender,sides.attacker].map(set => ({
      slots: slots(set).map(slot => {
        const field = selector => clean(visible(slot,selector)[0]?.innerText);
        const gear = visible(slot,".equip-slot,.equip-option-trigger").map(el => [clean(el.innerText),
          visible(el,"img").map(img => [clean(img.alt),new URL(img.src,location.href).pathname])]);
        return {name:portrait(slot),cp:field(".combat-power"),stats:field(".final-info"),
          cube:field(".cube-trigger"),controls:controls(slot),gear};
      }), settings:controls(set,true)
    }));
    return {defense:saved[0].slots.map(s=>s.name),attack:saved[1].slots.map(s=>s.name),
      fingerprint:JSON.stringify(saved),cp:saved.map(team => {
        const cps=team.slots.map(slot=>/^Combat Power\s+([\d,]+)$/i.exec(slot.cp)?.[1]);
        return cps.every(Boolean) ? cps.reduce((sum,n)=>sum+Number(n.replace(/,/g,"")),0) : null;
      })};
  }
  async function digest(text) {
    const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text));
    return "sha256:"+Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,"0")).join("");
  }
  function choose(select, value) {
    if (!select || select.disabled || !Array.from(select.options).some(option=>option.value===value)) return false;
    if (select.value !== value) {
      select.value=value;
      select.dispatchEvent(new Event("change",{bubbles:true}));
    }
    return select.value===value;
  }
  function getSlot(role,index) {
    const sides=teams();
    if (!sides) throw Error("EX-S changed its team controls during setup.");
    return slots(sides[role])[index];
  }
  function closePicker() {
    const close=document.querySelector("#modalClose");
    if(shown(close)) close.click();
  }
  async function pickCharacter(role,index,unit,check) {
    const stage = getSlot(role,index).querySelector(".type-select");
    if (!stage) throw Error("The EX-S Burst stage selector is unavailable.");
    const stageValues=Array.from(stage.options,o=>o.value).filter(Boolean);
    const stageKey=({"1":"i","2":"ii","3":"iii","all":"λ"})[key(unit.stage)] || key(unit.stage);
    const preferred=stageValues.find(value=>key(value)===stageKey) || stage.value;
    const stages=[...new Set([preferred,...stageValues].filter(Boolean))];
    for (const value of stages) {
      check();
      if (key(portrait(getSlot(role,index))) === key(unit.name)) return;
      if (!choose(getSlot(role,index).querySelector(".type-select"),value)) continue;
      getSlot(role,index).querySelector(".character-image")?.click();
      const dialog=await until(()=>visible(document,"#characterModal")[0],2500,"EX-S could not open the character list.");
      // EX-S renders the overlay first, then its tab bar and character cards.
      const tabs=await until(()=>{
        const bar=visible(dialog,".tab-button");
        return bar.length && all(dialog,".modal-character img[alt]").length && bar;
      },4000,"EX-S did not finish loading its character choices.");
      for (const tab of tabs) {
        check(); tab.click();
        await pause(65);
        const candidates=visible(dialog,".character-grid-modal.active .modal-character");
        const matches=candidates.filter(card=>key(card.querySelector("img[alt]")?.alt)===key(unit.name));
        if (matches.length>1) throw Error("EX-S lists more than one character matching "+unit.name+".");
        if (!matches.length) continue;
        matches[0].click();
        await until(()=>key(portrait(getSlot(role,index)))===key(unit.name),3000,"EX-S did not confirm "+unit.name+" in "+roleNames[role]+" P"+(index+1)+".");
        await until(()=>!shown(dialog),2500,"EX-S did not close the character list after selection.");
        return;
      }
      closePicker();
      await until(()=>!shown(dialog),2500,"EX-S did not close the character list.");
    }
    throw Error("EX-S does not offer "+unit.name+" in its current English character lists. No fights were counted.");
  }
  const cubeLabels={tempering:"Reduction",vigor:"HP",quantum:"Quantum",adjutant:"Charge Spd",resilience:"Reload Spd",
    bastion:"Ammo Charge",assault:"Hit Rate",onslaught:"Charge DMG",wingman:"Max Ammo"};
  function configureBuild(role,index,unit,assumptions) {
    const where=roleNames[role]+" P"+(index+1)+" "+unit.name;
    const slot=()=>getSlot(role,index);
    const skillSelects=all(slot(),".skill-level-select");
    if (skillSelects.length!==3) throw Error("EX-S did not expose three skill levels for "+where+".");
    for (let i=0;i<3;i++) {
      const level=unit.skillLevels?.[i];
      const setting=level ? [1,4,7,10].reduce((best,n)=>Math.abs(n-level)<Math.abs(best-level)?n:best) : 10;
      if (!choose(all(slot(),".skill-level-select")[i],String(setting)))
        throw Error("EX-S could not set skill "+(i+1)+" for "+where+".");
      if(level && setting!==level) assumptions.add(where+" skill "+(i+1)+" uses EX-S level "+setting+" (requested "+level+").");
    }
    if (!choose(slot().querySelector(".convex-select"),String(unit.core ?? 0)))
      throw Error("EX-S could not represent the dupe/core value for "+where+".");
    if (unit.level && !choose(slot().querySelector(".level-select"),String(unit.level)))
      assumptions.add(where+" uses EX-S level "+(slot().querySelector(".level-select")?.value||"preset")+" (account "+unit.level+").");
    const cube=slot().querySelector(".cube-select"), planned=unit.plannedArenaCube;
    if (!cube) throw Error("EX-S cube setting is unavailable for "+where+".");
    if (planned?.name && !["empty","remove"].includes(unit.cubeAction)) {
      const label=cubeLabels[key(planned.name.replace(/^(?:relic|tactical)\s+|\s+cube$/gi,""))];
      const option=Array.from(cube.options).find(o=>clean(o.textContent)===label+" "+(planned.level||1));
      if (!choose(cube,option?.value || "")) throw Error("EX-S could not apply the cube setting for "+where+".");
      if (!option) assumptions.add(where+" uses no EX-S cube (requested "+planned.name+" "+(planned.level||"level unknown")+").");
      else if (!planned.level) assumptions.add(where+" uses "+planned.name+" level 1; its account level is unknown.");
    } else if (!choose(cube,"")) {
      throw Error("EX-S could not remove the cube for "+where+".");
    }
    if (/skill(?:s)?\s+not\s+(?:yet|implemented)/i.test(slot().innerText)) assumptions.add(where+" has skills EX-S does not implement.");
    if (unit.favoritePhase && unit.favoritePhase!==3) assumptions.add(where+" Favorite Item phase "+unit.favoritePhase+" is not modeled separately.");
  }
  // During calculation EX-S writes the native progress string to its result
  // spans before it gives those spans a layout box. All report copies must agree.
  const reports = () => all(document,".btr-multi-result").map(el=>el.textContent || "");
  const enabled = el => el && !el.disabled && el.getAttribute("aria-disabled")!=="true";
  const graphPending = () => all(document,"li").some(el=>clean(el.textContent)==="The graph is still being calculated. Please press again after it finishes.");
  async function stableBatchButton() {
    let previous=null,since=0;
    return until(()=>{
      const current=visible(document,"button.btr-multi-btn").find(enabled);
      if (!current || current!==previous) {previous=current;since=Date.now();return null;}
      return Date.now()-since>=1400 && current;
    },45000,"EX-S did not finish preparing the native x10 report.");
  }
  const normalizedTeams = (actual,wanted) => actual.every((name,i)=>key(name)===key(wanted[i].name));
  async function execute(packet,status=()=>{}) {
    if (!core?.supportsURL(location.href) || packet?.format!=="arena-atlas.matchup.v1") throw Error("Open a complete Arena Atlas trial in the English Arena EX-S.");
    for (const role of Object.keys(roleNames)) {
      const units=packet[role]?.slots;
      if (units?.length!==5 || units.some((s,i)=>s?.position!==i+1 || !s.name) || new Set(units.map(u=>key(u.name))).size!==5)
        throw Error("Each team must have five distinct Nikkes in P1–P5 order.");
    }
    await until(teams,30000,"EX-S did not load both five-position teams.");
    let edited=false,owned=false;
    const interaction = e => { if(e.isTrusted && e.target instanceof Element && e.target.closest("#sets,#characterModal,#cubeModal,.btr-multi-btn,.sim-battle-launch")) edited=true; };
    const check = () => {if(edited || !core.supportsURL(location.href)) throw Error("The simulator was edited during this Atlas trial. No result was recorded.");};
    for(const type of ["click","input","change","dragstart"]) document.addEventListener(type,interaction,true);
    try {
      let before=snapshot();
      let originalId=await digest(before.fingerprint);
      const known=localStorage.getItem(draftKey);
      const deadline=Date.now()+6000;
      while(originalId!==starterId && originalId!==known && Date.now()<deadline) {
        await pause(250); check();
        before=snapshot();
        originalId=await digest(before.fingerprint);
      }
      if ([...before.defense,...before.attack].some(Boolean) && originalId!==known && originalId!==starterId)
        throw Error("EX-S has a previously populated working draft. Save that draft using EX-S, then open a blank duel before running Atlas. Your current teams were preserved.");
      owned=true;
      const assumptions=new Set(["EX-S supplies equipment, affection and collection settings and calculates CP. Unknown skills use level 10, unknown dupe/core uses zero and unknown cubes are empty. Atlas ammo and Overload rolls are not imported."]);
      for (const role of Object.keys(roleNames)) {
        for (const [i,unit] of packet[role].slots.entries()) {
          check(); status("Preparing "+roleNames[role]+" P"+(i+1)+" · "+unit.name);
          await pickCharacter(role,i,unit,check);
          configureBuild(role,i,unit,assumptions);
        }
        if (!choose(teams()[role].querySelector(".simulation-duration-select"),"5400"))
          throw Error("EX-S does not offer the 90-second duration for "+roleNames[role]+".");
      }
      const sides=teams();
      if (!Object.values(sides).every(set=>clean(set.querySelector(".simulation-duration-select")?.selectedOptions[0]?.textContent)==="1m30s"))
        throw Error("EX-S did not retain the 90-second duration for both teams.");
      check();
      status("Opening the EX-S corrected battle report.");
      const launch=visible(document,"button.sim-battle-launch").find(enabled);
      if (!launch) throw Error("EX-S did not enable the corrected battle report for these teams.");
      launch.scrollIntoView({block:"center"});
      launch.click();
      let batch=await stableBatchButton();
      check();
      if (core.report(reports())==="busy") throw Error("Another x10 is already running on this report.");
      const setup=snapshot();
      if (!normalizedTeams(setup.defense,packet.defender.slots) || !normalizedTeams(setup.attack,packet.attacker.slots))
        throw Error("EX-S did not retain the exact ten ordered characters.");
      ["defender","attacker"].forEach((role,i)=>{
        const recorded=packet[role].cp;
        if(setup.cp[i]!=null) assumptions.add(roleNames[role]+" simulated CP "+setup.cp[i].toLocaleString("en-US")+(recorded?" (Atlas "+recorded.toLocaleString("en-US")+")":"")+".");
      });
      if (!batch.isConnected || !shown(batch) || !enabled(batch)) throw Error("The EX-S report changed before the batch could start.");
      status("Starting the native x10 batch at 90 seconds per fight.");
      let observe=core.freshBatch();
      let busy=false,tally=null;
      const sample=()=>{
        const texts=reports();
        if(core.report(texts)==="busy") busy=true;
        tally ||= observe(texts);
      };
      const watcher=new MutationObserver(sample);
      watcher.observe(document.body,{subtree:true,childList:true,characterData:true});
      try {
        const deadline=Date.now()+12*60000, retryUntil=Date.now()+150000;
        const declined=()=>{
          const texts=reports(),buttons=visible(document,"button.btr-multi-btn");
          return texts.length && texts.every(text=>!clean(text)) && buttons.length && buttons.every(enabled) && graphPending();
        };
        while(!tally) {
          observe=core.freshBatch(); busy=false;
          check(); batch.scrollIntoView({block:"center"}); batch.click(); sample();
          await until(()=>{check();sample();return busy || declined();},20000,"EX-S did not confirm a new x10 start. No fights were counted.",125);
          if (busy) status("Running 10 native fights at 90 seconds per fight.");
          // A graph rebuild can retract an initial loading message, replace
          // both tally elements and re-enable x10 with an explicit retry notice.
          let idleSince=0;
          await until(()=>{
            check(); sample();
            if(tally) return true;
            if(!declined()) {idleSince=0;return false;}
            idleSince ||= Date.now();
            return Date.now()-idleSince>=8000;
          },Math.max(1,deadline-Date.now()),"EX-S did not return a fresh ten-fight tally. No result was recorded.",250);
          if(tally) break;
          if(Date.now()>retryUntil) throw Error("EX-S could not finish preparing its graph for x10. No fights were counted.");
          status("EX-S postponed x10 until its damage graph is ready. Retrying the native batch.");
          batch=await stableBatchButton(); sample();
          if(tally) break;
          if(!declined()) throw Error("The native x10 report changed during its retry. No fights were counted.");
        }
      } finally { watcher.disconnect(); }
      if(snapshot().fingerprint!==setup.fingerprint) throw Error("The EX-S build changed during these fights. No result was recorded.");
      const configId=await digest(setup.fingerprint);
      check();
      return {receipt:{schema:"arena-atlas.synergy-results.v1",provider:"synergy-ex-s",page:core.page,durationSeconds:90,
        defense:setup.defense,attack:setup.attack,configId,batches:[{id:crypto.randomUUID(),at:new Date().toISOString(),...tally}]},assumptions:[...assumptions]};
    } finally {
      try {
        if(owned && !edited) {closePicker();localStorage.setItem(draftKey,await digest(snapshot().fingerprint));}
      } finally {
        for(const type of ["click","input","change","dragstart"]) document.removeEventListener(type,interaction,true);
      }
    }
  }
  async function run(packet,status) {
    if(!navigator.locks) throw Error("This browser cannot reserve the local EX-S working draft for a trial.");
    return navigator.locks.request("arena-atlas:exs:trial",{ifAvailable:true},lock=>{
      if(!lock) throw Error("Another Arena Atlas trial is already using this browser’s EX-S draft.");
      return execute(packet,status);
    });
  }
  globalThis.AtlasProvider=Object.freeze({run});
})();
