# id office: new website (local draft, version 2)

## Run it
```
python -m http.server 5173 --directory site
```
Then open http://localhost:5173

## Pages
- `index.html`: the spiral. All 47 projects ride a helix around a white model tower; scrolling climbs it and the tower unfolds one floor per project. Click the front card or the name pill to open a project.
- `projects.html`: grid in the Unseen format (title, filter pills with counts, two columns, images bend while scrolling).
- `project.html?p=<slug>`: one project, its gallery, "Before construction" where it exists, next project.
- `about.html`, `services.html`, `contact.html`: the original texts.

## Where things live
- `site/js/i18n.js`: every piece of text, English and Greek, taken from the old idoffice.eu (spelling fixes only).
- `site/js/data.js`: the 47 projects, in the old site's order, with their original titles and categories.
- `site/assets/brand/`: the original id logo redrawn as SVG (`id-logo.svg` banner, `id-mark.svg` tile).
- `tools/build_pages.py`: generates the six HTML pages from one shared header and footer. Edit it, then run `python tools/build_pages.py`.
- `content/`: everything extracted from the old site (texts, full-size photos, raw pages).
- `_archive/site-v1/`: the first draft, kept in case anything is wanted from it.
- `.claude/skills/`: design skills installed for this project (Impeccable, Hallmark, Emil Kowalski, CloudAI-X three.js), markdown only.

## Notes
- The contact form opens the visitor's email app with the letter filled in, addressed to intzi@idoffice.eu. A real form backend can be added when the site is hosted.
- No internet needed: fonts (Open Sans and Lato, as on the original idoffice.eu), three.js and Lenis are bundled.
