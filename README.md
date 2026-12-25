# Codeshape Reader

A mobile-first reader, tuned for iPhone Safari and Add to Home Screen, that shows prose as clause trees. Root clauses sit flush left, dependent clauses step in along guide rails, and words that flip a sentence's meaning are highlighted. It is static files only: no backend, and no build step.

## The Codeshape format

```markdown
---
title: Book title          # optional; otherwise the filename, then the first # heading
author: Someone
part: Part One
---

# Chapter                  (# = chapter, ## = section, ### = subsection: the contents build from these)

## Section

A root clause sits flush left,
> a clause that depends on it starts with >,
>> one that depends on that starts with >> (or > >),
>>> and so on.
Each line is one clause. A blank line ends a thought group.
```

The reader highlights these automatically, with no markup needed:
- **Negations:** not, never, no, without, cannot, neither, nor, n't…
- **Pivots:** but, however, although, because, therefore, if, until, whereas…; FOR and YET only when written in capitals.
- **Dates:** `1000 B.C.E.`, `185 C.E.`, `1945`.
- **Citations:** `(Mark 8:27–33)`, `[Jer. 23:5–6]`.

Bold, italics, links and code work as usual. See `sample.md`, which also loads on first launch.

## Using it

- **Bottom bar:** five icons, left to right: **Library**, then after a thin line **Settings** (how reading looks and behaves), **Bookmark** (jumps back to the place you saved; the icon is filled in when there is one), **Notes** (highlights and notes), **Contents** (with **Search this book** at the top).
- **Top of the page:** the text runs to the very top of the screen and fades out under the clock. A small glass capsule under the Dynamic Island shows where you are and how far (a ring and a percentage); it hides with the bottom bar as you read, and tapping it opens Contents, which also shows the time left.
- **Shaping (plain text in, Codeshape out):** paste or add any English text and the app shapes it itself, on the device, offline, with no AI service. It mends broken lines and hyphenation, finds headings, splits sentences, reads their grammar (`js/grammar.js`, a port of spaCy's small English parser; weights in `data/english.bin`), steps subordinate clauses in and brings the main clause back out (`js/clause.js`), and bolds negations and pivots. Texts with short sentences (stories, talk) keep each paragraph together; long-sentenced ones (articles) get a gap after every sentence. Every sentence is checked against its source, so no word is added, dropped or changed. Text that is already shaped is left alone. After pasting, **Keep plain** undoes it.
  - *Books* (sentences of more than 17 words, no cited years or note numbers) are laid out by breaks learned from shaped books: `js/breaks.js`, two small sets of decision trees in `data/breaks.json` (140 KB) that look at the grammar around each word. *Stories* and *articles* keep the rules in `js/clause.js`. If the trees cannot load, the rules do everything.
- **PDF books** (`js/pdfread.js`, `js/pdfbook.js`): Mozilla's PDF.js (`vendor/`, Apache 2.0, fetched the first time a PDF is added) gives the pieces of text on each page; these are put back into lines, columns, paragraphs and chapters. Running headers, page numbers, note numbers, title pages and printed contents are left out only on evidence, footnotes go to the end of their chapter, captions, tables, the words inside figures and a paper's references are set aside (and can be ticked back), italics are kept, verse keeps its lines, photographed books with a text layer have their uneven letter sizes evened out first, and a preview lists everything left out so it can be put back.
- **Scanned PDFs** (`js/ocr.js`): pages that are only pictures are read on the device with Tesseract (`vendor/ocr/`, Apache 2.0, 7 MB, fetched the first time a scan is added, then kept offline). The light is evened and the page straightened first; up to three pages are read at once; pages already read are kept until the book is added, so closing the app halfway loses nothing.
- **EPUB books** (`js/epub.js`): unzipped and read on the device, no library. Chapters come from the book's own contents list, its heading tags or, where a file has neither, from how lines are styled. Title and copyright pages, printed contents, page numbers and note numbers are left out and listed in the same preview; notes go to the end of their chapter; italics, verse and plays keep their form; the book's cover is used unless you chose one. Locked (DRM) and picture-only files say so.
- **Library**: add several `.md` or `.txt` files at once, or paste text. Books are kept on the device in IndexedDB and work offline. You can also drag files onto the page on a desktop or iPad.
- **How the Library is arranged:** by what you are doing with a book, which the app already knows, so there is nothing to file by hand: the book you are in (**Continue**), **Also reading**, **Up next** (not started; one sideways row), **Collections** (with the article to read next), and **Finished** at the bottom. Finished books stand spine out on glossy shelves by year, in the colors of their covers (`js/shelf.js`). Tap a spine to pull the book out: its full cover, rating and ⋯ menu appear under the shelf; **Put back** (or a tap on the gap) returns it. **All by color** shows every cover at full size, sorted by color, name or latest.
- **Backup and restore** (at the bottom of the Library): **Back up** makes one `.json` file with everything: books, covers, collections, highlights, notes, reviews, places, reading time and settings (on the iPhone through the share sheet, for example *Save to Files*). **Restore** reads it back, says what is in it first, and leaves anything that is not in it alone. Use it to move to another device, or before removing the app from the Home Screen: a Home Screen app keeps its own data, and deleting its icon deletes that data.
- **Settings:** a live preview, and sections you can jump between:
  - *Look:* skin (Ink: black for OLED; Dusk: dark blue-grey; Paper: warm light; Day: bright light), an accent colour per skin, font (Serif: Newsreader; Book: Literata; Sans: Geist; Mono: Geist Mono), size, line height, text contrast (to dim the text for reading in the dark). On the light skins a slim dark cap sits behind the iPhone's white status-bar text so it stays readable.
  - *Shape:* reading mode (Codeshape, Soft scan, Prose), guide rails (lines, coloured by depth, dotted or off), clause indent, clause and thought-group spacing, margins, column width (wide screens), left or justified (with hyphenation), paragraph numbers. A clause that wraps indents its second line a little, so it never looks like a new clause.
  - *Turns:* highlight style (color, muted, bold only), and negations, pivots, dates & citations each on or off.
  - *More:* hide the bars while reading, what a tap on the page does (show the bars, or turn pages: left third back, right third forward), progress for the chapter or the whole book, reading speed for the minutes left, keep the screen on (where the browser supports it).
  - *Reset to defaults*, with Undo. Everything is saved on the device.
- **Collections (a set of articles in one place on the shelf):** add several `.md` files at once and choose **As a new collection** (or add them to one you have, or as separate books). A collection is one tile with its own cover; tap it and the cover opens out into the collection: its name, how much you have read, **Continue** (the article you were last in) and the list of articles. **+** there adds more; **⋯** renames it, changes its cover or removes it. Each article keeps its own place, highlights, notes and finished mark. Search titles, sort by **Recent** (unread first) or **A–Z**, and filter by **topics** you name yourself (⋯ on an article, then **Topics**; an article can have several). ⋯ also moves an article in or out. While reading an article, **Annotations** can show **This article** or the **Whole collection**, grouped by article, with search and export. An article is named by its own top heading rather than its file name.
- **Books written a section at a time:** in the Library, tap **⋯** on a book, then **Add sections**, and pick one or more `.md` files. They are added to the end of that book in file-name order ("part 2" before "part 10"); each file's frontmatter is ignored, and a section already in the book is skipped. The book keeps its cover, name, reading place, highlights and notes. Undo is offered right after.
- **Fix headings in Contents:** open Contents and tap **Edit**. Each chapter, section and subsection title becomes a text field: type over it to rename it (only that heading's line in the Markdown changes). The **⋯** beside a heading makes it a chapter, section or subsection, merges an empty label heading such as `# II` into the heading after it (as one chapter: "II" above the real title), or deletes the heading line (the text under it stays). Every change can be undone from the message that follows. **Done** goes back to the normal list.
- **Edit the text:** in the Library, tap **⋯** on a book, then **Edit text** (also at the bottom of Contents' edit mode). The book's Markdown opens in a plain editor with **Find** (next / previous, Replace, Replace all, a regular-expression switch and a match-case switch) and **Clean up**: one-tap fixes for exporter leftovers (backslashes that aren't needed, `> > >` depth markers, spaces at line ends, runs of blank lines), each showing how many places it changes and an example first, plus quick finds for `1\.`, stray `\`, empty `** **`, smart quotes and blank lines. **Save** keeps your reading place; **Cancel** with unsaved changes asks again before throwing them away. After an edit, highlights and notes are found again by their text; any that can't be are counted in the message after saving and listed as not found in Annotations.
- **Your place (the ribbon):** **double-tap** a line to save your place there. A ribbon in the skin's accent hangs down the right margin to that line, and a thread from it underlines the words. There is one place per book: double-tap another line and it moves there, double-tap it again to clear it (both with Undo). Read past it and the ribbon's end stays under the clock; tap it, or the **Bookmark** button in the bottom bar, to go back (with *Return to previous spot*). It is kept under `cs:place:<id>`, apart from the highlights, and it stays on its line when the text is edited. In a book from before the ribbon, the newest line highlight is taken as the place, and stays a highlight too.
- **Line highlights:** **swipe right across a line** to highlight all of it, like a marker pen; the ink follows your finger, in the colour you used last (yellow at first). Slide up or down before letting go to take more lines, and **swipe left** to wipe a highlight off (only the lines you swipe, with Undo). A swipe has to set off sideways and away from the screen's edges, so it stays out of the way of scrolling, selecting text and iOS's own edge swipe. With a mouse, select some words, pick a colour, then *Whole line*. To stretch a highlight later, tap it (or tap *Edit* in the toast that follows a swipe): its bar has **Up** / **Down** (one clause at a time) and two round handles appear on the block's edges: drag one to stretch or shrink the block clause by clause. A multi-line highlight is still one highlight, with one colour and one note. In the bar you can also change its colour, add a note, copy it or remove it.
- **Highlighting words:** press and hold to select (iPhone), and a bar appears below the selection: six colours, Note and Copy. Tap a word highlight to change its colour, add a note, copy, remove it, or turn it into a line highlight (*Whole line*). A note can also go on a passage without colour. A small marker follows each noted passage; tap it to read or edit the note. Highlights are anchored to clause and character positions (with the quoted text as a check), so they stay put through reading modes, fonts, sizes and reloads.
- **Writing a note:** a small card docks right above the keyboard, with the highlighted text quoted at the top. It saves as you type, and **Done** (or a tap outside it) just closes it: nothing is lost. Clear the text and there is no note. The card follows the visual viewport, so opening the keyboard never pushes the app up.
- **Notes** (in the bar): highlights and notes grouped by chapter. Filter by **All / Notes / Highlights** and by colour, search the highlighted text and your notes, sort by **Book** order or **Recent** (newest first within each chapter). Tap the pencil in the filter row to **name your colours** (for example yellow = Question, blue = Idea); the names show in the filter, the colour pickers and the export. Tap an entry to jump there (with *Return to previous spot*), edit its note, or delete it (with Undo). **Export** shares what the filters show as Markdown to the share sheet, or copies it (with a Download option) where there is no share sheet.
- **Finishing a book:** at the very end of the text a calm **The end** card has a **Finish book** button (it is part of the page, not a pop-up). It opens the finish sheet: the cover large with a glow in its own colours, the date, a short line of real figures, a **five-star rating with half stars** (tap, or drag a thumb across the stars; tap the value you already have to clear it), five quick tags (*Changed my thinking · Beautiful · Hard going · Would reread · Recommend*) and an optional **Your thoughts** box ("What will you remember?"). Everything saves as you go, and the sheet is keyboard-safe like the note card (the page never moves). **Done** plays a small finish animation (skipped with *Reduce motion*) and closes. For a book read elsewhere, use **⋯ → Mark as finished** in the Library.
- **On the shelf:** finished books stay where they are; they show a small **Finished** label and their stars under the cover (and in the Continue card). Tapping one still opens it to read. **⋯ → Your review** (or **See your review** on the end card) opens the same sheet with your rating, tags and thoughts editable, and under them every highlight and note in book order (tap one to jump there). **Read again** starts the book fresh from the first line: the finished review moves into the book's history (shown as *Earlier reading · date · stars*), the ribbon is cleared, highlights and notes stay. *Not finished yet* undoes a finish.
- **The figures:** only real ones are shown. From this version on the app records, per book, when you first read it (`cs:started:<id>`) and your **active reading time** (`cs:time:<id>`: counted only while the page is visible, no sheet is open, and you scrolled or touched the page in the last minute). The sheet shows days from start to finish, reading time, and how many highlights and notes the book has. A book that was already part-read before this version has no start date or time: it shows *days since added* instead (if it was added on an earlier day) and no reading time. The review is stored in `cs:review:<id>`; deleting a book deletes all of these.
- **Older pins:** pins from earlier versions became line highlights in the marker colour (once, when each book is next opened); the old list is kept in the browser under `cs:pins-old:<book>`.
- **Gestures:** tap the page to show or hide the controls (tap a highlight to open its bar); they also hide when you scroll down and come back when you scroll up. Double-tap a line to save your place, swipe right across a line to highlight it, swipe left to wipe that off; press and hold selects text. With a keyboard, the arrow keys, Page Up / Down and the space bar turn pages.
- **Search** tolerates typos and also looks through your notes (switch off with *Include notes*). Tapping a result pulses that clause, and a toast offers *Return to previous spot*.
- **Memory:** your position, saved place, highlights and notes are saved per book on this device (deleting a book removes them, with its review); settings are shared by all books.

## Look

Fonts are served with the app from `fonts/` (Newsreader, Literata, Geist, Geist Mono, and Archivo for book spines; SIL Open Font License, licence files alongside) and cached for offline use, with system fonts as fallbacks. A book without an uploaded cover gets a generated one (one of seven designs, picked from its title); an uploaded cover is shown exactly as uploaded.

The app icon is a strip of paper folded into a staircase, with a worm as its last step. `icons/fold.svg` is the source for the PNGs beside it; `fold-maskable-512.png` is the same drawing pulled in for Android's round icons.

## Develop

```sh
python3 -m http.server     # then open http://localhost:8000
npm test                   # parser, marks, editor and review tests; also checks js/sample.js matches sample.md
npm run sample             # regenerate js/sample.js after editing sample.md
```

`index.html` also works opened straight from disk; only the offline service worker needs http(s).

## Deploy

Pushing to `main` runs the tests and publishes to GitHub Pages through `.github/workflows/pages.yml`. To set it up once: Settings → Pages → Source: **GitHub Actions**. Updates show on the next refresh or app launch: the service worker is network-first and only falls back to its cached copy when offline.

On the iPhone, open the Pages URL in Safari, then Share → **Add to Home Screen**.
