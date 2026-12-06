/**
 * measures.js — the mathematics of "stacking a dimension".
 *
 * Everything here is pure and dependency free so that the browser UI, the
 * terminal tool and the tests can all share one source of truth.
 *
 * The idea
 * --------
 * Every object on this page is built the same way: take an (n-1)-dimensional
 * object, and stamp it once for every real number between 0 and L along one new
 * axis. That is a sweep. An n-dimensional sweep obeys one law:
 *
 *     V_n(S x [0, L]) = V_{n-1}(S) * L
 *
 *   circle   x [0, h]  -> cylinder      (area    pi r^2      * h)
 *   ball     x [0, L]  -> spherinder    (volume  4/3 pi r^3  * L)
 *   cylinder x [0, L]  -> cubinder      (volume  pi r^2 h     * L)
 *   cube     x [0, L]  -> tesseract     (volume  a b c        * L)
 *
 * and its boundary is  (boundary of S) x [0, L]  plus the two copies of S at
 * the ends.
 */

export const PI = Math.PI;
export const TAU = PI * 2;

/* ------------------------------------------------------------------ */
/* formatting                                                          */
/* ------------------------------------------------------------------ */

/** Compact number for substitution strings: 0.800 -> "0.8", 2.000 -> "2". */
export function num(v, digits = 3) {
  if (!Number.isFinite(v)) return '∞';
  const s = v.toFixed(digits);
  return s.includes('.') ? s.replace(/\.?0+$/, '') : s;
}

/** Display number for a measured value. */
export function display(v, digits = 3) {
  if (!Number.isFinite(v)) return '∞';
  if (v === 0) return '0';
  if (Math.abs(v) >= 1e6 || Math.abs(v) < 1e-3) return v.toExponential(2);
  if (Number.isInteger(v)) return String(v);
  return v.toFixed(digits);
}

const row = (label, formula, sub, value, unit) => ({ label, formula, sub, value, unit });

/* ------------------------------------------------------------------ */
/* the objects                                                         */
/* ------------------------------------------------------------------ */

/**
 * A shape definition.
 *
 *   params  what the program asks you for: one length per dimension it uses
 *   rows    the mathematical result: label / formula / substitution / value
 *   notes   prose explaining what just happened
 */
export const SHAPES = {
  circle: {
    id: 'circle',
    name: 'Circle',
    dim: 2,
    sliceDefault: 2,
    sliceMax: 4,
    blurb: 'A filled circle. It has length in x and y only — its length along z is zero.',
    params: [
      {
        key: 'd',
        axis: 'X = Y',
        label: 'width',
        hint: 'diameter of the disk',
        min: 0.2,
        max: 4,
        step: 0.05,
        value: 1.6,
      },
    ],
    rows: ({ r }) => [
      row('area', 'π r²', `π × ${num(r)}²`, PI * r * r, 'u²'),
      row('boundary length', '2π r', `2π × ${num(r)}`, TAU * r, 'u'),
      row('length along z', '0', 'flat: nothing has been stacked yet', 0, 'u'),
    ],
    notes: ({ r }) => [
      {
        title: 'This is the thing you stack',
        body: `A disk of radius ${num(r)} swept along z — once for every number between 0 and h — fills a cylinder. Nothing is added but a new direction to stand the copies in.`,
      },
    ],
    stack: () => ({
      enabled: false,
      note: 'A circle has no thickness yet. Switch to the cylinder to watch circles stack into it.',
    }),
  },

  cylinder: {
    id: 'cylinder',
    name: 'Cylinder',
    dim: 3,
    sliceDefault: 18,
    sliceMax: 40,
    blurb: 'Infinitely many circles, stamped along z. The first object that needs a stack.',
    params: [
      {
        key: 'd',
        axis: 'X = Y',
        label: 'width',
        hint: 'width of each circle',
        min: 0.2,
        max: 4,
        step: 0.05,
        value: 1.6,
      },
      {
        key: 'z',
        axis: 'Z',
        label: 'height',
        hint: 'distance the circles are stacked',
        min: 0,
        max: 4,
        step: 0.05,
        value: 2,
      },
    ],
    rows: ({ r, h }) => [
      row('volume', 'π r² h', `π × ${num(r)}² × ${num(h)}`, PI * r * r * h, 'u³'),
      row(
        'surface area',
        '2π r (r + h)',
        `2π × ${num(r)} × (${num(r)} + ${num(h)})`,
        TAU * r * (r + h),
        'u²',
      ),
      row('one slice (a disk)', 'π r²', `π × ${num(r)}²`, PI * r * r, 'u²'),
      row('circumference of a slice', '2π r', `2π × ${num(r)}`, TAU * r, 'u'),
    ],
    notes: ({ r, h }) => [
      {
        title: 'What the stack buys you',
        body: `Every one of the circles has area π r² = ${display(PI * r * r)}. Stack h of them and the areas add up to π r² h — the volume. That is the whole law: V = V(slice) × length of the stack.`,
      },
      {
        title: 'The move you repeat one dimension up',
        body: `Stack this exact cylinder along a fourth axis w by length L and you get a 4D solid with hypervolume π r² h L. The maths does not change. Only the picture does.`,
      },
    ],
    stack: (g, n) => ({
      enabled: true,
      note: `${n} circles of radius ${num(g.r)} along z. Infinitely many of them is the solid cylinder.`,
    }),
  },

  spherinder: {
    id: 'spherinder',
    name: 'Spherinder',
    dim: 4,
    sliceDefault: 9,
    sliceMax: 32,
    blurb: 'A ball of radius r, stamped along the fourth axis w. The 4D cousin of the cylinder.',
    params: [
      {
        key: 'd',
        axis: 'X = Y = Z',
        label: 'diameter',
        hint: 'width of each sphere',
        min: 0.3,
        max: 3,
        step: 0.05,
        value: 1.4,
      },
      {
        key: 'w',
        axis: 'W',
        label: 'length along w',
        hint: 'how far they are stacked into w',
        min: 0,
        max: 4,
        step: 0.05,
        value: 1.6,
      },
    ],
    rows: ({ r, L }) => [
      row(
        '4-volume (hypervolume)',
        '(4/3)π r³ L',
        `(4/3)π × ${num(r)}³ × ${num(L)}`,
        (4 / 3) * PI * r ** 3 * L,
        'u⁴',
      ),
      row(
        'boundary 3-volume',
        '4π r² L + (8/3)π r³',
        `4π × ${num(r)}² × ${num(L)} + (8/3)π × ${num(r)}³`,
        4 * PI * r * r * L + (8 / 3) * PI * r ** 3,
        'u³',
      ),
      row(
        'one slice (a ball)',
        '(4/3)π r³',
        `(4/3)π × ${num(r)}³`,
        (4 / 3) * PI * r ** 3,
        'u³',
      ),
      row(
        '3D shadow (drop w)',
        '(4/3)π r³',
        'the whole object collapses onto one ball',
        (4 / 3) * PI * r ** 3,
        'u³',
      ),
    ],
    notes: ({ r, L }) => [
      {
        title: 'Why it is the 4D cylinder',
        body: `A cylinder is a disk × a segment. Replace the disk with the 3D ball and you get the spherinder: ball × segment. Every cross-section at a fixed w is a solid sphere of radius ${num(r)}, and there are ${num(L)} units of w to stack them through.`,
      },
      {
        title: 'What you are actually seeing',
        body: 'The canvas can only hold three axes, so the fourth is turned into perspective: slices at larger w are drawn larger and pinker, slices at smaller w are smaller and bluer. When you drag a "rotate in w" slider, the stack shears sideways — motion that no rigid 3D object can make.',
      },
      {
        title: 'Boundary, checked',
        body: `The side wall is the sphere's surface swept along w: 4π r² L = ${display(4 * PI * r * r * L)}. Add the two spherical caps, one at each end of the stack: 2 × (4/3)π r³. Total ${display(4 * PI * r * r * L + (8 / 3) * PI * r ** 3)} cubic units of 3D boundary.`,
      },
    ],
    stack: (g, n) => ({
      enabled: true,
      note: `${n} spheres of radius ${num(g.r)} along w — each one a true 3D cross-section.`,
    }),
  },

  cubinder: {
    id: 'cubinder',
    name: 'Cubinder',
    dim: 4,
    sliceDefault: 8,
    sliceMax: 24,
    blurb: 'A whole cylinder, stamped along w. This is literally "stack 3D cylinders".',
    params: [
      {
        key: 'd',
        axis: 'X = Y',
        label: 'diameter',
        hint: 'width of each cylinder',
        min: 0.3,
        max: 3,
        step: 0.05,
        value: 1.4,
      },
      {
        key: 'z',
        axis: 'Z',
        label: 'height',
        hint: 'height of each cylinder',
        min: 0.2,
        max: 3,
        step: 0.05,
        value: 1.2,
      },
      {
        key: 'w',
        axis: 'W',
        label: 'length along w',
        hint: 'how far they are stacked into w',
        min: 0,
        max: 4,
        step: 0.05,
        value: 1.6,
      },
    ],
    rows: ({ r, h, L }) => [
      row('4-volume (hypervolume)', 'π r² h L', `π × ${num(r)}² × ${num(h)} × ${num(L)}`, PI * r * r * h * L, 'u⁴'),
      row(
        'boundary 3-volume',
        '(2π r h + 2π r²) L + 2π r² h',
        `(2π × ${num(r)} × ${num(h)} + 2π × ${num(r)}²) × ${num(L)} + 2π × ${num(r)}² × ${num(h)}`,
        (TAU * r * h + TAU * r * r) * L + TAU * r * r * h,
        'u³',
      ),
      row('one slice (a cylinder)', 'π r² h', `π × ${num(r)}² × ${num(h)}`, PI * r * r * h, 'u³'),
      row('3D shadow (drop w)', 'π r² h', 'the whole object collapses onto one cylinder', PI * r * r * h, 'u³'),
    ],
    notes: ({ r, h, L }) => [
      {
        title: 'The literal stacking',
        body: `Each slice is a full cylinder, radius ${num(r)} and height ${num(h)}. Stack them along w through a length of ${num(L)} and you have swept a 3D solid through the 4th dimension.`,
      },
      {
        title: 'Two flavours of 4D cylinder',
        body: 'The cubinder comes from stacking cylinders (circle × segment × segment). The spherinder comes from stacking balls (ball × segment). Both are honest 4D cylinders — they just start from a different 3D slice.',
      },
    ],
    stack: (g, n) => ({
      enabled: true,
      note: `${n} cylinders along w. A 3D object repeated through the 4th axis.`,
    }),
  },

  tesseract: {
    id: 'tesseract',
    name: 'Tesseract',
    dim: 4,
    sliceDefault: 8,
    sliceMax: 22,
    blurb: 'A cube stamped along w. The 4D version of the box, to check the maths against something familiar.',
    params: [
      { key: 'x', axis: 'X', label: 'side', hint: '', min: 0.3, max: 3, step: 0.05, value: 1.3 },
      { key: 'y', axis: 'Y', label: 'side', hint: '', min: 0.3, max: 3, step: 0.05, value: 1.3 },
      { key: 'z', axis: 'Z', label: 'side', hint: '', min: 0.3, max: 3, step: 0.05, value: 1.3 },
      { key: 'w', axis: 'W', label: 'side', hint: '', min: 0, max: 3, step: 0.05, value: 1.3 },
    ],
    rows: ({ sx, sy, sz, sw }) => [
      row('4-volume', 'a b c d', `${num(sx)} × ${num(sy)} × ${num(sz)} × ${num(sw)}`, sx * sy * sz * sw, 'u⁴'),
      row(
        'boundary 3-volume',
        '2(abc + abd + acd + bcd)',
        `2 × (${num(sx * sy * sz)} + ${num(sx * sy * sw)} + ${num(sx * sz * sw)} + ${num(sy * sz * sw)})`,
        2 * (sx * sy * sz + sx * sy * sw + sx * sz * sw + sy * sz * sw),
        'u³',
      ),
      row('3D shadow (drop w)', 'a b c', `${num(sx)} × ${num(sy)} × ${num(sz)}`, sx * sy * sz, 'u³'),
      row('total edge length', '8(a + b + c + d)', `8 × (${num(sx)} + ${num(sy)} + ${num(sz)} + ${num(sw)})`, 8 * (sx + sy + sz + sw), 'u'),
      row('cells', '8 cubes', 'six swept faces + one cube at each end', 8, 'cubes'),
    ],
    notes: ({ sx, sy, sz, sw }) => [
      {
        title: 'The familiar check',
        body: 'A cube is six square faces swept along a third axis. A tesseract is eight cubes swept along a fourth. The count that grows is always 2 + (number of cells): 2 + 6 for the cube, 2 + 6 for the tesseract.',
      },
    ],
    stack: (g, n) => ({
      enabled: true,
      note: `${n} cubes along w. Set w = 0 and the stack collapses into one cube.`,
    }),
  },
};

export const SHAPE_ORDER = ['circle', 'cylinder', 'spherinder', 'cubinder', 'tesseract'];

/* ------------------------------------------------------------------ */
/* geometry parameters                                                 */
/* ------------------------------------------------------------------ */

/** Turn the raw lengths the user typed into the geometric quantities. */
export function dimsOf(id, p = {}) {
  const d = Number(p.d) || 0;
  const r = d / 2;
  switch (id) {
    case 'circle':
      return { r, d };
    case 'cylinder':
      return { r, d, h: Number(p.z) || 0 };
    case 'spherinder':
      return { r, d, L: Number(p.w) || 0 };
    case 'cubinder':
      return { r, d, h: Number(p.z) || 0, L: Number(p.w) || 0 };
    case 'tesseract':
      return {
        sx: Number(p.x) || 0,
        sy: Number(p.y) || 0,
        sz: Number(p.z) || 0,
        sw: Number(p.w) || 0,
      };
    default:
      throw new Error(`unknown shape: ${id}`);
  }
}

export function defaults(shapeOrId) {
  const shape = typeof shapeOrId === 'string' ? SHAPES[shapeOrId] : shapeOrId;
  return Object.fromEntries(shape.params.map((q) => [q.key, q.value]));
}

/** Everything the UI and the CLI need, in one object. */
export function computeReport(id, params = {}, slices = 12) {
  const shape = SHAPES[id];
  if (!shape) throw new Error(`unknown shape: ${id}`);
  const p = { ...defaults(shape), ...params };
  const g = dimsOf(id, p);
  return {
    shape,
    params: p,
    g,
    rows: shape.rows(g, p),
    notes: shape.notes(g, p),
    stack: shape.stack(g, Math.max(2, Math.round(slices))),
    slices: Math.max(2, Math.round(slices)),
  };
}

/** The derived quantities worth showing above the table. */
export function derivedChips(id, g) {
  switch (id) {
    case 'circle':
      return [`r = d / 2 = ${num(g.r)}`];
    case 'cylinder':
      return [`r = d / 2 = ${num(g.r)}`, `h = ${num(g.h)}`];
    case 'spherinder':
      return [`r = d / 2 = ${num(g.r)}`, `L (along w) = ${num(g.L)}`];
    case 'cubinder':
      return [`r = d / 2 = ${num(g.r)}`, `h = ${num(g.h)}`, `L (along w) = ${num(g.L)}`];
    case 'tesseract':
      return [`a, b, c = ${num(g.sx)}, ${num(g.sy)}, ${num(g.sz)}`, `d (along w) = ${num(g.sw)}`];
    default:
      return [];
  }
}
