# stack → 4D

**Imagine the fourth dimension by stacking.** A circle stamped along `z` becomes a
cylinder. A sphere stamped along a fourth axis `w` becomes a spherinder. This project
asks you for the length of the object along **every** dimension, does the mathematics,
and draws the result as a three-dimensional shadow of a four-dimensional solid.

![A cylinder drawn as a stack of circles](docs/cylinder.png)

<sub>The cylinder, drawn as the stack it actually is: 18 circles between `z = −h/2` and `+h/2`.
The glow is the depth cue — the top of the stack is nearer and pinker. `docs/spherinder.png`
shows the same treatment one dimension up.</sub>

---

## The idea

A dimension is not a mysterious extra place. It is a **direction you can stack in**.

```
point ──stack──► line ──stack──► circle ──stack──► cylinder ──stack──► spherinder
 (0D)             (1D)            (2D)             (3D)                (4D)
```

| dimension | object | what it is | the law |
| --------- | ------ | ---------- | ------- |
| 2D | circle | one disk | area = πr² |
| 3D | cylinder | **a stack of circles** along `z` | volume = πr²h |
| 4D | spherinder | **a stack of spheres** along `w` | 4-volume = (4/3)πr³L |
| 4D | cubinder | **a stack of cylinders** along `w` | 4-volume = πr²hL |
| 4D | tesseract | **a stack of cubes** along `w` | 4-volume = abcd |

Every row is the same move, one dimension up:

```
V(n-dimensional sweep) = V(the slice) × length of the stack
```

That single line is the whole project. A cylinder is not "a different kind of thing" from
a circle; it is infinitely many circles in a row. A spherinder is infinitely many spheres
in a row — in a direction you cannot point at.

## Run it

Requires Node 20.19+ (22 recommended).

```bash
npm install
npm run dev        # http://localhost:4173
```

The same mathematics, in your terminal — this one literally interviews you for a length
along every axis it uses:

```bash
npm run measure
npm run measure -- spherinder --d 2 --w 3
npm run measure -- tesseract --json
```

Other scripts:

```bash
npm test           # 13 tests over the formulas, the geometry and the projection
npm run build      # static site in dist/ (relative paths, deploy anywhere)
npm run preview    # serve the build
```

### The one-file version — no Node, no server

`npm run build:standalone` bakes the app *and* three.js into a single HTML file,
`standalone/stack-to-4d.html` (~620 kB). Double-click it: the whole visualiser opens in the
browser, works offline, from a USB stick, or on a machine with nothing installed — no Node,
no `npm install`, no dev server. A copy is committed to the repo, so it can also be
downloaded straight from GitHub. Rebuild it after changing the source.

### On Windows

Install **Node.js 22 LTS** from nodejs.org and **Git for Windows**, then in PowerShell
(Windows PowerShell 5.1 does not accept `&&`, so run the lines one at a time):

```powershell
cd $HOME
git clone https://github.com/coadwithAVI/4d.git
cd 4d
git checkout arena/32fded39-4d   # until this work is merged into main
npm install
npm run dev
```

Then open <http://localhost:4173/?canvas>. Two things that trip people up on Windows:

* If PowerShell says *"npm.ps1 cannot be loaded because running scripts is disabled"*, either
  run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once, or start `cmd.exe` instead
  and use the same commands there.
* If port 4173 is already taken by a forgotten server, find and kill it with
  `netstat -ano | findstr :4173` and `taskkill /PID <number> /F`.

No Windows-specific dependencies: the app is plain HTML, CSS and JavaScript served by Vite,
and the terminal version (`npm run measure`) runs anywhere Node runs.

### If the stage stays empty

The stage is drawn with WebGL2. If the browser will not give it a context — hardware
acceleration switched off, an old blocklisted GPU — the app no longer gives up: it falls
back to drawing the same geometry on a plain 2D canvas (no bloom, but every slider, the
shape list and the measurements still work). The words "Software renderer" in the corner
of the stage tell you that is what happened. Add `?canvas` to the URL to force that path
and compare.

![The same cylinder, drawn by the software renderer](docs/software-renderer.png)

For the smooth version, turn hardware acceleration back on:

* Chrome / Chromium — `chrome://gpu` should say **WebGL: Hardware accelerated**. If it says
  *Disabled*, open `chrome://settings/system` and enable **Use hardware acceleration when
  available**, then restart the browser.
* Firefox — `about:config`, set `webgl.disabled` to `false` and `webgl.force-enabled` to
  `true`.
* Either way, `npm run measure` needs no GPU at all.

## What you can change

**01 · Choose the object** — circle, cylinder, spherinder, cubinder, tesseract.

**02 · Length along every dimension** — each slider is a length measured along one axis.
For a round object the x/y (or x/y/z) lengths are tied together, because a circle's width
and height are the same number.

**03 · The stack** — how many slices to draw. *Replay the stacking* animates the copies
arriving one by one, which is the whole idea made visible.

**04 · Rotate into the 4th dimension** — three sliders that mix `w` with `x`, `y` and `z`.
No rigid 3D object can perform these rotations; that is exactly what makes them proof that
you are looking at four dimensions. *4D eye distance* controls how strongly the `w` axis
becomes perspective (small value = dramatic, large value = nearly flat).

Drag the canvas to orbit, scroll to zoom. The axes are colour-coded: **x** red, **y** green,
**z** blue, **w** violet (the legend sits in the corner of the stage).

## The mathematics

A report from `npm run measure`:

```
  SPHERINDER  · 4D

  LENGTHS YOU GAVE, ONE PER DIMENSION
    length along X = Y = Z     2.00  diameter
    length along W             3.00  length along w

  DERIVED
    r = d / 2 = 1
    L (along w) = 3

  THE MATHEMATICS
    4-volume (hypervolume)     = 12.566 u⁴
      (4/3)π r³ L                (4/3)π × 1³ × 3
    boundary 3-volume          = 46.077 u³
      4π r² L + (8/3)π r³        4π × 1² × 3 + (8/3)π × 1³
    one slice (a ball)         = 4.189 u³
      (4/3)π r³                  (4/3)π × 1³
    3D shadow (drop w)         = 4.189 u³
      (4/3)π r³                  the whole object collapses onto one ball
```

Two things are worth noticing:

- **The boundary is not `surface × length`.** It is `(boundary of the slice) × length`,
  plus the two end caps. For the spherinder: `4πr²L` of side wall plus two balls of
  `(4/3)πr³` each — the 4D version of a capsule.
- **The 3D shadow has less volume than the object.** Dropping `w` collapses the whole
  stack onto a single ball. That is not a trick: the shadow of a solid is a solid of fewer
  dimensions.

| object | 4-volume | boundary 3-volume | slice at fixed `w` |
| ------ | -------- | ----------------- | ------------------ |
| spherinder | (4/3)πr³L | 4πr²L + (8/3)πr³ | sphere, (4/3)πr³ |
| cubinder | πr²hL | (2πrh + 2πr²)L + 2πr²h | cylinder, πr²h |
| tesseract | abcd | 2(abc + abd + acd + bcd) | cube, abc |

## "But which one is the 4D cylinder?"

Both, honestly. A 3D cylinder is `disk × segment`. There are two natural ways to raise
that to four dimensions:

- **spherinder** = `ball × segment`. Take the circle→cylinder move and replace the 2D
  slice with a 3D sphere. Every 3D cross-section is a sphere. Its boundary is a sphere
  swept through `w` — the 4D analogue of a capsule.
- **cubinder** = `cylinder × segment`. Literally stack cylinders. Every cross-section is a
  cylinder. This is the version that matches "stack 3D objects" most literally.

The app shows both so you can compare them. If you want the one that extends the
"circle → cylinder" story, it is the spherinder.

## How a 4D picture is made

1. **Rotate in four dimensions.** A rotation in 4D happens in a *plane*, not around an
   axis. There are six: `xy`, `xz`, `yz` (ordinary 3D rotations) plus `xw`, `yw`, `zw` —
   the three that only exist in 4D. Each is a matrix that mixes two coordinates.
2. **Project 4D → 3D.** The fourth axis becomes perspective, exactly the way a 3D object
   casts a 2D shadow:

   ```
   scale = D / (D − w)        D = how far the 4D eye is
   ```

   Slices at large `w` are drawn larger (nearer the eye) and pink; slices at small `w` are
   smaller and blue. One axis is folded into size and colour instead of position.
3. **Draw it with a normal 3D camera** — so you can orbit and zoom a shadow that already
   lost one dimension.

Every vertex in the scene carries a real `(x, y, z, w)`. Nothing is faked: the objects are
generated in 4D, rotated in 4D, and only the last step is the projection.

## Files

```
index.html            the page shell
src/main.js           boot
src/measures.js       the mathematics — shapes, formulas, the reporting model
src/math4d.js         4D rotations and the 4D → 3D perspective projection
src/geometry.js       every object as a stack of 3D pages written in 4D
src/viewer.js         three.js scene, materials, bloom, the frame loop
src/viewer2d.js       the same scene on a 2D canvas, for machines without WebGL2
src/ui.js             the control panel and the measurement readout
src/style.css         the styling
scripts/build-standalone.mjs   makes the single-file version
cli/measure.js        the terminal version that asks you for the lengths
test/measures.test.js formulas, geometry sanity, projection invariants
```

`measures.js` has no dependencies and is shared by the browser UI, the CLI and the tests,
so the numbers you read on screen are the same numbers the terminal prints.

## Deploying

`npm run build` writes a fully static site to `dist/` with relative asset paths, so it
works from any subfolder. `.github/workflows/deploy.yml` builds, tests and publishes to
GitHub Pages on every push to `main` (enable **Settings → Pages → Source: GitHub Actions**
once).

## A note on honesty

The picture is a *projection*, not the object. A shadow of a sphere is a disk, and nobody
confuses the two — the same holds here, one dimension up. The four-dimensional solid is
the thing the formulas describe; what you see is its 3D shadow, plus a colour code that
stands in for the axis that had to be thrown away.
