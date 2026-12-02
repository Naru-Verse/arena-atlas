const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function application(edition) {
  const html = fs.readFileSync(edition, 'utf8');
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(match => match[1]);
  const window = {};
  const sandbox = vm.createContext({window, atob, URL, Blob});
  const dependencies = ['window.ARENA_DATA =', 'window.ARENA_DEFENSE_META =', 'window.ArenaAccountGauge =',
    'window.ArenaDefenseEngine =', 'window.ARENA_SEASON_RESULTS =', 'window.ARENA_ATTACK_OBSERVATIONS ='];
  for (const marker of dependencies) {
    const matches = scripts.filter(script => script.includes(marker));
    assert.equal(matches.length, 1, marker);
    vm.runInContext(matches[0], sandbox);
  }
  return window;
}

function cpChecks(window) {
  const engine = window.ArenaDefenseEngine;
  const data = window.ARENA_DATA;
  const ids = ['scarlet', 'noah', 'jackal', 'biscuit', 'blanc'];
  const rival = 100000;
  const compare = (mode, rows, opponentCP = rival) => {
    const prepared = engine.prepareLineups(data, rows, {mode, priorities:{opponentCP}});
    return prepared.evaluate(ids).team;
  };
  const measured = total => ids.map((id, i) => ({id, arenaCP: i === 4 ? total - 4 * 16000 : 16000}));
  for (const mode of ['rookie', 'special']) {
    assert.equal(compare(mode, measured(84600)).referenceCP.status, 'within');
    assert.equal(compare(mode, measured(84599)).referenceCP.status, 'below');
    assert.equal(compare(mode, measured(100000), 84600).referenceCP.status, 'within');
    assert.equal(compare(mode, measured(100000), 84599).referenceCP.status, 'above');
    const incomplete = measured(84600);
    incomplete[1] = {id:ids[1]};
    const missing = compare(mode, incomplete);
    assert.equal(missing.cp, null);
    assert.equal(missing.referenceCP.status, 'unknown');
    incomplete[1].cp = 16000;
    const mixed = compare(mode, incomplete);
    assert.equal(mixed.cpKind, 'mixed');
    assert.equal(mixed.referenceCP.status, 'unknown');
    const general = measured(84600).map(({id, arenaCP}) => ({id, cp:arenaCP}));
    assert.equal(compare(mode, general).referenceCP.status, 'unknown');
    assert.equal(compare(mode, measured(84600), null).referenceCP, null);
  }
  const champion = compare('champion', measured(1_000_000));
  assert.equal(champion.cp, null);
  assert.equal(champion.referenceCP, null);
}

function rosterChecks(window) {
  const data = window.ARENA_DATA;
  const engine = window.ArenaDefenseEngine;
  const ids = ['noah','jackal','scarlet','blanc','biscuit','little-mermaid','noise','moran',
    'centi','rumani','emilia','helm','trina','soda','nayuta','snow-white-heavy-arms','anis-star',
    'liberalio','red-hood','cinderella','rapunzel','privaty','anis','laplace','drake','rosanna',
    'sakura','scarlet-goddeath','marian-queen','bay','helm-favorite-item','elegg','vesti','nero'];
  const rows = ids.map((id, i) => ({id, arenaCP: 30000 + 11000 * (i % 7), skills:[5,5,(i % 10) + 1],
    ...(id.endsWith('-favorite-item') ? {favoritePhase:3} : {})}));
  const identity = id => id.replace(/-favorite-item$/, '');
  const canonicalPlan = plan => Array.from(plan.teams, team => Array.from(team.lineup).join('|')).join('\n');
  for (const [mode, size] of [['rookie',1],['special',3],['champion',5]]) {
    const options = {mode, include:['jackal'], exclude:['centi','helm'], priorities:{focus:'burst',allocation:'weakest',opponentCP:400000}};
    const plan = engine.recommend(data, rows, options);
    assert.equal(plan.complete, true, mode + ' must fill the available squads');
    assert.equal(plan.teams.length, size);
    const chosen = Array.from(plan.teams).flatMap(team => Array.from(team.lineup, identity));
    assert.equal(new Set(chosen).size, size * 5, mode + ' double-assigned an identity');
    assert(chosen.includes('jackal'));
    assert(!chosen.includes('centi') && !chosen.includes('helm'), 'base and Favorite Item share the reservation');
    for (const team of plan.teams) {
      assert(team.openingComplete && team.chain.length >= 3);
      assert(Array.isArray(team.priorityReasons) && team.priorityReasons.length);
    }
    if (mode === 'champion') {
      const changed = rows.map(row => ({...row, arenaCP:999999 - row.arenaCP}));
      const other = engine.recommend(data, changed, {...options, priorities:{...options.priorities,opponentCP:50000}});
      assert.equal(canonicalPlan(plan), canonicalPlan(other), 'Champion allocation must ignore account and target CP');
    }
  }
  const impossible = engine.recommend(data, rows, {mode:'rookie',include:['helm-favorite-item'],exclude:['helm']});
  assert.equal(impossible.complete, false);
  assert.equal(impossible.teams.length, 0);
  assert(impossible.notes.length > 0);
  const sparse = engine.recommend(data, rows.slice(0, 4), {mode:'special',priorities:{focus:'investment'}});
  assert.equal(sparse.complete, false);
  assert.equal(sparse.teams.length, 0);
}

function controlledChoices(window) {
  // The teams share their three Burst users. The other slots respectively have
  // an exact observed order, enough gauge to open at 2RL, or high account investment.
  const stages = ['I','II','III','III','III','III','III','III','III'];
  const names = ['core-one','core-two','core-three','recorded-a','recorded-b','speed-a','speed-b','built-a','built-b'];
  const units = names.map((id, i) => {
    const fast = id.startsWith('speed');
    return {id, name:id, baseName:id, stage:stages[i], weapon:'AR', values:fast ? [40,45,50,55,60] : [8,12,16,20,24]};
  });
  const families = ['recorded','speed','built'].map(id => ({
    id, name:id, core:names.slice(0,3), lineup:[...names.slice(0,3),id+'-a',id+'-b'], observations:0
  }));
  const season = {season:42, lineups:[{lineup:families[0].lineup.slice(), wins:28, losses:9, draws:1, appearances:38,
    sourceUrl:'https://enikk.app/champion-arena', sources:[{label:'Fixture',url:'https://enikk.app/champion-arena'}]}]};
  const data = {windows:['2RL','2.5RL','3RL','3.5RL','4RL'],units,teams:families,matches:[],sources:{}};
  const rows = units.map(({id}) => {
    const built = id.startsWith('built');
    return {id, arenaCP:built ? 100000 : 10000, skills:built ? [10,10,10] : [1,1,1]};
  });
  const engine = window.ArenaDefenseEngine;
  const choose = (focus, seasonResults = season, owned = rows) => engine.recommend(data, owned,
    {mode:'rookie', seasonResults, meta:{}, observations:{}, priorities:{focus}});
  const burst = choose('burst').teams[0];
  assert.equal(burst.checkpoint, '2RL');
  const meta = choose('meta').teams[0];
  assert.deepEqual(Array.from(meta.lineup), families[0].lineup, 'the evidence should be from the same five and order');
  const investment = choose('investment').teams[0];
  assert.equal(investment.familyId, 'built', 'the build-first preference must influence allocation');
  assert.equal(new Set([burst.familyId,meta.familyId,investment.familyId]).size, 3);
}

function allocationChecks(window) {
  // Two ways to split the same fifteen identities into three functioning teams.
  // The straight partition has two strong records and one poor record. Every
  // crossed team has a positive, moderate record. Each straight team overlaps
  // each crossed one, so mixing partitions cannot produce three complete squads.
  const stages = ['I','II','III','III','III'];
  const straight = Array.from({length:3}, (_,r) => stages.map((_,c) => 'u-' + r + '-' + c));
  const crossed = straight.map((_,r) => stages.map((_,c) => straight[(r+c)%3][c]));
  const units = straight.flatMap(group => group.map((id,c) => ({id,baseName:id,name:id,stage:stages[c],
    weapon:'AR', values:[10,15,20,25,30]})));
  const formations = [...straight,...crossed];
  const families = formations.map((lineup,i) => ({id:'f'+i, name:'Formation '+i, core:lineup, lineup, observations:0}));
  const wins = [38,35,14,24,24,24];
  const season = {season:42,lineups:formations.map((lineup,i) => ({lineup,wins:wins[i],losses:40-wins[i],draws:0,appearances:40}))};
  const data = {windows:['2RL','2.5RL','3RL','3.5RL','4RL'],units,teams:families,matches:[],sources:{}};
  const ids = allocation => {
    const plan = window.ArenaDefenseEngine.recommend(data, units, {mode:'special', meta:{}, observations:{},
      seasonResults:season, priorities:{focus:'meta',allocation}});
    assert(plan.complete);
    return Array.from(plan.teams, team => team.familyId).sort();
  };
  assert.deepEqual(ids('balanced'), ['f0','f1','f2']);
  assert.deepEqual(ids('weakest'), ['f3','f4','f5']);
}

if (process.argv.length < 3) throw Error('Usage: node test-defense-priorities.cjs <built HTML> [additional editions]');
for (const edition of process.argv.slice(2)) {
  const window = application(edition);
  cpChecks(window);
  rosterChecks(window);
  controlledChoices(window);
  allocationChecks(window);
  console.log(edition + ' passed defense focus, CP threshold and provenance, fixed-level Champion, roster constraints and opening tests.');
}
