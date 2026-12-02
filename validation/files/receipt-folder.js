// Find Atlas helper downloads in a folder the player selects on this device.
(() => {
  'use strict';
  const maxEntries = 4000, maxCandidates = 120, maxSize = 256 * 1024;
  const receiptName = /^arena-atlas-exs-.+\.json$/i;
  let directory = null, remembered = false, loading, busy = false, channel;

  function storeHandle(action, value) {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open('arena-atlas-receipt-folder', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('folders');
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(Error('Folder storage is busy.'));
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction('folders', action === 'read' ? 'readonly' : 'readwrite');
        tx.oncomplete = () => { db.close(); resolve(op.result); };
        tx.onabort = tx.onerror = () => { db.close(); reject(tx.error); };
        const folders = tx.objectStore('folders');
        let op;
        try {
          if (action === 'read') op = folders.get('downloads');
          else if (action === 'write') op = folders.put(value, 'downloads');
          else op = folders.delete('downloads');
        } catch (error) { tx.abort(); db.close(); reject(error); }
      };
    });
  }

  function sync() {
    document.querySelectorAll('[data-folder-widget]').forEach(widget => {
      const find = widget.querySelector('[data-find-receipts]');
      find.disabled = busy || !!loading;
      const saved = !!directory;
      widget.querySelector('[data-receipt-connection]').textContent = saved
        ? (remembered ? 'Remembered folder: ' : 'Folder for this page: ') + directory.name
        : '';
      for (const button of widget.querySelectorAll('[data-change-receipt-folder],[data-forget-receipt-folder]')) {
        button.hidden = !saved;
        button.disabled = busy;
      }
    });
  }

  async function restore() {
    try {
      if (typeof window.BroadcastChannel === 'function') {
        channel = new BroadcastChannel('arena-atlas-receipt-folder');
        channel.onmessage = ({data}) => {
          if (data !== null && (data?.kind !== 'directory' || typeof data.values !== 'function')) return;
          directory = data; remembered = !!data; sync();
        };
      }
      const saved = await storeHandle('read');
      if (saved?.kind === 'directory' && typeof saved.values === 'function') {
        directory = saved; remembered = true;
      }
    } catch { /* The other picker and individual files also work with storage disabled. */ }
    finally { loading = null; sync(); }
  }

  function notifyTabs(handle) {
    try { channel?.postMessage(handle); } catch { /* The saved setting also restores on navigation. */ }
  }

  function mount(target, classify, review) {
    if (!target?.ownerDocument) return;
    target.innerHTML = '<div data-folder-widget><button type="button" class="bd-button" data-find-receipts>Find results</button> ' +
      '<button type="button" class="bd-button" data-change-receipt-folder hidden>Change folder</button> ' +
      '<button type="button" class="bd-button" data-forget-receipt-folder hidden>Forget folder</button>' +
      '<span data-receipt-connection></span><p class="trt-note">Choose Downloads or the folder where you save helper receipts. Atlas checks arena-atlas-exs-*.json files directly inside that folder on this device.</p>' +
      '<input type="file" multiple hidden data-receipt-folder-fallback><button type="button" class="bd-button" data-receipt-use-fallback hidden>Select a folder manually</button>' +
      '<p role="status" data-folder-message></p></div>';
    const widget = target.firstElementChild, el = attr => widget.querySelector('[' + attr + ']');
    const fallback = el('data-receipt-folder-fallback');
    const canChooseDirectory = 'webkitdirectory' in fallback;
    if (canChooseDirectory) fallback.webkitdirectory = true;
    else fallback.accept = '.json,application/json';
    const fallbackButton = el('data-receipt-use-fallback');
    if (!canChooseDirectory) fallbackButton.textContent = 'Select files manually';
    const tell = message => { el('data-folder-message').textContent = message; };
    if (loading === undefined) loading = restore();
    sync();

    async function scan(entries, handle) {
      let visited = 0, candidates = 0, saved = 0, limit = false, unreadable = 0;
      const matches = [];
      const current = () => widget.isConnected && (!handle || directory === handle);
      tell('Checking for matching receipts…');
      for await (const entry of entries) {
        if (!current()) return;
        if (++visited > maxEntries) { limit = true; break; }
        if (handle ? entry.kind !== 'file' : entry.webkitRelativePath?.split('/').length > 2) continue;
        if (!receiptName.test(entry.name)) continue;
        if (++candidates > maxCandidates) { limit = true; break; }
        try {
          const file = handle ? await entry.getFile() : entry;
          if (file.size < 1 || file.size > maxSize) continue;
          const outcome = classify(await file.text());
          if (outcome === 'saved') saved++;
          else if (outcome === 'matched') matches.push(file);
        } catch (error) {
          if (error.name === 'NotAllowedError' || error.name === 'SecurityError') throw error;
          unreadable++;
        }
      }
      if (!current()) return;
      const note = (matches.length ? matches.length + ' matching receipt' + (matches.length === 1 ? '' : 's') + ' found.' : 'No new matching receipts found.') +
        (saved ? ' Already recorded: ' + saved + '.' : '') +
        (unreadable ? ' Unreadable files: ' + unreadable + '.' : '') +
        (limit ? ' Scan limit reached. Choose a smaller receipt folder to check the rest.' : '');
      tell(note);
      if (matches.length) review(matches.sort((a,b) => b.lastModified - a.lastModified), note);
    }

    async function run(action) {
      if (busy) return;
      busy = true; sync();
      try { await action(); }
      catch (error) {
        if (error.name === 'AbortError') tell('Folder selection canceled.');
        else {
          fallbackButton.hidden = false;
          tell('Atlas could not read this folder. Choose a folder you can access, or select individual receipt files.');
        }
      } finally { busy = false; sync(); }
    }

    function find(change) {
      if ((!directory || change) && typeof window.showDirectoryPicker !== 'function') {
        fallback.value = ''; fallback.click(); return;
      }
      void run(async () => {
        let handle = directory;
        if (!handle || change) {
          handle = await window.showDirectoryPicker({id:'atlas-receipts',mode:'read',startIn:'downloads'});
          if (!widget.isConnected) return;
          directory = handle; remembered = false;
          try { await storeHandle('write', handle); remembered = true; notifyTabs(handle); }
          catch { /* Permission and read access may be available only for this page. */ }
        } else if (await handle.queryPermission({mode:'read'}) !== 'granted' &&
                   await handle.requestPermission({mode:'read'}) !== 'granted') {
          fallbackButton.hidden = false;
          tell('Access to the remembered folder was denied. Change the folder, forget it, or select individual files.');
          return;
        }
        if (widget.isConnected) await scan(handle.values(), handle);
      });
    }
    el('data-find-receipts').onclick = () => find(false);
    el('data-change-receipt-folder').onclick = () => find(true);
    el('data-forget-receipt-folder').onclick = () => void run(async () => {
      if (remembered) { await storeHandle('delete'); notifyTabs(null); }
      directory = null; remembered = false; fallbackButton.hidden = true;
      tell('Folder connection forgotten.');
    });
    fallbackButton.onclick = () => { fallback.value = ''; fallback.click(); };
    fallback.onchange = () => {
      if (fallback.files?.length) void run(() => scan(fallback.files));
    };
  }
  window.ArenaReceiptFolder = Object.freeze({mount});
})();
