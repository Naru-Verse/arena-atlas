# Arena Atlas

A visual PvP field guide for GODDESS OF VICTORY: NIKKE.

**[Open Arena Atlas](https://naru-verse.github.io/arena-atlas/)**

- [Defense builder](https://naru-verse.github.io/arena-atlas/#defense) builds formations from your roster for Rookie, Special and Champion Arena. Share your own public BlaBlaLink profile, or import your roster from a local file. The online lookup sends your share identifier to the [community NIKKE API](https://github.com/leegunwoooo/nikke-api). File imports and team selection run on your device.
- [Burst rankings](https://naru-verse.github.io/arena-atlas/#rankings) compare PvP builds at five checkpoints.
- [Team matchups](https://naru-verse.github.io/arena-atlas/#teams) show each family’s core, slot order, variations and counters.
- For an offline copy, select **Download offline guide** on the site. Open the saved HTML in a browser. Use a roster file or enter your units when building teams offline.

The defense builder accepts ShiftyPad sharing links with `uid` or `openid`. If the detailed lookup fails, it can read the full public roster by game server. When several servers contain Nikkes, choose the server you play on. Expand **Positions, CP & cubes** on a team to see its P1–P5 order, opening Burst roles and equipment. **Review roster → Export roster JSON** saves a local copy for another device or for offline use.

## Editing and publishing

[Download the editable source](https://raw.githubusercontent.com/Naru-Verse/arena-atlas/main/arena-atlas-source.zip) and extract it. Open `dist/index.html` to preview. The `dist` folder contains the interface, planning logic, research data, credits, fonts and illustrations. No account data is bundled with the guide.

Run `python3 scripts/build-offline.py --pages-dir ../arena-atlas-release` from the extracted folder. Publish the contents of `../arena-atlas-release` to the root of the Pages branch. The build writes the online `index.html`, `offline/Arena-Atlas.html`, the editable source ZIP and this README. Keep `.nojekyll` at the repository root.
