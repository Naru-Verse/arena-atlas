# Arena Atlas

A visual PvP field guide for GODDESS OF VICTORY: NIKKE.

**[Open Arena Atlas](https://naru-verse.github.io/arena-atlas/)**

- [Burst rankings](https://naru-verse.github.io/arena-atlas/#rankings) compare PvP builds across five burst checkpoints.
- [Team matchups](https://naru-verse.github.io/arena-atlas/#teams) show the core units, slot order, variations and counters for each team family.
- **Offline guide**. Use **Download offline guide** at the bottom of the site. Open the downloaded HTML file in your browser whenever you want. [View the offline file](https://github.com/Naru-Verse/arena-atlas/blob/main/offline/Arena-Atlas.html).

## Editing the guide

[Download the editable source](https://raw.githubusercontent.com/Naru-Verse/arena-atlas/main/arena-atlas-source.zip) and extract it. It includes the original JavaScript, stylesheets, data, portraits, source images and Python builder. Open `dist/index.html` to preview your edits.

After making a change, run `python3 scripts/build-offline.py` from the extracted folder. Upload the generated `dist/offline/Arena-Atlas.html` to `offline/Arena-Atlas.html`. Upload another copy as `index.html`, with the footer download link pointing at `./offline/Arena-Atlas.html`. Refresh the source ZIP with your edits. GitHub Pages serves these files directly from `main`.

The guide’s **Sources & credits** panel lists research and artwork credits.
