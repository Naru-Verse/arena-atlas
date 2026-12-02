const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

for (const file of process.argv.slice(2)) {
  const scripts = [...fs.readFileSync(file, 'utf8').matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
  const window = {addEventListener() {}};
  const context = vm.createContext({window,atob,URL,Blob,AbortController,location:{},localStorage:{getItem:()=>null}});
  const run = marker => vm.runInContext(scripts.find(script=>script.includes(marker)),context);
  run('window.ARENA_DATA =');
  run('root.ARENA_COMMUNITY_RESEARCH =');
  run('function priorityNotes(team)');
  const studies = window.ARENA_COMMUNITY_RESEARCH.studies;
  assert.equal(studies.length,10);
  const units = new Set(window.ARENA_DATA.units.map(u=>u.id));
  for (const study of studies) {
    assert.equal(new URL(study.url).protocol,'https:');
    for (const unit of [...(study.match || []).flat(), ...(study.first ? [study.first] : [])]) assert(units.has(unit),unit);
  }
  const tips = lineup=>window.ArenaDefenseUI.priorityNotes({lineup});
  assert.match(tips(['trina','blanc','biscuit','marian-queen','noah']),/Umiro.*Arena Wakaran|Arena Wakaran.*Umiro/s);
  assert.doesNotMatch(tips(['blanc','trina','scarlet-black-shadow','jackal','marian-queen']),/Arena Wakaran|Bahamut|Pengpeng/);
  assert.match(tips(['blanc','noah','guilty-mighty-bunny','rapunzel','helm']),/GameMeca/);
  assert.match(tips(['helm-favorite-item','nayuta','rapunzel','scarlet-goddeath','snow-white-heavy-arms']),/Climber/);
  console.log(file+': published study links, unit IDs and conditional notes passed.');
}
