# Arena Atlas

A visual PvP field guide for GODDESS OF VICTORY: NIKKE.

**[Open Arena Atlas](https://naru-verse.github.io/arena-atlas/)**

- [Defense builder](https://naru-verse.github.io/arena-atlas/#defense) builds formations from your roster for Rookie, Special and Champion Arena. Share your own public BlaBlaLink profile, or import your roster from a local file. The online lookup sends your share identifier to the [community NIKKE API](https://github.com/leegunwoooo/nikke-api). File imports and team selection run on your device.
- [Burst rankings](https://naru-verse.github.io/arena-atlas/#rankings) compare PvP builds at five checkpoints.
- [Team matchups](https://naru-verse.github.io/arena-atlas/#teams) show each family’s core, slot order, variations and counters.
- For an offline copy, select **Download offline guide** on the site. Open the saved HTML in a browser. Use a roster file or enter your units when building teams offline.

The defense builder accepts ShiftyPad sharing links with `uid` or `openid`. Select the server you play on. If the public profile service is unavailable, choose **Find roster in folder** and select the folder containing your NIKKE Lab, NIKKE Photos or Atlas JSON export. If the browser restricts access to Downloads, save the export in a subfolder such as `Downloads/Arena Atlas` and choose that folder. Review the filename, date and unit count, then choose **Import** beside your roster. Atlas reads the selected folder on this device. A file import replaces the current roster and disconnects its live profile.

To get a fresh export while the public lookup is unavailable, choose **Open NIKKE Lab online import**. Paste your own BlaBlaLink share link in NIKKE Lab, select **Live account level**, confirm permission and choose **Import roster**. Choose **Save to Library** to save the roster locally, then **Download backup**. Return to Atlas and choose **Find roster in folder** or **Import file**. Atlas recognizes NIKKE Lab backups named `modular-battle-sim-account-backup-…json`. A NIKKE Lab capture can supply owned units, general CP and regular equipment. Atlas leaves missing Arena CP and Arena cube slots unknown. [NIKKE Lab online import](https://nikkelab.com/library?import=account)

The importer also includes instructions for NIKKE Lab’s local capture tool. [NIKKE Lab Account Service guide](https://nikkelab.com/account-service)

Expand **Positions, CP & cubes** on a team to see its P1–P5 order, opening Burst roles and equipment. **Review roster → Export roster JSON** saves a local copy for another device or for offline use.

## Editing and publishing

[Download the editable source](https://raw.githubusercontent.com/Naru-Verse/arena-atlas/main/arena-atlas-source.zip) and extract it. Open `dist/index.html` to preview. The `dist` folder contains the interface, planning logic, research data, credits, fonts and illustrations. No account data is bundled with the guide.

Run `python3 scripts/build-offline.py --pages-dir ../arena-atlas-release` from the extracted folder. Publish the contents of `../arena-atlas-release` to the root of the Pages branch. The build writes the online `index.html`, `offline/Arena-Atlas.html`, the editable source ZIP and this README. Keep `.nojekyll` at the repository root.

## Season 42 and offline planning

[Explore recorded defenses](https://naru-verse.github.io/arena-atlas/#teams?section=archive) without importing an account. The December 1 snapshot includes 640 individually verified defenses from 128 public series across six server regions. Its separate worldwide benchmark covers the first 20 of the 920 five-Nikke rosters in Enikk’s confidence-ranked table. That benchmark combines both sides and all positions. The detailed match records are Champion Arena evidence.

In **Defense builder → Season lineups**, lock a squad to reserve its five Nikkes for that mode. Tap a portrait for replacements, or hold and drag to swap positions. The cube planner uses known Arena assignments and capacity. Confirm missing inventory in the cube editor. **Team matchups → Unit swaps** distinguishes recorded variations from strategy suggestions. **Field guide → Diagnose a replay** includes offline checks for burst timing, targeting, protection and support allocation.

The saved HTML includes the season records, portraits, cube icons, tactical explanations and community research. An initial live ShiftyPad lookup and external source pages require internet. To use your account offline, export your roster while online and import that JSON into the downloaded HTML. The editable source includes the observations used to reproduce the season snapshot with `python3 scripts/update-season-results.py`.

## Installing Arena Atlas

Choose **Install app** on the hosted Battle desk. Chrome and Edge can install the companion as a desktop app. On iPhone or iPad, use Safari’s **Share → Add to Home Screen**. Keep the first visit online until the public guide is saved. The installed app opens at the Battle desk and checks for a new release on later online visits.

The release builder generates `sw.js` from the exact published bytes and copies the manifest and two app icons. Publish these beside the online and offline HTML files in the same deployment. The worker caches only the public guide files. Public-profile lookups require internet. To regenerate the checked-in icons after changing the Atlas mark, install CairoSVG and run `python3 scripts/generate-app-icons.py`.

## Battle Desk and bracket scouting

Open [Battle Desk](https://naru-verse.github.io/arena-atlas/#companion) and import your roster. To keep it current, select the live refresh checkbox when importing your public ShiftyPad profile. The public identifier and roster are saved on this device. Subsequent visits check the community profile service, with a five-minute cooldown for automatic refresh. **Refresh** requests a new lookup. The timestamp shows when Atlas last read the profile. **Unlink** stops future lookups, and offline sessions can use saved builds.

- **Attack** takes one confirmed enemy squad for Rookie or three for Special. Share a window explicitly, use screenshot files, or select each position manually. A single detected squad opens for review. With multiple rows, select the enemy using the pictured row. Atlas fills the recognized portraits and reads legible squad CP. Select a different row or crop the portraits or CP digits when needed. A Favorite Item badge with a question mark asks you to resolve the build. Confirming, discarding the image or leaving the desk releases the working screenshot. The original file you chose stays on your device.
- **Roster preferences** marks owned Nikkes as required or excluded across the entire mode. In Special, each selected squad uses distinct Nikkes. Cube allocations account for available slots, known levels and existing assignments.
- **Scout my bracket** asks for up to three rivals from your group. A recent attack against you is the strongest local input. Mark an opponent’s posted defense as a proxy and optionally prioritize a frequent attacker. Confirmed observations stay in this browser tab after reload. Copy lineup link creates a link containing the squad lineups, CP and priorities. One confirmed squad is enough to start. Add other lanes to check more possible matchups. A missing result appears as unknown.
- **Compare in a simulator** opens external tools only when selected. The Atlas worksheet lists available inputs and each side’s position order. The ArenaDoro v2 study holds one duel. Verify cubes, missing enemy data and power in the simulator before running trials. Historical results displayed in Atlas are separate from an external simulation.

### Comparing defense trials

After **Find defenses**, the trial board pairs each proposed defense with the rivals you confirmed. The rival attacks and your selected option defends. A posted defense is treated as a possible attacker. The ArenaDoro study carries both formations in slot order and the Arena CP values available. The worksheet includes the planned cubes and levels. Check the simulator's supported inputs before comparing results.

Run the selected matchup in [ArenaDoro](https://arenadoro.app/en) or [NIKKE Synergy Arena EX-S](https://nikke-synergy.com/arena-ex-s_en). Record wins and losses from the defending side. The suggested next test prioritizes missing matchups and then the widest uncertainty interval. Each engine has its own comparison. A complete Rookie option is compared by its weakest rival. A full Special grid checks all six legal lane assignments using conservative per-duel estimates. Missing enemy lanes stay open.

On a recommended attack, choose **Run 10 fights in Arena EX-S** with the desktop helper installed. Keep both tabs open for the result to return to the attack card. To use the standalone HTML with this helper, enable **Allow access to file URLs** in the extension details.

On desktop Chrome or Edge, the optional [Arena EX-S results helper](https://naru-verse.github.io/arena-atlas/arena-atlas-exs-helper.zip) can capture a fresh batch directly from the simulator. Extract the ZIP, open your browser’s extensions page, enable Developer mode and choose **Load unpacked**. Select the folder containing `manifest.json`. On the English Arena EX-S page, enter your defense in Set 1 and the rival attack in Set 2, using 90 seconds for both teams. Open the helper before starting the simulator’s **×10** batch. Bring its result file into the matching duel in Battle Desk. Atlas checks the positions, Favorite Items and previously imported batches. Confirm the settings you entered in the simulator, including any defaults used for unknown gear. Manual entry is also available on mobile.

[ArenaDoro’s trial guide](https://arenadoro.app/article/fixed-inputs) documents ten fights per request, limited charge-speed presets and level-15 cube defaults. [Synergy’s simulator guide](https://nikke-synergy.com/guide_en) explains its build inputs. [Enikk](https://enikk.app/champion-arena) supplies recorded season battles. Differences in builds, opponent roles and unimplemented skills can change an individual result.

### Evidence and next validation priorities

Enikk’s recorded defensive and offensive orders anchor recommendations. Its Solo Raid generator also informed Atlas’s required units, exclusions and independent squad locks. ArenaDoro’s trial guidance informed the separation of modeled outcomes from observed battles. NikkeHub’s screenshot workflow and Blitz’s opponent-scouting flow informed the confirmation step. Community notes and source links are bundled in **Field guide → Community findings**.

The offline portrait catalog includes 207 default portraits and 188 costumes across 117 Nikkes. Cosmetic art maps to the playable unit. Shared Favorite Item artwork requires a build choice. Artwork hashes and sources are in `dist/assets/portrait-reader/costumes.json`. The reader uses local digit templates for CP and leaves ambiguous numbers open for review. Capturing a game window requires a new browser permission for each sharing session. The installed app operates beside the game. It reads a selected frame when the player presses Capture.

The next validation priorities are to compare more layouts and costumes against independently labeled screens, and to compare model predictions against repeat real battles with fixed positions, CP and cube levels. These are future benchmarks. The current ranking uses the bundled, dated evidence and the roster inputs shown in the app.

## Checking a matchup against games played

In Battle Desk, confirm the rival’s attacking lineup, choose **Find defenses**, then open a matchup. NikkeHub opens both teams in slot order when it recognizes all ten units. Check Favorite Items, equipment, CP and cube settings on the destination page. The worksheet keeps the account inputs beside the matchup.

In Special Arena the grid shows each defense against each of the rival’s three attacks. A cell becomes favorable when the lower end of its 95% Wilson interval exceeds 50%. The comparison prioritizes options with at least two favorable matchups for each defense. Incomplete grids show which lanes still need results.

Enter in-game defending wins and losses for the selected rival and build. The board shows each simulator’s sample size and the difference from the observed win rate. You can revise or clear the in-game totals. Trial records survive reloads in the same online tab when session storage is available. The standalone HTML keeps them in memory during the session.

The EX-S receipt importer matches completed batches by both teams and their positions. You can select the folder where you save Arena EX-S receipts and review the matching files for the current attack or defense. The scan runs locally. You can change or forget the folder in the importer. When multiple builds match the same formation, select the build and check its settings before adding the result. Importing the same batch again adds no fights.

## Checking for a new edition

Use **Check for updates** in the header to check the published Arena Atlas release. The standalone edition can save a verified copy to your device.

For each public release, increment `LOCAL_BUILD` in `dist/lab.js` (use `YYYYMMDDNN`, where `NN` is the release number for that day). The Pages build generates `release.json` from that value and the SHA-256 digests of the two finished HTML files. Publish the generated manifest, both HTML files and `sw.js` together.
