"""Extend the current attack and defense trial import controls with local discovery."""
from pathlib import Path
import sys


def patch_trial_ui(text):
    def replace(old, new):
        nonlocal text
        if text.count(old) != 1:
            raise ValueError(f"Trial UI changed at {old[:80]!r}")
        text = text.replace(old, new)

    replace('let confirmed = 0, skipped = 0, duplicates = 0;',
            'let confirmed = 0, skipped = 0, duplicates = 0, scanNote = "", scope = board;')
    replace('pending = match(board, raw);', 'pending = match(scope, raw);')
    replace('    function advance() {', '''    function begin(chosen, target = board, note = "") {
      if (!chosen.length) return;
      scope = target; scanNote = note; files = chosen;
      index = confirmed = skipped = duplicates = 0;
      void readNext();
    }

    function findFor(node, duel) {
      const target = duel ? {duels:[duel]} : board;
      window.ArenaReceiptFolder?.mount(node, raw => {
        const found = match(target, raw);
        if (!found.ok) return "";
        const saved = found.candidates.every(candidate => {
          const preview = board.previewReceipt(candidate.id, found.receipt);
          return preview.ok && !preview.added;
        });
        return saved ? "saved" : "matched";
      }, (chosen, note) => {
        begin(chosen, target, note);
        panel?.querySelector("[data-receipt-heading]")?.focus();
      });
    }

    function advance() {''')
    replace('<h3>Match EX-S result files</h3>', '<h3 tabindex="-1" data-receipt-heading>Match EX-S result files</h3>')
    replace('(!files.length ? \'<label>Select receipts for these \'',
            '(!files.length ? \'<div data-board-folder></div><label>Select receipts for these \'')
    replace("escape(status) + '</p>' + choices", "escape((files.length && scanNote ? scanNote + ' ' : '') + status) + '</p>' + choices")
    replace('''        if (!chosen.length) return;
        files = chosen;
        index = confirmed = skipped = duplicates = 0;
        void readNext();''','''        begin(chosen);''')
    replace('      bind("data-receipt-choice"', '''      findFor(el("data-board-folder"));
      bind("data-receipt-choice"''')
    replace('return {mount(target) { panel = target; draw(); }, stop()', 'return {findFor, mount(target) { panel = target; draw(); }, stop()')
    replace("'<form class=\"trt-receipt-form\" data-trial-receipt-form><label>Choose receipt JSON",
            "'<div data-duel-folder></div><form class=\"trt-receipt-form\" data-trial-receipt-form><label>Choose receipt JSON")
    replace("matcher?.mount(host.querySelector('[data-auto-tests]'));", """matcher?.mount(host.querySelector('[data-auto-tests]'));
      matcher?.findFor(host.querySelector('[data-duel-folder]'), duel);""")
    finder = (Path(__file__).parent / "receipt-folder.js").read_text(encoding="utf-8").strip()
    return finder + "\n\n" + text


if __name__ == "__main__":
    source = Path(sys.argv[1])
    target = Path(sys.argv[2]) if len(sys.argv) > 2 else source
    target.write_bytes(patch_trial_ui(source.read_text(encoding="utf-8")).encode())
