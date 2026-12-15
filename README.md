# Attention Reader

A static web app for training sustained attention while reading. Upload a Markdown file in the format below and read it in one of two modes. Nothing is uploaded anywhere; files are read in the browser.

- **Flash**: one word (or 2–3) at a time at a fixed spot, with the optimal recognition point highlighted (RSVP).
- **Guided pacer**: the full text with a moving highlight at your chosen WPM. Optional bionic emphasis.
- Pace is set by WPM, with longer pauses at punctuation and paragraph ends.
- Comprehension questions pause reading; a score and effective WPM show at the end.
- Position is remembered per file (localStorage). Keys: Space, ←/→, ↑/↓ (speed), M (mode).

## File format

```markdown
---
title: Optional title
wpm: 250
---

# Document title

## Section heading

Paragraphs of text. Inline Markdown (bold, links, code) is stripped.

? A comprehension question?
- Wrong option
+ Correct option
- Wrong option
```

`?` starts a question; `+` marks the correct option, `-` the others. Questions appear where they are written. Without `##` headings everything goes into one "Introduction" section.

## Develop / deploy

No build step. `python3 -m http.server`, then open the page. `npm test` runs the parser tests. Pushing to `main` deploys via GitHub Pages (set Settings → Pages → Source to "GitHub Actions").
