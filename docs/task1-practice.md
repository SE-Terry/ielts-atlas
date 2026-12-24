# Academic Writing Task 1 practice

Open `reports/task1-practice.html` locally for questions grouped by visual type. The companion CSV links each ready prompt to its visual and any matching examiner samples. Original exercises also include the numerical series, map labels or process steps in the supporting data column. Links are relative to the reports directory.

## Local backup and rebuild

Keep the practice PNGs in `data/practice/`, the generation script, input TSV, review and manifest in `data/raw/resources/atlas-practice/`, and the reviewed legacy metadata in `data/raw/resources/legacy-msg/review.json`. These files and the generated reports are deliberately ignored by Git. Preserve the attachments and raw data with the normal local backup. A fresh clone has no practice content.

The searchable index filters by topic, location, visual type and source. The World Bank filter identifies original exercises based on [World Development Indicators](https://datatopics.worldbank.org/world-development-indicators/). The local `sources.json` in the practice resource directory records the bulk archive URL, digest, provider and license of each included indicator. All selected series carry CC BY 4.0. Values are rounded, some units are scaled, and the final pie slice absorbs rounding differences. Only observations with complete data for the chosen years are included. Multiple exercises can cover the same subject with different places and periods.

The initial historical series use the [gapminder teaching subset](https://jennybc.github.io/gapminder/reference/gapminder.html) from [this TSV](https://raw.githubusercontent.com/jennybc/gapminder/main/inst/extdata/gapminder.tsv). Figures are rounded and based on free material from [Gapminder](https://www.gapminder.org/free-material/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Original figures outside those two collections are illustrative. All original prompts carry the category `original_practice`.

For a new original exercise, add a PNG or JPEG and a SHA-256 keyed review entry with `approved`, `description`, `visual_type` and `data`. The data belongs to the document, separate from the question. Legacy images may have a reviewed `description` to replace OCR and add standard instructions. Set `excluded_reason` for an inconsistent or repeated visual to keep it out of practice.

After changing local practice files, run the following from the repository root with the rest of the local archive in place. The acquisition step is unnecessary for an unchanged archive.

```sh
uv run ielts-kb acquire --source atlas-practice
uv run ielts-kb rebuild
python3 data/raw/resources/atlas-practice/index.py
pnpm dataset:import --dry-run
pnpm dataset:import
pnpm dataset:verify
```

The research entries for third-party Task 1 images, feedback and map answers in `config/sources.yaml` are metadata only. Response counts include multiple submissions to the same question. Their scores have no verified examiner attribution.
