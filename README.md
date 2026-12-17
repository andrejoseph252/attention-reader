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

- **Bottom bar:** Library, Contents, Search, **▶ Flow** (in the middle), Annotations, `Aa` (reading settings). Tapping the header (chapter, section and progress) also opens Contents.
- **Library** (books button, left of the bottom bar): add several `.md` files at once, or paste Markdown. Books are kept on the device in IndexedDB and work offline. You can also drag files onto the page on a desktop or iPad.
- **Reading settings (`Aa`):** a live preview, and sections you can jump between:
  - *Look:* skin (Ink: black for OLED; Dusk: dark blue-grey; Paper: warm light; Day: bright light), an accent colour per skin, font (Serif: Newsreader; Book: Literata; Sans: Geist; Mono: Geist Mono), size, line height, text contrast (to dim the text for reading in the dark). On the light skins the header sits on a dark band, so the iPhone's white status-bar text stays readable.
  - *Shape:* reading mode (Codeshape, Soft scan, Prose), guide rails (lines, coloured by depth, dotted or off), clause indent, clause and thought-group spacing, margins, column width (wide screens), left or justified (with hyphenation), paragraph numbers. A clause that wraps indents its second line a little, so it never looks like a new clause.
  - *Turns:* highlight style (color, muted, bold only), and negations, pivots, dates & citations each on or off.
  - *Flow:* the same speed and options as Flow's own sliders button.
  - *More:* hide the bars while reading, what a tap on the page does (show the bars, or turn pages: left third back, right third forward), progress for the chapter or the whole book, reading speed for the minutes left, keep the screen on (where the browser supports it).
  - *Reset to defaults*, with Undo. Everything is saved on the device.
- **Flow (text types itself out):** tap **▶** in the bottom bar. From where you are reading, the text appears at a steady pace, like a reply streaming in, and the page follows so the newest words stay at eye level; everything you have read stays on screen. Tap the text to pause or play. To change speed while it plays, put your thumb anywhere and drag up (faster) or down (slower), like a game's thumbstick: the further you pull, the quicker the speed changes, a small wobble does nothing, and back in the middle it holds; let go to keep the new speed (remembered). **−** / **+** step the speed too, **«** to go back a line, **✕** to stop. While paused, drag to scroll back as usual; a mouse wheel pauses. The sliders button chooses whether words fade in or just appear (they just appear unless you turn fading on); word by word, a few words, or a whole clause at a time; text ahead hidden or faint; whether read text softens; and natural pauses at commas, sentence ends and new thoughts. On a keyboard: space plays and pauses, ← goes back, ↑/↓ change speed, Esc stops.
- **Books written a section at a time:** in the Library, tap **⋯** on a book, then **Add sections**, and pick one or more `.md` files. They are added to the end of that book in file-name order ("part 2" before "part 10"); each file's frontmatter is ignored, and a section already in the book is skipped. The book keeps its cover, name, reading place, pins, highlights and notes. Undo is offered right after.
- **Fix headings in Contents:** open Contents and tap **Edit**. Each chapter, section and subsection title becomes a text field: type over it to rename it (only that heading's line in the Markdown changes). The **⋯** beside a heading makes it a chapter, section or subsection, merges an empty label heading such as `# II` into the heading after it (as one chapter: "II" above the real title), or deletes the heading line (the text under it stays). Every change can be undone from the message that follows. **Done** goes back to the normal list.
- **Edit the text:** in the Library, tap **⋯** on a book, then **Edit text** (also at the bottom of Contents' edit mode). The book's Markdown opens in a plain editor with **Find** (next / previous, Replace, Replace all, a regular-expression switch and a match-case switch) and **Clean up**: one-tap fixes for exporter leftovers (backslashes that aren't needed, `> > >` depth markers, spaces at line ends, runs of blank lines), each showing how many places it changes and an example first, plus quick finds for `1\.`, stray `\`, empty `** **`, smart quotes and blank lines. **Save** keeps your reading place; **Cancel** with unsaved changes asks again before throwing them away. After an edit, pins, highlights and notes are found again by their text; any that can't be are counted in the message after saving and listed as not found in Annotations.
- **Highlights and notes:** select text (press and hold on iPhone) and a bar appears below it: five highlight colours, Note and Copy. Tap a highlight to change its colour, add a note, copy or remove it. A note can also go on a passage without colour. A small marker follows each noted passage; tap it to read or edit the note. Highlights can cover part of a clause or run across several; they are anchored to clause and character positions (with the quoted text as a check), so they stay put through reading modes, fonts, sizes and reloads.
- **Annotations** (bookmark button): pins, highlights and notes in book order, grouped by chapter, with filters (All / Highlights / Notes / Pins). Tap an entry to jump there (with *Return to previous spot*), edit its note, or delete it (with Undo). **Export** sends them as Markdown to the share sheet, or copies them (with a Download option) where there is no share sheet.
- **Gestures:** tap the page to show or hide the controls; they also hide when you scroll down and come back when you scroll up. Double-tap a clause to pin it; press and hold selects text. With a keyboard, the arrow keys, Page Up / Down and the space bar turn pages.
- **Search** tolerates typos and also looks through your notes (switch off with *Include notes*). Tapping a result pulses that clause, and a toast offers *Return to previous spot*.
- **Memory:** your position, pins, highlights and notes are saved per book on this device (deleting a book removes them); settings are shared by all books.

## Look

Fonts are served with the app from `fonts/` (Newsreader, Literata, Geist, Geist Mono; SIL Open Font License, licence files alongside) and cached for offline use, with system fonts as fallbacks. A book without an uploaded cover gets a generated one (one of seven designs, picked from its title); an uploaded cover is shown exactly as uploaded.

## Develop

```sh
python3 -m http.server     # then open http://localhost:8000
npm test                   # parser tests; also checks js/sample.js matches sample.md
npm run sample             # regenerate js/sample.js after editing sample.md
```

`index.html` also works opened straight from disk; only the offline service worker needs http(s).

## Deploy

Pushing to `main` runs the tests and publishes to GitHub Pages through `.github/workflows/pages.yml`. To set it up once: Settings → Pages → Source: **GitHub Actions**. Updates show on the next refresh or app launch: the service worker is network-first and only falls back to its cached copy when offline.

On the iPhone, open the Pages URL in Safari, then Share → **Add to Home Screen**.
