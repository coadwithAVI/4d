import test from 'node:test';
import assert from 'node:assert/strict';

import { computeReport, dimsOf, defaults, SHAPES, SHAPE_ORDER, PI } from '../src/measures.js';
import { buildModel } from '../src/geometry.js';
import { makeProjector, makeRotator } from '../src/math4d.js';

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

test('dims: diameter halves into a radius', () => {
  assert.deepEqual(dimsOf('circle', { d: 2 }), { r: 1, d: 2 });
  const cyl = dimsOf('cylinder', { d: 2, z: 5 });
  close(cyl.r, 1);
  close(cyl.h, 5);
});

test('every shape has sane defaults and a report', () => {
  for (const id of SHAPE_ORDER) {
    const shape = SHAPES[id];
    const p = defaults(shape);
    for (const q of shape.params) {
      assert.ok(p[q.key] >= q.min && p[q.key] <= q.max, `${id}.${q.key} default out of range`);
    }
    const report = computeReport(id, p, shape.sliceDefault);
    assert.equal(report.shape.id, id);
    assert.ok(report.rows.length >= 3);
    for (const row of report.rows) {
      assert.ok(Number.isFinite(row.value) || row.value === 0, `${id}: ${row.label} not finite`);
      assert.ok(row.formula.length > 0);
    }
    assert.ok(report.stack.note.length > 0);
  }
});

test('circle: area and circumference', () => {
  const { rows } = computeReport('circle', { d: 2 });
  const area = rows.find((r) => r.label === 'area');
  const perimeter = rows.find((r) => r.label === 'boundary length');
  close(area.value, PI);
  close(perimeter.value, 2 * PI);
});

test('cylinder: volume pi r^2 h and surface 2 pi r (r + h)', () => {
  const { rows } = computeReport('cylinder', { d: 2, z: 3 });
  close(rows.find((r) => r.label === 'volume').value, PI * 3);
  close(rows.find((r) => r.label === 'surface area').value, 2 * PI * 4);
});

test('spherinder: hypervolume and boundary', () => {
  const { rows } = computeReport('spherinder', { d: 2, w: 3 });
  const r = 1;
  close(rows.find((r2) => r2.label === '4-volume (hypervolume)').value, (4 / 3) * PI * r ** 3 * 3);
  close(
    rows.find((r2) => r2.label === 'boundary 3-volume').value,
    4 * PI * r * r * 3 + (8 / 3) * PI * r ** 3,
  );
});

test('cubinder: boundary is side surface * L + two caps', () => {
  const { rows } = computeReport('cubinder', { d: 2, z: 4, w: 5 });
  const r = 1;
  const expected = (2 * PI * r * 4 + 2 * PI * r * r) * 5 + 2 * PI * r * r * 4;
  close(rows.find((r) => r.label === 'boundary 3-volume').value, expected);
});

test('tesseract: 4-volume abc d and 8 cells', () => {
  const { rows } = computeReport('tesseract', { x: 2, y: 3, z: 4, w: 5 });
  close(rows.find((r) => r.label === '4-volume').value, 120);
  close(rows.find((r) => r.label === 'boundary 3-volume').value, 2 * (24 + 30 + 40 + 60));
  close(rows.find((r) => r.label === 'total edge length').value, 8 * 14);
});

test('geometry: one page per slice, finite 4D coordinates, valid indices', () => {
  for (const id of SHAPE_ORDER) {
    const p = defaults(SHAPES[id]);
    const slices = 6;
    const model = buildModel(id, p, slices);
    const expected = id === 'circle' ? 1 : slices;
    assert.equal(model.pages.length, expected, `${id} page count`);
    assert.ok(model.extent > 0);

    for (const page of model.pages) {
      assert.ok(Number.isFinite(page.t));
      for (const m of page.meshes) {
        assert.equal(m.positions.length % 4, 0, `${id} positions not 4D`);
        const count = m.positions.length / 4;
        for (const value of m.positions) assert.ok(Number.isFinite(value), `${id} non-finite vertex`);
        assert.ok(m.indices.length > 0);
        for (const index of m.indices) assert.ok(index < count, `${id} index out of range`);
        for (let i = 3; i < m.positions.length; i += 4) {
          assert.ok(Math.abs(m.positions[i]) <= 4.0001, `${id} w out of range`);
        }
      }
      for (const l of page.lines) {
        assert.equal(l.positions.length % 8, 0, `${id} line segments must come in pairs`);
        for (const value of l.positions) assert.ok(Number.isFinite(value));
      }
    }
  }
});

test('geometry: zero-length stacks stay finite', () => {
  for (const id of ['cylinder', 'spherinder', 'cubinder', 'tesseract']) {
    const p = defaults(SHAPES[id]);
    p.w = 0;
    p.z = 0;
    const model = buildModel(id, p, 4);
    for (const page of model.pages) {
      for (const m of page.meshes) {
        for (const value of m.positions) assert.ok(Number.isFinite(value));
      }
    }
  }
});

test('projection: plain 3D is untouched, w becomes perspective', () => {
  const project = makeProjector({}, 6);
  const dst = new Float32Array(6);
  project(new Float32Array([1, 2, 3, 0]), dst);
  close(dst[0], 1);
  close(dst[1], 2);
  close(dst[2], 3);

  // a point with w = 2 sits closer to the 4D eye: scale 6 / (6 - 2)
  project(new Float32Array([1, 0, 0, 2]), dst);
  close(dst[0], 1.5);
});

test('projection: rotating x into w moves a point off the x axis', () => {
  const project = makeProjector({ xw: PI / 2 }, 6);
  const dst = new Float32Array(3);
  project(new Float32Array([0, 0, 0, 1]), dst);
  close(dst[0], -1);
  close(dst[1], 0);
  close(dst[2], 0);

});

test('rotation preserves the 4D length of a point', () => {
  const rotate = makeRotator({ xw: 0.7, yw: -0.2, zw: 1.1, xy: 0.3, xz: -0.4, yz: 0.9 });
  const src = [0.3, -0.4, 0.5, 0.6];
  const out = rotate(src[0], src[1], src[2], src[3], [0, 0, 0, 0]);
  assert.ok(Math.abs(Math.hypot(...src) - Math.hypot(...out)) < 1e-9);
});

test('the 4D eye distance controls how strongly w bulges', () => {
  const near = makeProjector({}, 2);
  const far = makeProjector({}, 40);
  const a = new Float32Array(3);
  const b = new Float32Array(3);
  const point = new Float32Array([1, 0, 0, 0.5]);
  near(point, a);
  far(point, b);
  assert.ok(a[0] > b[0], 'a nearer eye should magnify the w slice more');
});
