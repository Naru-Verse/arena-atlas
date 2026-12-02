// Initiate a native EX-S x10 trial and credit only the selected account matchup.
(() => {
  "use strict";
  const helper = "https://naru-verse.github.io/arena-atlas/arena-atlas-exs-helper.zip";
  const available = () => document.documentElement.dataset.atlasExsHelper==="1.2";
  const setup = "Install or reload the Atlas desktop helper in Chrome or Edge, then reload this page.";
  function button(lane) {
    return '<p class="bd-run-note">EX-S uses its starter teams, a blank duel or the last Atlas draft. If you have a personal lineup open, save it in EX-S and start a blank duel first. The simulator calculates CP from the builds it uses.</p>'+
      '<div class="bd-action-row"><button type="button" class="bd-primary" data-bd="run-exs" data-i="'+lane+'">Run 10 fights in Arena EX-S</button></div>'+
      '<p class="bd-run-state" role="status" aria-live="polite" data-run-lane="'+lane+'"></p>'+
      '<details class="bd-handoff" data-run-builds hidden><summary>Simulator build settings</summary><ul></ul></details>'+
      '<details class="bd-handoff"><summary>Simulation settings and desktop helper</summary><p>Arena EX-S opens in a new tab. The helper sets both ordered teams and runs ten 90-second fights. Results show which settings used simulator presets.</p>'+
      '<p><a href="'+helper+'">Download the Chrome / Edge helper</a>. Extract the ZIP, turn on Developer mode in Extensions, and select Load unpacked. For a downloaded Arena-Atlas HTML, enable Allow access to file URLs. Reload this Atlas tab after installation.</p></details>';
  }
  function create(board,refresh) {
    const active=new Map(), notes=new Map();
    let cards, selected=0;
    const idAt=(plan,lane)=>board.attackOptions[plan]?.ids[lane];
    function paint() {
      if (!cards?.isConnected) return;
      for (const host of cards.querySelectorAll("[data-run-lane]")) {
        const lane=Number(host.dataset.runLane), id=idAt(selected,lane);
        const state=active.get(id), stats=id && board.get(id,"synergy-ex-s");
        const b=host.parentElement.querySelector('[data-bd="run-exs"]');
        if (b) b.disabled=!!state;
        const warnings=stats?.warnings || [];
        const totals=warnings.filter(w=>/^(?:DEF|ATK) simulated CP\b/.test(w));
        const build=host.parentElement.querySelector("[data-run-builds]");
        if(build) {
          build.hidden=!warnings.length;
          build.querySelector("ul").replaceChildren(...warnings.map(w=>{const li=document.createElement("li");li.textContent=w;return li;}));
        }
        const last=stats ? "Arena EX-S recorded "+stats.losses+" attacking wins and "+stats.wins+
          " defending wins across "+stats.games+" fights. "+totals.join(" ") : "";
        host.textContent=[state?.message || notes.get(id) || (!available() && !stats ? "One-time setup: Atlas desktop helper for Chrome or Edge." : ""),last].filter(Boolean).join(" ");
      }
    }
    function run(plan,lane,button) {
      const id=idAt(plan,lane), duel=board.duels.find(d=>d.id===id);
      if (!duel || active.has(id)) return;
      const grant=button.dataset.atlasGrant;
      delete button.dataset.atlasGrant;
      if (!available() || !grant) { notes.set(id,setup); paint(); return; }
      const state={message:"Sending this matchup to Arena EX-S."};
      active.set(id,state);notes.delete(id);
      function finish(message) {
        clearTimeout(timeout);
        window.removeEventListener("atlas-exs-update",receive);
        active.delete(id);notes.set(id,message);refresh();paint();
      }
      function receive(event) {
        let update;try{update=JSON.parse(event.detail);}catch{return;}
        if(update.id!==grant)return;
        if(update.type==="progress"){state.message=String(update.message).slice(0,320);paint();return;}
        if(update.type==="failed"){finish(String(update.message).slice(0,450));return;}
        if(update.type!=="done")return;
        const warnings=Array.isArray(update.assumptions)?update.assumptions.filter(v=>typeof v==="string").slice(0,100):[];
        warnings.sort((a,b)=>Number(/^(?:DEF|ATK) simulated CP\b/.test(b))-Number(/^(?:DEF|ATK) simulated CP\b/.test(a)));
        const saved=board.importReceipt(id,update.receipt,"synergy-ex-s",warnings);
        finish(saved.ok ? (saved.added ? "Simulation complete." : "This batch was already recorded.") : saved.error);
      }
      const timeout=setTimeout(()=>finish("The simulator did not return a result in time. Check its tab before retrying."),15*60000);
      window.addEventListener("atlas-exs-update",receive);
      paint();
      window.dispatchEvent(new CustomEvent("atlas-exs-run",{detail:JSON.stringify({id:grant,packet:duel.handoff.packet})}));
    }
    return {run,mount(element,plan){cards=element;selected=plan;paint();},stop(){cards=null;}};
  }
  window.ArenaOneClick=Object.freeze({button,create});
})();
