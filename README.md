# 👻 Ghost Typer

A typing test where you race **a ghost of your own best run**.

Every time you set a personal best, that exact run (every keystroke, pause and backspace) is saved as your ghost. Next race, it types alongside you in real time, so you can see whether you're ahead or behind as you go.

**Play it:** https://sambit1110.github.io/ghost-typer/

## Features

- **Race your ghost live:** a ghost caret moves through the text, a two-lane race track shows both of you, and a chip tells you if you're *ahead* or *behind* and by how many seconds.
- **No ghost yet?** You race a 40 WPM pace ghost until your first finished run.
- **Modes:** 10, 25 or 50 random words, or Sentences.
- **Results:** WPM, accuracy, raw speed, time, your margin against the ghost, and a speed-over-time chart comparing you with your ghost.
- **Confetti** when you beat your ghost or set a new best.
- **History** of your recent races, plus a share button that copies your result.
- **Keyboard first:** `Tab` for a new text, `Esc` to restart, `Enter` for the next race.
- Dark and light themes, works on phones, and respects "reduce motion".
- **Private:** no accounts and no server. Your ghosts and history live in your browser's local storage.

## Run it locally

ES modules don't load from `file://`, so serve the folder with any static server:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Deploy on GitHub Pages

Push to GitHub, then go to **Settings → Pages**, choose *Deploy from a branch*, pick `main` and `/ (root)`, and save.

## How the ghost works

During a race the app logs `[milliseconds, position]` every time your typed text changes. When you set a new best, that log is saved for the mode. On the next race, the ghost's position at time *t* is looked up in the log (binary search), so it replays your real rhythm, including hesitations and corrections. If the new text is longer than the one you set the record on, the ghost keeps going at its average speed.

| File | What it does |
| --- | --- |
| `index.html` | Page structure |
| `style.css` | Design tokens, themes, layout and animation |
| `app.js` | Typing engine, ghost replay, results, chart and history |
| `words.js` | Word list and original practice sentences |
| `motion.js` | Scroll and reveal animations: split text, drifting hero, velocity marquee, count-ups, cursor ring |
| `confetti.js` | Tiny dependency-free confetti |

## License

[MIT](LICENSE)
