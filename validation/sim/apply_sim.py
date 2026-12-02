"""Wire one-click EX-S trials into the editable Atlas and its optional desktop helper."""
import json
import shutil
import sys
from pathlib import Path


def once(text, old, new):
    if text.count(old) != 1:
        raise ValueError(f"Expected a single simulator integration point: {old[:80]}")
    return text.replace(old, new)


def apply_modules(desk, trials, inputs):
    desk = once(desk, 'return `<details class="bd-handoff"><summary>Test in a simulator</summary>',
                'return window.ArenaOneClick.button(i) + `<details class="bd-handoff"><summary>Other simulator tools</summary>')
    desk = once(desk, "        if (a === 'mode') {".lstrip(), """if (a === 'run-exs') {
        attackTrials?.run(resultIndex,i,el);
        return;
      }
      if (a === 'mode') {""")
    desk = once(desk, "attackTrials?.mount(trialHost);", "attackTrials?.mount(trialHost,resultIndex);")
    anchor = "const matcher=window.ArenaReceiptMatcher.create(board,paint,true);"
    trials = once(trials, anchor, anchor+"\n    const runner=window.ArenaOneClick.create(board,paint);")
    trials = once(trials, 'return {mount(target){\n      panel=target; panel.innerHTML=\'<div data-attack-queue>',
                  'return {run:runner.run,mount(target,plan=0){\n      panel=target; panel.innerHTML=\'<div data-attack-queue>')
    trials = once(trials, 'matcher.mount(panel.querySelector("[data-attack-queue]"));paint();\n    },stop(){matcher.stop();panel=null;}};',
                  'matcher.mount(panel.querySelector("[data-attack-queue]"));paint();\n      runner.mount(panel.closest("[data-bd-results]"),plan);\n    },stop(){matcher.stop();runner.stop();panel=null;}};')
    return desk,trials.rstrip()+"\n\n"+(inputs/"run-ui.js").read_text(encoding="utf-8").strip()+"\n"


def apply_sim(project, inputs):
    inputs = Path(inputs)
    dist = Path(project)/"dist"
    desk, trials = [dist/name for name in ("battle-desk.js","trial-ui.js")]
    a,b = apply_modules(desk.read_text(encoding="utf-8"),trials.read_text(encoding="utf-8"),inputs)
    desk.write_text(a,encoding="utf-8")
    trials.write_text(b,encoding="utf-8")
    handoff=dist/"sim-handoff.js"
    handoff.write_text(once(handoff.read_text(encoding="utf-8"),"position:i+1, id:unit.id, name:unit.name,",
                            "position:i+1, id:unit.id, name:unit.name, stage:unit.stage,"),encoding="utf-8")
    ledger=dist/"trial-comparison.js"
    text=ledger.read_text(encoding="utf-8")
    for anchor in ['row[1].filter(n=>typeof n==="string").slice(0,20)', '...(buildNotes.get(key)||[]),...notes])].slice(0,20)']:
        text=once(text,anchor,anchor.replace('slice(0,20)','slice(0,100)'))
    ledger.write_text(text,encoding="utf-8")
    helper = Path(project)/"companion-helper"
    manifest_path=helper/"manifest.json"
    manifest=json.loads(manifest_path.read_text(encoding="utf-8"))
    manifest.update(version="1.2.0",minimum_chrome_version="106")
    manifest["description"]="Run ten Arena EX-S fights from an Arena Atlas matchup and return the native result."
    if "storage" not in manifest["permissions"]:
        manifest["permissions"].append("storage")
    manifest["content_scripts"]=[
        {"matches":["https://naru-verse.github.io/arena-atlas/*","file:///*Arena-Atlas*.html"],"js":["atlas.js"],"run_at":"document_start"},
        {"matches":["https://nikke-synergy.com/arena-ex-s_en*"],"js":["receipt-core.js","provider.js","provider-tab.js"],"run_at":"document_idle"}
    ]
    manifest_path.write_text(json.dumps(manifest,indent=2,ensure_ascii=False)+"\n",encoding="utf-8")
    main=helper/"background.js"
    main.write_text(once(main.read_text(encoding="utf-8"),'importScripts("receipt-core.js");',
                         'importScripts("receipt-core.js","delivery.js");'),encoding="utf-8")
    for name in ("provider.js","delivery.js","atlas.js","provider-tab.js"):
        shutil.copyfile(inputs/"helper"/name,helper/name)
    readme=helper/"README.md"
    manual = readme.read_text(encoding="utf-8")
    manual = manual.replace("The helper has no network or persistent storage permissions.",
                            "The helper uses temporary extension session storage to match a simulator tab to the Atlas page that requested it.")
    readme.write_text(once(manual,"## Install",(inputs/"helper-note.md").read_text(encoding="utf-8").strip()+"\n\n## Install"),encoding="utf-8")


if __name__=="__main__":
    apply_sim(Path(sys.argv[1]),Path(__file__).parent)
