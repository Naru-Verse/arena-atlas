// Usage: node test-release-worker.cjs path/to/sw.js
// Simulate Fetch/CacheStorage while executing the built worker's real handlers.
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const source = fs.readFileSync(process.argv[2], 'utf8');
const recorded = new Map(), stores = new Map(), requests = [];
const scope = 'https://naru-verse.github.io/arena-atlas/';
const digest = text => crypto.createHash('sha256').update(text).digest('hex');
let networkPage = 'Successor release';
let online = true;
const cacheName = 'arena-atlas|/arena-atlas/|' + source.match(/const RELEASE = "([^"]+)"/)[1];
const key = req => typeof req === 'string' ? req : req.url;
const caches = {
  async open(name) {
    if (!stores.has(name)) stores.set(name,new Map());
    const data=stores.get(name);
    return {
      async put(req,response) { data.set(key(req),await response.text()); },
      async keys() { return Array.from(data.keys(),url=>({url})); },
      async delete(req) {return data.delete(key(req));}
    };
  },
  async match(req,{cacheName}) {
    const value=stores.get(cacheName)?.get(key(req));
    return typeof value === 'string' ? new Response(value) : undefined;
  },
  async keys() {return [...stores.keys()];},
  async delete(name) {return stores.delete(name);}
};
const self = {registration:{scope},clients:{async claim(){}},addEventListener:(name,fn)=>recorded.set(name,fn)};
async function fetchPage(req, opts) {
  if (!online) throw Error('Offline');
  const request = new URL(key(req));
  requests.push(request);
  if (opts.integrity) {
    assert.equal(opts.credentials,'omit');
    assert.equal(opts.redirect,'error');
    const contents=digest(networkPage);
    assert.equal(opts.integrity,'sha256-'+Buffer.from(contents,'hex').toString('base64'),'Failed integrity');
  }
  return new Response(networkPage);
}
vm.runInNewContext(source,{URL,self,caches,fetch:fetchPage,Request,Response,btoa,setTimeout,clearTimeout,AbortController});
async function stage(sha, from=scope+'index.html') {
  let answer, done=Promise.resolve();
  recorded.get('message')({data:{type:'ATLAS_STAGE_UPDATE',sha256:sha},source:{url:from},
    ports:[{postMessage:message=>{answer=message.ok;}}],waitUntil:promise=>{done=promise;}});
  await done; return answer;
}
async function navigate(search) {
  let output;
  recorded.get('fetch')({request:{mode:'navigate',method:'GET',url:scope+search},respondWith:promise=>{output=promise;}});
  return output && (await output).text();
}
(async()=>{
  await (await caches.open(cacheName)).put(scope+'index.html',new Response('Working release'));
  const good=digest(networkPage), bad=digest('Not the deployed release');
  assert.equal(await stage('invalid'),false);
  assert.equal(await stage(good,'https://unrelated.example/app'),false);
  assert.equal(requests.length,0);
  assert.equal(await stage(bad),false);
  assert.equal(await stage(good),true);
  online=false;
  assert.equal(await navigate('?atlas-update='+bad+'&atlas-build=2026120202'),'Working release');
  assert.equal(await navigate('?ref=team'),'Working release');
  assert.equal(await navigate('?atlas-update='+good+'&atlas-build=2026120202'),'Successor release');
  assert.equal(await navigate(''),'Successor release');
  assert.equal(await navigate('?ref=team'),'Successor release');
  assert.equal(await navigate('?atlas-update='+bad+'&atlas-build=2026120203'),'Successor release');
  console.log('Update worker: message source, SHA-256 integrity, verified staged navigation, fallback and query-preserving offline reload passed.');
})().catch(err=>{console.error(err);process.exitCode=1;});
