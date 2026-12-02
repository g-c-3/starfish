# Sandbox tools

Development aids for testing the Office readers without a device. Not part of the app: nothing here is bundled or imported by `src/`.

- `setup.sh`: installs node and python packages, links `node_modules` for the repo's source.
- `make_ppt.py`, `make_xls.py`: build sample files (styled text, pictures, backgrounds and master shapes, gradients, free-forms; pictures, five charts, shapes, a plain workbook) and convert them to `.ppt` / `.xls` with the office suite.
- `dump.mjs`: prints what the `.ppt` or `.xls` reader makes of a file.
- `make_doc.py`, `doc-check.mjs`: build a Word 97 sample and a copy whose bold is written as 0x81 (the opposite of the style), and check that the reader gives the same bold runs for both (Decision 617). Usage: `node doc-check.mjs [src_dir]`.
- `copy.mjs`: makes the `.pptx` copy of a `.ppt`.
- `mount.mjs`: mounts the app's viewer on a file in a simulated page and prints what it drew.
- `browser.py`: mounts the Word viewer on a `.docx` in a real browser and prints, per sheet, how far its content runs past the sheet; saves screenshots of chosen sheets (Decision 530).
- `slides.py`: mounts the PowerPoint viewer on a `.pptx` in a real browser, saves a screenshot of each slide listed and prints the text that runs past its shape (Decision 564).
- `slidetap.py`: taps the PowerPoint viewer with real touch events (left half, right half, quick taps) and checks that a slide is put on the stage with its pictures decoded (Decision 564).
- `slidefull.py`: tests the slide number button and overview, full screen, long press, Back and the landscape fill with real touch events (Decisions 565 to 567).
- `help-check.mjs`: Help as cards with the real `index.html`, `help.js`, the content and `motion.js`: section cards, a section as a second view, Back order, search, reset (Decision 612). Usage: `node help-check.mjs [src_dir]`.
- `settingsdash-check.mjs`: the overview tiles with the real `index.html` and a stub of the app: the tiles, what each opens, the Help button, tones (Decision 610). Usage: `node settingsdash-check.mjs [src_dir]`.
- `startup-check.mjs`: fails when `onUnlocked` or the top level of the DOMContentLoaded handler in `app.js` awaits a network call or a prompt (Decision 608). Usage: `node startup-check.mjs [src_dir]`.
- `setpages-check.mjs`: the Settings pages in a simulated page with the real `index.html` (Decision 607). Usage: `node setpages-check.mjs [src_dir]`.
- `setpages-motion-check.mjs`: which page leaves and arrives when a Settings page opens and closes, with the real `motion.js`. Usage: `node setpages-motion-check.mjs [src_dir]`.
- `i18n-extract.mjs`: tags the static strings of `index.html` with `data-i18n` and `data-i18n-attr` and writes `src/js/strings-en.js` (Decision 605). Usage: `node i18n-extract.mjs src/index.html src/js/strings-en.js`.
- `i18n-check.mjs`: checks the string table against `index.html` and `i18n.js`: keys and texts agree, English writes nothing, a pseudo-language reaches every marked element. Usage: `node i18n-check.mjs [src_dir]`.
- `charts.mjs`: draws the charts of an `.xls` to SVG with the app's chart code.

Typical run: `sh setup.sh`, `python3 make_xls.py /tmp/s`, `node dump.mjs /tmp/s/in8.xls`, `node mount.mjs /tmp/s/in9.xls`.
`SRC` sets the source folder (default `/home/claude/repo/src/js`).
- `patch-check.py`: makes patches from sample APK-like files with `scripts/make-patch.py`, applies them with `scripts/java/ArklyPatchCore.java` under a small heap and compares byte for byte; also compiles `ArklyPatchBridge.java` against stub Android classes (Decision 620). Needs `javac` and `pip install bsdiff4`. Usage: `python3 patch-check.py`.
- `update-patch-check.mjs`: the patch choice in `update-check.js` and the patch-or-whole flow in `update-install.js`, with stub plugins and a stub `window.ArklyPatch` (Decision 622). Usage, from the repo root: `node scripts/sandbox/update-patch-check.mjs`.
- `a11y-check.py`: static check of `src/index.html`: every control has a name, every `aria-labelledby` target exists, no id repeats, every dialog is named (Decision 623). Usage: `python3 a11y-check.py [index.html]`.
- `contrast-check.py`: WCAG contrast of the theme's text pairs in `style.css`, light and dark; fails below 4.5:1 (Decision 624). Usage: `python3 contrast-check.py [style.css]`.
- `fmt-check.mjs`: the locale helper `src/js/fmt.js` and the amount code in `src/js/money.js` under four phone locales and both clock settings (Decision 626). Usage, from the repo root: `node scripts/sandbox/fmt-check.mjs`.
- `passcheck-check.mjs`: `passcheck.js` and `pdfopen.js` after their strings moved to the table: English output equals the previous text, every key exists (Decision 628). Needs esbuild. Usage, from the repo root: `node scripts/sandbox/passcheck-check.mjs`.
- `explorerops-browse-check.mjs`: `explorer-ops.js` and `browse.js` after their strings moved to the table: English output equals the previous text, every key exists (Decision 629). Needs esbuild. Usage, from the repo root: `node scripts/sandbox/explorerops-browse-check.mjs`.
- `bytesview-check.mjs`: `bytesview.js` after its strings moved to the table: every file-type label word for word, every type key reached, the panel's texts (Decision 630). Needs esbuild and jsdom. Usage, from the repo root: `node scripts/sandbox/bytesview-check.mjs`.
- `archive-epub-pdf-check.mjs`: `pdfpages.js`, `explorer-archive.js` and `epubview.js` after their strings moved to the table: every error and label word for word, from real inputs (Decision 631). Needs esbuild, jsdom, pdf-lib and fflate (`setup.sh`). Usage, from the repo root: `node scripts/sandbox/archive-epub-pdf-check.mjs`.
- `media-pages-check.mjs`: `videoplayer.js` mounted in a DOM (labels, loop, fit and skip hints, error), and the words of `textrender.js` and `setpages.js`, after their strings moved to the table (Decision 632). Needs esbuild and jsdom. Usage, from the repo root: `node scripts/sandbox/media-pages-check.mjs`.
- `phonegallery-check.mjs`: `phonegallery.js` after its strings moved to the table: the screen mounted beside the previous module in every state (no bridge, access gate, list, selection, viewer, empty, error) reads word for word the same, every key exists and is used (Decision 633). Needs esbuild, jsdom and the Capacitor packages (`setup.sh`). Usage, from the repo root: `node scripts/sandbox/phonegallery-check.mjs <previous phonegallery.js>`.
- `docedit-check.mjs`: `docedit.js` after its messages moved to the table: each message word for word as the previous module, and every editing call that can refuse run through both modules on a sample with a table (Decision 634). Needs esbuild, jsdom and fflate (`setup.sh`). Usage, from the repo root: `node scripts/sandbox/docedit-check.mjs <previous docedit.js>`.
- `odtedit-check.mjs`: `odtedit.js` after its messages moved to the table: each message word for word as the previous module, and bad files and every editing call that can refuse run through both modules on a sample with a table and a list (Decision 635). Needs esbuild, jsdom and fflate (`setup.sh`). Usage, from the repo root: `node scripts/sandbox/odtedit-check.mjs <previous odtedit.js>`.
- `pptxedit-check.mjs`: `pptxedit.js` after its messages moved to the table: each message word for word as the previous module, and a bad file and every editing call that can refuse run through both modules on a one-slide presentation with a text box and a merged table (Decision 636). Needs esbuild, jsdom and fflate (`setup.sh`), and a sample file (python-pptx builds one). Usage, from the repo root: `node scripts/sandbox/pptxedit-check.mjs <previous pptxedit.js> <sample.pptx>`.
