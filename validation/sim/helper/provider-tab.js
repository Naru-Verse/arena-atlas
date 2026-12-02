// Run an authorized trial in the newly opened English Arena EX-S tab.
(async () => {
  "use strict";
  const id = /^#atlas-trial=([a-f\d-]{36})$/i.exec(location.hash)?.[1];
  if (!id || !AtlasReceiptCore.supportsURL(location.href)) return;
  const send = (type,extra={}) => chrome.runtime.sendMessage({id,type,...extra});
  const {packet} = await send("claim") || {};
  if (!packet) return;
  try {
    const result = await AtlasProvider.run(packet,message=>send("progress",{message}).catch(()=>{}));
    if (!result?.receipt) throw Error(result?.error || "The simulator did not return a completed batch.");
    await send("done",{receipt:result.receipt,assumptions:result.assumptions || []});
  } catch(error) {
    await send("failed",{message:String(error.message || error)});
  }
})();
