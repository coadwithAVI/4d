/**
 * geometry.js — every object as a stack of 3D "pages" written in 4D.
 *
 * Each page is the same 3D object placed at a fixed position along one axis.
 * Because all vertices carry a w coordinate (0 for ordinary 3D objects), the
 * renderer can push the whole thing through one 4D -> 3D projection.
 *
 *   { pages: [ { t, meshes: [{positions, indices}], lines: [{positions}] } ], rails, extent }
 *
 * `t` runs from -1 to 1 across the stack and is used for the colour gradient.
 * Everything is a flat Float32Array of x, y, z, w quadruples.
 */

import { dimsOf, TAU } from './measures.js';

const mesh = (positions, indices) => ({ positions, indices });
const line = (positions) => ({ positions });

/* ------------------------------------------------------------------ */
/* primitives                                                          */
/* ------------------------------------------------------------------ */

/** A flat disk in the xy plane at height z, sitting at w. */
function disk(r, seg, z, w) {
  const positions = new Float32Array((seg + 2) * 4);
  positions[0] = 0;
  positions[1] = 0;
  positions[2] = z;
  positions[3] = w;

  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * TAU;
    const o = (i + 1) * 4;
    positions[o] = r * Math.cos(a);
    positions[o + 1] = r * Math.sin(a);
    positions[o + 2] = z;
    positions[o + 3] = w;
  }

  const indices = new Uint32Array(seg * 3);
  for (let i = 0; i < seg; i++) {
    indices[i * 3] = 0;
    indices[i * 3 + 1] = i + 1;
    indices[i * 3 + 2] = i + 2;
  }
  return mesh(positions, indices);
}

/** A sphere's surface, built around the z axis at w. */
function uvSphere(r, latN, lonN, w) {
  const rows = latN + 1;
  const cols = lonN + 1;
  const positions = new Float32Array(rows * cols * 4);
  let o = 0;

  for (let i = 0; i < rows; i++) {
    const phi = (i / latN) * Math.PI;
    const sp = Math.sin(phi);
    const cp = Math.cos(phi);
    for (let j = 0; j < cols; j++) {
      const th = (j / lonN) * TAU;
      positions[o++] = r * sp * Math.cos(th);
      positions[o++] = r * sp * Math.sin(th);
      positions[o++] = r * cp;
      positions[o++] = w;
    }
  }

  const indices = new Uint32Array(latN * lonN * 6);
  let k = 0;
  for (let i = 0; i < latN; i++) {
    for (let j = 0; j < lonN; j++) {
      const a = i * cols + j;
      const b = a + cols;
      indices[k++] = a;
      indices[k++] = b;
      indices[k++] = a + 1;
      indices[k++] = a + 1;
      indices[k++] = b;
      indices[k++] = b + 1;
    }
  }
  return mesh(positions, indices);
}

/** A cylinder shell (side wall, optionally with its two caps) at w. */
function cylinderSheet(r, h, seg, w, withCaps = true) {
  const cols = seg + 1;
  const positions = new Float32Array((cols * 2 + 2) * 4);
  let o = 0;
  for (let ring = 0; ring < 2; ring++) {
    const z = ring === 0 ? -h / 2 : h / 2;
    for (let i = 0; i < cols; i++) {
      const a = (i / seg) * TAU;
      positions[o++] = r * Math.cos(a);
      positions[o++] = r * Math.sin(a);
      positions[o++] = z;
      positions[o++] = w;
    }
  }
  positions[o++] = 0;
  positions[o++] = 0;
  positions[o++] = -h / 2;
  positions[o++] = w;
  positions[o++] = 0;
  positions[o++] = 0;
  positions[o++] = h / 2;
  positions[o++] = w;

  const c0 = cols * 2;
  const c1 = c0 + 1;
  const indices = new Uint32Array(seg * (withCaps ? 12 : 6));
  let k = 0;
  for (let i = 0; i < seg; i++) {
    const a = i;
    const b = i + cols;
    indices[k++] = a;
    indices[k++] = a + 1;
    indices[k++] = b;
    indices[k++] = a + 1;
    indices[k++] = b + 1;
    indices[k++] = b;
  }
  if (withCaps) {
    for (let i = 0; i < seg; i++) {
      indices[k++] = c0;
      indices[k++] = i + 1;
      indices[k++] = i;
      indices[k++] = c1;
      indices[k++] = i + cols;
      indices[k++] = i + cols + 1;
    }
  }
  return mesh(positions, indices);
}

const BOX_CORNERS = (sx, sy, sz) => {
  const hx = sx / 2, hy = sy / 2, hz = sz / 2;
  return [
    [-hx, -hy, -hz], [hx, -hy, -hz], [hx, hy, -hz], [-hx, hy, -hz],
    [-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz],
  ];
};

const BOX_EDGES = [
  [0, 1], [1, 2], [2, 3], [3, 0],
  [4, 5], [5, 6], [6, 7], [7, 4],
  [0, 4], [1, 5], [2, 6], [3, 7],
];

const BOX_QUADS = [
  [0, 1, 2, 3], [4, 5, 6, 7],
  [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7],
];

function boxFaces(sx, sy, sz, w) {
  const c = BOX_CORNERS(sx, sy, sz);
  const positions = new Float32Array(8 * 4);
  c.forEach((p, i) => {
    positions[i * 4] = p[0];
    positions[i * 4 + 1] = p[1];
    positions[i * 4 + 2] = p[2];
    positions[i * 4 + 3] = w;
  });
  const indices = new Uint32Array(BOX_QUADS.length * 6);
  let k = 0;
  for (const [a, b, cc, d] of BOX_QUADS) {
    indices[k++] = a; indices[k++] = b; indices[k++] = cc;
    indices[k++] = a; indices[k++] = cc; indices[k++] = d;
  }
  return mesh(positions, indices);
}

/* ------------------------------------------------------------------ */
/* wireframe helpers                                                   */
/* ------------------------------------------------------------------ */

/** Close an array of 3D points into a ring of line segments at height z, w. */
function ring(r, z, w, seg) {
  const positions = new Float32Array(seg * 8);
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * TAU;
    const a1 = ((i + 1) / seg) * TAU;
    const o = i * 8;
    positions[o] = r * Math.cos(a0);
    positions[o + 1] = r * Math.sin(a0);
    positions[o + 2] = z;
    positions[o + 3] = w;
    positions[o + 4] = r * Math.cos(a1);
    positions[o + 5] = r * Math.sin(a1);
    positions[o + 6] = z;
    positions[o + 7] = w;
  }
  return line(positions);
}

/** A great circle of a sphere: 'xy' or 'xz'. */
function greatCircle(r, plane, w, seg) {
  const positions = new Float32Array(seg * 8);
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * TAU;
    const a1 = ((i + 1) / seg) * TAU;
    const p0 = plane === 'xy'
      ? [r * Math.cos(a0), r * Math.sin(a0), 0]
      : [r * Math.cos(a0), 0, r * Math.sin(a0)];
    const p1 = plane === 'xy'
      ? [r * Math.cos(a1), r * Math.sin(a1), 0]
      : [r * Math.cos(a1), 0, r * Math.sin(a1)];
    const o = i * 8;
    positions[o] = p0[0]; positions[o + 1] = p0[1]; positions[o + 2] = p0[2]; positions[o + 3] = w;
    positions[o + 4] = p1[0]; positions[o + 5] = p1[1]; positions[o + 6] = p1[2]; positions[o + 7] = w;
  }
  return line(positions);
}

/** Build line segments from pairs of 4D points: [[a, b], [a, b], ...]. */
function segs(pairs) {
  const positions = new Float32Array(pairs.length * 8);
  let o = 0;
  for (const [a, b] of pairs) {
    positions[o++] = a[0]; positions[o++] = a[1]; positions[o++] = a[2]; positions[o++] = a[3];
    positions[o++] = b[0]; positions[o++] = b[1]; positions[o++] = b[2]; positions[o++] = b[3];
  }
  return line(positions);
}

/** The rails: the same boundary point repeated along the stacking axis. */
function railsBetween(points, axis, from, to) {
  const pairs = points.map((p) => {
    const a = [p[0], p[1], p[2], 0];
    const b = [p[0], p[1], p[2], 0];
    a[axis] = from;
    b[axis] = to;
    return [a, b];
  });
  return segs(pairs);
}

/* ------------------------------------------------------------------ */
/* the models                                                          */
/* ------------------------------------------------------------------ */

export function buildModel(id, p, slices = 12) {
  const g = dimsOf(id, p);
  const n = Math.max(2, Math.round(slices) || 2);
  const pages = [];
  const rails = [];
  let extent = 1;
  const seg = 128;

  if (id === 'circle') {
    pages.push({ t: 0, cap: true, meshes: [disk(g.r, seg, 0, 0)], lines: [ring(g.r, 0, 0, seg)] });
    extent = g.r;
  }

  if (id === 'cylinder') {
    for (let i = 0; i < n; i++) {
      const u = n === 1 ? 0.5 : i / (n - 1);
      const z = -g.h / 2 + g.h * u;
      pages.push({
        t: u * 2 - 1,
        cap: i === 0 || i === n - 1,
        meshes: [disk(g.r, seg, z, 0)],
        lines: [ring(g.r, z, 0, seg)],
      });
    }
    const rim = [];
    const railCount = 16;
    for (let i = 0; i < railCount; i++) {
      const a = (i / railCount) * TAU;
      rim.push([g.r * Math.cos(a), g.r * Math.sin(a), 0]);
    }
    rails.push(railsBetween(rim, 2, -g.h / 2, g.h / 2));
    extent = Math.max(g.r, g.h / 2);
  }

  if (id === 'spherinder') {
    const L = g.L;
    for (let i = 0; i < n; i++) {
      const u = n === 1 ? 0.5 : i / (n - 1);
      const w = -L / 2 + L * u;
      const cap = i === 0 || i === n - 1;
      pages.push({
        t: u * 2 - 1,
        cap,
        meshes: [uvSphere(g.r, 20, 36, w)],
        lines: cap
          ? [greatCircle(g.r, 'xy', w, 96), greatCircle(g.r, 'xz', w, 96)]
          : [greatCircle(g.r, 'xy', w, 96)],
      });
    }
    // a sphere's surface is smooth: there are no edges to sweep, so no rails.
    extent = Math.max(g.r, L / 2);
  }

  if (id === 'cubinder') {
    const L = g.L;
    for (let i = 0; i < n; i++) {
      const u = n === 1 ? 0.5 : i / (n - 1);
      const w = -L / 2 + L * u;
      const cap = i === 0 || i === n - 1;
      pages.push({
        t: u * 2 - 1,
        cap,
        meshes: [cylinderSheet(g.r, g.h, 64, w, cap)],
        lines: cap
          ? [ring(g.r, -g.h / 2, w, 96), ring(g.r, g.h / 2, w, 96)]
          : [ring(g.r, g.h / 2, w, 96)],
      });
    }
    const rim = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      rim.push([g.r * Math.cos(a), g.r * Math.sin(a), -g.h / 2]);
      rim.push([g.r * Math.cos(a), g.r * Math.sin(a), g.h / 2]);
    }
    rails.push(railsBetween(rim, 3, -L / 2, L / 2));
    extent = Math.max(g.r, g.h / 2, L / 2);
  }

  if (id === 'tesseract') {
    const { sx, sy, sz, sw } = g;
    const corners = BOX_CORNERS(sx, sy, sz);
    for (let i = 0; i < n; i++) {
      const u = n === 1 ? 0.5 : i / (n - 1);
      const w = -sw / 2 + sw * u;
      const edges = BOX_EDGES.map(([a, b]) => [
        [corners[a][0], corners[a][1], corners[a][2], w],
        [corners[b][0], corners[b][1], corners[b][2], w],
      ]);
      pages.push({
        t: u * 2 - 1,
        cap: i === 0 || i === n - 1,
        meshes: [boxFaces(sx, sy, sz, w)],
        lines: [segs(edges)],
      });
    }
    rails.push(railsBetween(corners, 3, -sw / 2, sw / 2));
    extent = Math.max(sx, sy, sz, sw) / 2;
  }

  // "plates" are flat and rarely overlap; "shells" are closed surfaces that a
  // single ray crosses twice per page, so they need a lower opacity each.
  const density = id === 'circle' || id === 'cylinder' ? 'plates' : 'shells';

  return { pages, rails, extent: Math.max(extent, 0.15), density };
}
