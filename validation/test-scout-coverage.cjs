const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const page = fs.readFileSync(process.argv[2] || 'work/v2/release/index.html','utf8');
const moduleSource = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(match=>match[1])
  .find(js=>js.includes('window.ArenaScoutPlanner='));
const own = ['A','B','C','D'].map(name=>Array.from({length:5},(_,i)=>name+i));
const enemies = ['X','Y','Z'].map(name=>Array.from({length:5},(_,i)=>name+i));
const data = {units:[...own,...enemies].flat().map(id=>({id}))};
const records = own.map(lineup=>({lineup,team:{lineup,openingComplete:true},name:lineup[0]}));
const archive = {formations:[...own,...enemies],rounds:[],matches:[{url:'https://example.com/fixture'}]};
// A/B/C cover two rivals with 3, 3 and 1 observation per pairing. D scores highly for its opening,
// although it has only one favorable pairing. A's third observed pairing is a tie.
function rounds(d,a,n,won) {
  for(let i=0;i<n;i++) archive.rounds.push([0,archive.rounds.length+1,a+4,d,won?0:1]);
}
for(const [d,a,n] of [[0,0,3],[0,1,3],[1,1,3],[1,2,3],[2,0,1],[2,2,1],[3,0,5]]) rounds(d,a,n,true);
rounds(0,2,1,true); rounds(0,2,1,false);
const window = {
  ArenaTeamPlanner:{create:()=>({constraintStatus:()=>({possible:true}),list:()=>records})},
  ArenaDefenseEngine:{recommend:()=>({teams:[]}),prepareLineups:()=>({orderAgainst:()=>({
    assess:ids=>({score:ids[0]==='D0'?100:0}),describe:()=>'',best:ids=>ids})})},
  ArenaCubePlanner:{plan:()=>({squads:[]})}
};
vm.runInNewContext(moduleSource,{window});
const rival = {label:'Rival',source:'attack',teams:enemies.map(lineup=>({lineup}))};
function solve(extra={}) {
  return window.ArenaScoutPlanner.plan(data,own.flat().map(id=>({id})),{
    mode:'special',rivals:[rival],observations:archive,...extra
  });
}
const first=solve().plans[0];
assert(first.teams.some(t=>t.name==='D0'));
const goal=solve({coverageGoal:'each'}).plans[0];
assert.deepEqual(Array.from(goal.teams,t=>t.name).sort(),['A0','B0','C0']);
assert(goal.teams.every(t=>t.coverageByRival[0].favorable===2));
assert.match(goal.summary,/3 of 3 defenses/);
const enough=solve({coverageGoal:'each',minimumBattles:3}).plans[0];
assert.match(enough.summary,/2 of 3 defenses/);
assert(enough.teams.some(t=>t.name==='D0'));
const missing=solve({coverageGoal:'each',rivals:[{...rival,teams:rival.teams.slice(0,2)}]});
assert.equal(missing.plans.length,0);
assert.match(missing.error,/15 distinct/);
const duplicate=solve({coverageGoal:'each',rivals:[{...rival,teams:[rival.teams[0],rival.teams[1],rival.teams[0]]}]});
assert.equal(duplicate.plans.length,0);
const empty=solve({coverageGoal:'each',observations:{...archive,rounds:[]}}).plans[0];
assert.match(empty.summary,/0 of 3 defenses/);
assert.match(empty.summary,/0 of 9 scouted pairings/);
console.log('Scouting: allocation, per-squad 2/3, sample floor, ties, unknown and duplicate rivals passed.');
