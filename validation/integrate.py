"""Apply the research additions to a built page or to each editable JS module."""
import json
from pathlib import Path
import re
import sys

def once(text, at, replacement):
    if text.count(at) != 1:
        raise ValueError(f"Expected exactly one occurrence of {at[:70]!r}")
    return text.replace(at,replacement)

def integrate(text):
    if 'root.ARENA_COMMUNITY_RESEARCH = {' in text:
        studies = json.loads(Path(__file__).with_name('studies.json').read_text(encoding='utf8'))
        data = json.dumps(studies,ensure_ascii=False,indent=2)
        text = once(text, '    discord: [', '    studies: '+data+',\n    discord: [')
    if 'function showSources(researchOnly=false)' in text:
        anchor = '    const communityNotes=notes.length?'
        block = '''    const studyGroups = new Map();
    for (const study of community?.studies || []) {
      if (!studyGroups.has(study.group)) studyGroups.set(study.group, []);
      studyGroups.get(study.group).push(study);
    }
    const sourceAnchor = (url, label) => `<a class="source-link" href="${e(url)}" target="_blank" rel="noopener noreferrer">${ico("link")}${e(label)}</a>`;
    const studies = [...studyGroups].map(([group, entries], index) => fold(group, entries.map(study =>
      fold(study.title, `<p>${e(study.detail)}</p><p>${e(study.language)} · ${e(study.date)}</p><div class="dialog-actions">${sourceAnchor(study.url, study.author)}${study.creator ? sourceAnchor(study.creator, "Creator profile") : ""}${study.companion ? sourceAnchor(study.companion[1], study.companion[0]) : ""}</div>`)
    ).join(""), researchOnly && index === 0)).join("");
'''
        text = once(text,anchor,block+anchor)
        text = once(text,'join(""),researchOnly):"";', 'join(""),false):"";')
        text = once(text,'detailHead("Community research","How to read a PvP claim","Find the assumptions behind a win rate, a replay or a burst estimate.")}${communityNotes}', 'detailHead("Community research","Arena studies","Team examples, battle observations and timing checks from Arena players and researchers.")}${studies}${communityNotes}')
        text = once(text,'detailHead("Credits & research","Sources","Defense and community research · 1 December 2026.")}${communityNotes}', 'detailHead("Credits & research","Sources","Defense and community research · "+(community?.reviewed || ""))}${studies}${communityNotes}')
    if 'function prioritiesPanel()' in text and 'function priorityNotes(team)' in text:
        anchor = " + cp + '</div></section>';"
        text = once(text,anchor,''' + cp + '</div><button type="button" class="df-link" data-action="research">Explore Arena studies</button></section>';''')
        anchor = '    if (!reasons.length) return "";\n    const source = team.seasonSource;'
        text = once(text, anchor, '''    const ids = (team?.lineup || []).map(id => id.replace(/-favorite-item$/, ""));
    const studies = (window.ARENA_COMMUNITY_RESEARCH?.studies || []).filter(study =>
      study.hint && (study.first === ids[0] && !!study.first || study.match?.some(group => group.every(id => ids.includes(id)))));
    const related = studies.length ? '<details class="df-priority-reasons"><summary>Studies for these Nikkes</summary><ul>' +
      studies.map(study => '<li>' + html(study.hint) + ' ' + webLink(study.url, study.author) + '</li>').join("") + '</ul></details>' : "";
    if (!reasons.length) return related;
    const source = team.seasonSource;''')
        text = once(text,'source.label || "Open season record") : "") + \'</details>\';','source.label || "Open season record") : "") + \'</details>\' + related;')
    return text

if __name__ == '__main__':
    for arg in sys.argv[1:]:
        path=Path(arg)
        text=path.read_bytes().decode()
        updated=integrate(text)
        if updated == text: raise ValueError(f"No recognized module in {path}")
        path.write_bytes(updated.encode())
