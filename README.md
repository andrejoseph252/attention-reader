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

- **Bottom bar:** Library, `Aa` (reading settings), Contents, Search, Saved context. Tapping the header (chapter, section and progress) also opens Contents.
- **Library** (books button, left of the bottom bar): add several `.md` files at once, or paste Markdown. Books are kept on the device in IndexedDB and work offline. You can also drag files onto the page on a desktop or iPad.
- **Reading settings (`Aa`):** a live preview, and sections you can jump between:
  - *Text:* reading mode (Codeshape, Soft scan, Prose), font, size, line height, left or justified (with hyphenation).
  - *Theme:* OLED, Sepia, Daylight, Slate; an accent colour per theme; text contrast, to dim the text for reading in the dark.
  - *Layout:* margins, column width (wide screens), clause indent, clause and thought-group spacing, guide rails (lines, coloured by depth, dotted or off), paragraph numbers.
  - *Highlights:* style (color, muted, bold only), and negations, pivots, dates & citations each on or off.
  - *Controls:* hide the bars while reading, what a tap on the page does (show the bars, or turn pages: left third back, right third forward), progress for the chapter or the whole book, reading speed for the minutes left, keep the screen on (where the browser supports it).
  - *Reset to defaults*, with Undo. Everything is saved on the device.
- **Gestures:** tap the page to show or hide the controls; they also hide when you scroll down and come back when you scroll up. Double-tap or press and hold a clause to pin it. With a keyboard, the arrow keys, Page Up / Down and the space bar turn pages.
- **Search** tolerates typos. Tapping a result pulses that clause, and a toast offers *Return to previous spot*.
- **Memory:** your position, settings and pins are saved per book.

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
