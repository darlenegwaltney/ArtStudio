# Art Studio

Turn a museum painting or your own photo into a realistic drawing, then paint it on screen or follow a step-by-step guide at a real easel.

## What it does

- **135 public domain art pieces**, sorted by how the original was made, or start from your own photo
- **Digital projects:** paint over gentle pencil or sharp ink lines, freeform or by number, in 11 mediums from oil and watercolor to charcoal and felt pen
- **Physical projects:** an easel guide with brushes, colors to mix, techniques, a grid, checkoffs, and a map of where each color goes
- **My supplies:** list the paints and tools you own, and the guide mixes from those
- **Inspire me:** a random picture with a medium that suits it
- **Finished pieces** gallery, and print files (JPEG, PNG, PDF) in standard or custom sizes

## Put it online with GitHub Pages

1. Create a new repository on GitHub and add everything in this folder to it, with `index.html` at the top level.
   GitHub's website takes up to 100 files at a time, and the `img` and `thumb` folders have 135 each. [GitHub Desktop](https://desktop.github.com) adds them all at once.
2. In the repository, open **Settings**, then **Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, pick `main` and `/ (root)`, and save.
4. After a minute or two the page shows your link, like `https://your-name.github.io/art-studio/`.

On a free GitHub account, Pages needs the repository to be public.

## Run it on a computer

There is nothing to install or build. From this folder, start any small web server and open the address it shows:

```
python3 -m http.server 8000
```

Then visit `http://localhost:8000`. Opening `index.html` by double-clicking will not work fully, because browsers block some picture features for local files.

## Where your work is kept

Projects, photos, supplies and finished pieces stay in the browser you made them in. Nothing is uploaded. Clearing the browser's site data erases them, and they do not move between devices. Save a print file of anything you want to keep.

## Files

| File | What it holds |
|---|---|
| `index.html`, `style.css`, `app.js` | The screens |
| `engine.js` | How each medium and brush behaves |
| `sketch.js`, `trace.js` | Turning a picture into a drawing or numbered shapes |
| `guide.js`, `coach.js` | Easel steps, techniques and notes for each picture |
| `supplies.js` | Paint and tool lists, and color mixing |
| `subjects.js`, `img/`, `thumb/` | The picture library |

To add a picture, put a 1250 × 1000 (or 1000 × 1250) JPEG in `img/`, a small WebP with the same name in `thumb/`, and a line in `subjects.js`.

## Credits

Pictures are from The Metropolitan Museum of Art Open Access collection. See [CREDITS.md](CREDITS.md). The typeface is Figtree, under the SIL Open Font License in `fonts/LICENSE.txt`.
