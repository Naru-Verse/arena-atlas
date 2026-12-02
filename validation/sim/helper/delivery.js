// Match each user-initiated run to its original Atlas document and a new provider tab.
(() => {
  "use strict";
  const provider = "https://nikke-synergy.com/arena-ex-s_en";
  const prefix = "atlas-exs:";
  let launching = false;
  function atlas(url) {
    try {
      const u = new URL(url);
      return (u.origin === "https://naru-verse.github.io" && u.pathname.startsWith("/arena-atlas/")) ||
        (u.protocol === "file:" && /^Arena-Atlas(?:[ -].*)?\.html$/i.test(decodeURIComponent(u.pathname.split("/").pop())));
    } catch { return false; }
  }
  function validPacket(p) {
    return p?.format === "arena-atlas.matchup.v1" && JSON.stringify(p).length < 32000 &&
      [p.defender,p.attacker].every(side=>side?.slots?.length===5 && new Set(side.slots.map(s=>s.id)).size===5 &&
        side.slots.every((s,i)=>s.position===i+1 && typeof s.id==="string" && typeof s.name==="string" && s.name.length<110));
  }
  const key = tab => prefix+tab;
  async function notify(job, update) {
    try {
      await chrome.tabs.sendMessage(job.sourceTab,{type:"atlas-update",update:{id:job.id,...update}},{documentId:job.sourceDocument});
      return true;
    } catch { return false; }
  }
  async function launch(message,sender) {
    const sourceTab = sender.tab.id;
    if (!atlas(sender.url) || !validPacket(message.packet) || !/^[\da-f-]{36}$/i.test(message.id))
      throw Error("Choose a complete five-versus-five Atlas matchup.");
    if (launching) throw Error("Another Arena EX-S trial is starting.");
    launching = true;
    let tab;
    try {
      // EX-S shares its active draft across tabs. Avoid launching a second job
      // that could edit the setup while the first is running.
      for (const [cacheKey,old] of Object.entries(await chrome.storage.session.get(null))) {
        if (!cacheKey.startsWith(prefix)) continue;
        if (Date.now()-old.createdAt < 15*60000) {
          let open=false;
          try {open=!!await chrome.tabs.get(old.providerTab);} catch { /* Tab was closed. */ }
          if (open) throw Error("An Atlas trial is already open in Arena EX-S. Finish it or close its simulator tab.");
        }
        await chrome.storage.session.remove(cacheKey);
      }
      tab=await chrome.tabs.create({url:"about:blank",active:true});
      const job={id:message.id,sourceTab,sourceDocument:sender.documentId,providerTab:tab.id,packet:message.packet,createdAt:Date.now()};
      await chrome.storage.session.set({[key(sourceTab)]:job});
      await chrome.tabs.update(tab.id,{url:provider+"#atlas-trial="+message.id});
      await notify(job,{type:"progress",message:"Arena EX-S is opening and preparing both lineups."});
    } catch(error) {
      if(tab) {
        await chrome.storage.session.remove(key(sourceTab));
        await chrome.tabs.remove(tab.id).catch(()=>{});
      }
      throw error;
    } finally {launching=false;}
    return {ok:true};
  }
  async function find(tabId) {
    return Object.entries(await chrome.storage.session.get(null)).find(([k,v])=>k.startsWith(prefix) && v.providerTab===tabId)?.[1];
  }
  async function fromProvider(message,sender) {
    if (!AtlasReceiptCore.supportsURL(sender.url)) return {};
    const job=await find(sender.tab.id);
    if (!job || message.id!==job.id) return {};
    if (message.type==="claim" && !job.providerDocument && Date.now()-job.createdAt < 15*60000) {
      job.providerDocument=sender.documentId;
      await chrome.storage.session.set({[key(job.sourceTab)]:job});
      return {packet:job.packet};
    }
    if (message.type==="claim" && job.providerDocument===sender.documentId) return {};
    if (message.type!=="claim" && sender.documentId!==job.providerDocument) return {};
    if (message.type==="progress") {
      await notify(job,{type:"progress",message:String(message.message).slice(0,320)});
      return {};
    }
    if (message.type!=="done" && message.type!=="failed" && message.type!=="claim") return {};
    await chrome.storage.session.remove(key(job.sourceTab));
    const success=message.type==="done" && message.receipt;
    const delivered=await notify(job,success ? {type:"done",receipt:message.receipt,assumptions:message.assumptions} :
      {type:"failed",message:message.type==="claim" ? "The simulator was reloaded. Run the trial again." : String(message.message || "Arena EX-S could not complete these fights.").slice(0,450)});
    // Keep the provider tab available and show the result or the failure on
    // its initiating card when the user is still on this simulator tab.
    if (delivered && sender.tab.active) await chrome.tabs.update(job.sourceTab,{active:true}).catch(()=>{});
    return {};
  }
  chrome.runtime.onMessage.addListener((message,sender,reply)=>{
    if (!Number.isInteger(sender.tab?.id) || sender.frameId!==0 || !sender.documentId) return;
    const operation=message?.type==="launch" ? launch(message,sender) : fromProvider(message,sender);
    operation.then(reply).catch(error=>reply({ok:false,error:String(error.message || error)}));
    return true;
  });
  chrome.tabs.onRemoved.addListener(async tab=>{
    const job=await find(tab);
    if (job) {
      await chrome.storage.session.remove(key(job.sourceTab));
      await notify(job,{type:"failed",message:"The simulator tab was closed before a result was received."});
    }
    // Closing Atlas leaves the provider's active batch alone. Its result or
    // closing the simulator tab releases the shared draft.
  });
})();
