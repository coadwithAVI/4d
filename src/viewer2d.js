/**
 * viewer2d.js — the same four-dimensional scene, drawn with a plain 2D canvas.
 *
 * three.js needs a WebGL2 context, and some machines (older Intel GPUs, browsers
 * with hardware acceleration switched off) refuse to hand one over. Rather than
 * showing a dead grey panel, we fall back to this: identical geometry, identical
 * 4D rotation and projection, painted as translucent silhouettes with additive
 * compositing. Slower and without bloom, but the mathematics is exactly the same.
 *
 * It implements the same small interface as View4D, so ui.js cannot tell them apart.
 */

import { makeProjector, DEG } from './math4d.js';

const FOV = 38;
const TAN_HALF = Math.tan((FOV * Math.PI) / 360);
const BG = '#05060c';

const AXES = [
  { name: 'x', dir: [1, 0, 0, 0], rgb: [255, 100, 130] },
  { name: 'y', dir: [0, 1, 0, 0], rgb: [99, 245, 165] },
  { name: 'z', dir: [0, 0, 1, 0], rgb: [94, 169, 255] },
  { name: 'w', dir: [0, 0, 0, 1], rgb: [192, 132, 252] },
];

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/* HSL (three's setHSL colour space) -> 0..255 rgb */
function hsl2rgb(h, s, l) {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hp = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let rgb;
  if (hp < 1) rgb = [c, x, 0];
  else if (hp < 2) rgb = [x, c, 0];
  else if (hp < 3) rgb = [0, c, x];
  else if (hp < 4) rgb = [0, x, c];
  else if (hp < 5) rgb = [x, 0, c];
  else rgb = [c, 0, x];
  const m = l - c / 2;
  return rgb.map((v) => Math.round(clamp((v + m) * 255, 0, 255)));
}

const stackRgb = (t) => hsl2rgb(196 + ((t + 1) / 2) * 128, 0.86, 0.62);
const edgeRgb = (t) => hsl2rgb(196 + ((t + 1) / 2) * 128, 0.78, 0.84);
const rgba = (rgb, a) => `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${a.toFixed(3)})`;

export class CanvasViewer {
  constructor(canvas) {
    this.canvas = canvas;
    this.mode = 'canvas';
    this.ctx = canvas.getContext('2d', { alpha: false });
    if (!this.ctx) throw new Error('2D canvas is not available either');

    this.angles = { xw: 0, yw: 0, zw: 0 };
    this.eye = 2.6;
    this.reveal = 1;
    this.playing = false;
    this.spin = false;
    this.duration = 1.6;
    this.onChange = null;
    this.dirty = true;

    // orbit camera, z is up
    this.yaw = -0.96;
    this.pitch = 0.57;
    this.distance = 6;
    this.axisLen = 1.2;
    this.modelRadius = 1;

    this.pages = [];
    this.rails = [];
    this.axisItems = [];
    this.lastTime = performance.now();
    this.clock = 0;

    this.dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    this.bindPointer();
    this.resize();

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(canvas.parentElement || canvas);
    } else {
      window.addEventListener('resize', () => this.resize());
    }

    this.tick = this.tick.bind(this);
    requestAnimationFrame(this.tick);
  }

  /* ---------------------------------------------------------------- */
  /* interaction                                                       */
  /* ---------------------------------------------------------------- */

  bindPointer() {
    const canvas = this.canvas;
    let dragging = false;
    let lastX = 0;
    let lastY = 0;

    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', (e) => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      canvas.setPointerCapture?.(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      this.yaw -= dx * 0.008;
      this.pitch = clamp(this.pitch + dy * 0.008, -1.45, 1.45);
      this.dirty = true;
    });
    const stop = (e) => {
      dragging = false;
      canvas.releasePointerCapture?.(e.pointerId);
    };
    canvas.addEventListener('pointerup', stop);
    canvas.addEventListener('pointercancel', stop);
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.distance = clamp(this.distance * Math.exp(e.deltaY * 0.0012), 1.2, 60);
        this.dirty = true;
      },
      { passive: false },
    );
  }

  /* ---------------------------------------------------------------- */
  /* model                                                             */
  /* ---------------------------------------------------------------- */

  setModel(model) {
    const count = Math.max(1, model.pages.length);
    const shells = model.density === 'shells';
    const budget = shells ? 0.34 : 1.05;
    const base = Math.min(shells ? 0.3 : 0.5, Math.max(0.018, budget / count));

    this.pages = model.pages.map((page) => {
      const boost = shells ? (page.cap ? 1.7 : 0.85) : 1;
      return {
        t: page.t,
        cap: page.cap,
        visible: true,
        mul: 1,
        fill: stackRgb(page.t),
        edge: edgeRgb(page.t),
        alpha: Math.min(0.4, base * boost),
        lineAlpha: page.cap && shells ? 0.6 : 0.34,
        meshes: (page.meshes || []).map((m) => ({
          p4: m.positions,
          indices: m.indices,
          p3: new Float32Array((m.positions.length / 4) * 3),
          s2: new Float32Array((m.positions.length / 4) * 2),
          ok: new Uint8Array(m.positions.length / 4),
          areas: new Float32Array(m.indices.length / 3),
        })),
        lines: (page.lines || []).map((l) => ({
          p4: l.positions,
          p3: new Float32Array((l.positions.length / 4) * 3),
          s2: new Float32Array((l.positions.length / 4) * 2),
          ok: new Uint8Array(l.positions.length / 4),
        })),
      };
    });

    this.rails = (model.rails || []).map((r) => ({
      p4: r.positions,
      p3: new Float32Array((r.positions.length / 4) * 3),
      s2: new Float32Array((r.positions.length / 4) * 2),
      ok: new Uint8Array(r.positions.length / 4),
    }));

    this.axisLen = Math.max(1.1, model.extent * 1.5);
    this.axisItems = AXES.map((spec) => {
      const end = spec.dir.map((v) => v * this.axisLen);
      return {
        name: spec.name,
        rgb: spec.rgb,
        p4: new Float32Array([0, 0, 0, 0, ...end]),
        p3: new Float32Array(6),
        s2: new Float32Array(4),
        ok: new Uint8Array(2),
      };
    });

    this.projector = null;
    this.reveal = 1;
    this.playing = false;
    this.applyReveal();
    this.dirty = true;
  }

  /* ---------------------------------------------------------------- */
  /* state                                                             */
  /* ---------------------------------------------------------------- */

  setAngle(axis, degrees) {
    if (!(axis in this.angles)) return;
    this.angles[axis] = degrees * DEG;
    this.projector = null;
    this.dirty = true;
  }

  setEye(distance) {
    this.eye = Math.max(0.6, distance);
    this.projector = null;
    this.dirty = true;
  }

  setSpin(on) {
    this.spin = Boolean(on);
  }

  replayStack(duration = 1.6) {
    this.reveal = 0;
    this.duration = duration;
    this.playing = true;
    this.applyReveal();
    this.onChange?.();
    this.dirty = true;
  }

  setReveal(value) {
    this.reveal = clamp(value, 0, 1);
    this.playing = false;
    this.applyReveal();
    this.dirty = true;
  }

  applyReveal() {
    const total = this.pages.length;
    if (!total) return;
    const scaled = this.reveal * total;
    const full = Math.floor(scaled + 1e-6);
    const frac = clamp(scaled - full, 0, 1);
    this.pages.forEach((page, index) => {
      page.mul = index < full ? 1 : index === full ? frac : 0;
      page.visible = page.mul > 0.002;
    });
    this.railsVisible = this.reveal > 0.995;
  }

  resetView() {
    this.angles = { xw: 0, yw: 0, zw: 0 };
    this.yaw = -0.96;
    this.pitch = 0.57;
    this.projector = null;
    this.dirty = true;
    this.fit();
  }

  /* ---------------------------------------------------------------- */
  /* camera                                                            */
  /* ---------------------------------------------------------------- */

  camera() {
    const cp = Math.cos(this.pitch);
    const sp = Math.sin(this.pitch);
    const dir = [cp * Math.cos(this.yaw), cp * Math.sin(this.yaw), sp];
    const eye = dir.map((v) => v * this.distance);
    const f = dir.map((v) => -v);
    let r = [f[1] * 1 - f[2] * 0, f[2] * 0 - f[0] * 1, 0]; // cross(f, [0,0,1])
    const rl = Math.hypot(r[0], r[1]) || 1;
    r = [r[0] / rl, r[1] / rl, 0];
    const u = [
      r[1] * f[2] - r[2] * f[1],
      r[2] * f[0] - r[0] * f[2],
      r[0] * f[1] - r[1] * f[0],
    ];
    return { eye, f, r, u };
  }

  /** Project every vertex of a mesh/line into screen space. */
  place(item) {
    const cam = this.cam;
    const [ex, ey, ez] = cam.eye;
    const [fx, fy, fz] = cam.f;
    const [rx, ry, rz] = cam.r;
    const [ux, uy, uz] = cam.u;
    const w2 = this.cssW / 2;
    const h2 = this.cssH / 2;
    const tanX = TAN_HALF * (this.cssW / Math.max(1, this.cssH));

    const src = item.p3;
    const dst = item.s2;
    const ok = item.ok;

    for (let i = 0, j = 0, k = 0; i < src.length; i += 3, j += 2, k++) {
      const dx = src[i] - ex;
      const dy = src[i + 1] - ey;
      const dz = src[i + 2] - ez;
      const z = dx * fx + dy * fy + dz * fz;
      if (z <= 0.02) {
        ok[k] = 0;
        continue;
      }
      const sx = dx * rx + dy * ry + dz * rz;
      const sy = dx * ux + dy * uy + dz * uz;
      dst[j] = w2 + (sx / (z * tanX)) * w2;
      dst[j + 1] = h2 - (sy / (z * TAN_HALF)) * h2;
      ok[k] = 1;
    }
  }

  /** Push 4D -> 3D for everything that is on screen, then 3D -> screen. */
  project() {
    if (!this.projector) this.projector = makeProjector(this.angles, this.eye);
    this.cam = this.camera();
    const cx = this.cssW / 2;
    const cy = this.cssH / 2;
    let radius = 0;
    let screen = 0;

    for (const page of this.pages) {
      if (!page.visible) continue;
      for (const mesh of page.meshes) {
        this.projector(mesh.p4, mesh.p3);
        this.place(mesh);
        for (let i = 0, k = 0; i < mesh.p3.length; i += 3, k++) {
          const d = mesh.p3[i] ** 2 + mesh.p3[i + 1] ** 2 + mesh.p3[i + 2] ** 2;
          if (d > radius) radius = d;
        }
        for (let i = 0, k = 0; i < mesh.s2.length; i += 2, k++) {
          if (!mesh.ok[k]) continue;
          const d = Math.hypot(mesh.s2[i] - cx, mesh.s2[i + 1] - cy);
          if (d > screen) screen = d;
        }
      }
      for (const line of page.lines) {
        this.projector(line.p4, line.p3);
        this.place(line);
      }
    }
    for (const rail of this.rails) {
      this.projector(rail.p4, rail.p3);
      this.place(rail);
    }
    for (const axis of this.axisItems) {
      this.projector(axis.p4, axis.p3);
      this.place(axis);
    }
    this.modelRadius = Math.sqrt(radius) || 1;
    this.screenRadius = screen;
  }

  /* ---------------------------------------------------------------- */
  /* drawing                                                           */
  /* ---------------------------------------------------------------- */

  drawFill(mesh, color, alpha) {
    const { ctx } = this;
    const idx = mesh.indices;
    const s2 = mesh.s2;
    const ok = mesh.ok;
    const areas = mesh.areas;
    const tris = idx.length / 3;

    let pos = 0;
    let neg = 0;
    for (let t = 0; t < tris; t++) {
      const a = idx[t * 3];
      const b = idx[t * 3 + 1];
      const c = idx[t * 3 + 2];
      if (!ok[a] || !ok[b] || !ok[c]) {
        areas[t] = 0;
        continue;
      }
      const area =
        (s2[b * 2] - s2[a * 2]) * (s2[c * 2 + 1] - s2[a * 2 + 1]) -
        (s2[c * 2] - s2[a * 2]) * (s2[b * 2 + 1] - s2[a * 2 + 1]);
      areas[t] = area;
      if (area > 0) pos++;
      else if (area < 0) neg++;
    }
    if (!pos && !neg) return;

    // keep the winding that faces us: their union is the silhouette, with no holes
    const keepPositive = pos >= neg;
    const path = new Path2D();
    for (let t = 0; t < tris; t++) {
      const area = areas[t];
      if (!area) continue;
      if (keepPositive ? area <= 0 : area >= 0) continue;
      const a = idx[t * 3] * 2;
      const b = idx[t * 3 + 1] * 2;
      const c = idx[t * 3 + 2] * 2;
      path.moveTo(s2[a], s2[a + 1]);
      path.lineTo(s2[b], s2[b + 1]);
      path.lineTo(s2[c], s2[c + 1]);
      path.closePath();
    }
    ctx.fillStyle = rgba(color, alpha);
    ctx.fill(path);
  }

  drawStrokes(line, color, alpha, width = 1) {
    const s2 = line.s2;
    const ok = line.ok;
    const path = new Path2D();
    for (let i = 0, k = 0; i < s2.length; i += 4, k += 2) {
      if (!ok[k] || !ok[k + 1]) continue;
      path.moveTo(s2[i], s2[i + 1]);
      path.lineTo(s2[i + 2], s2[i + 3]);
    }
    this.ctx.strokeStyle = rgba(color, alpha);
    this.ctx.lineWidth = width;
    this.ctx.stroke(path);
  }

  render() {
    const { ctx, canvas } = this;
    if (!ctx) return;
    const w = this.cssW;
    const h = this.cssH;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = BG;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineJoin = 'round';

    if (!this.cam) this.project();

    if (this.railsVisible) {
      for (const rail of this.rails) this.drawStrokes(rail, [185, 196, 255], 0.24);
    }

    for (const page of this.pages) {
      if (!page.visible) continue;
      for (const mesh of page.meshes) {
        this.drawFill(mesh, page.fill, page.alpha * page.mul);
      }
      for (const line of page.lines) {
        this.drawStrokes(line, page.edge, page.lineAlpha * page.mul);
      }
    }

    for (const axis of this.axisItems) {
      const dx = axis.s2[2] - axis.s2[0];
      const dy = axis.s2[3] - axis.s2[1];
      const len = Math.hypot(dx, dy);
      // a purely 4D axis has no direction until the object is turned in 4D;
      // when it collapses onto the origin, hide it rather than stack labels there
      if (len < 4) continue;
      this.drawStrokes(axis, axis.rgb, axis.name === 'w' ? 0.45 : 0.18);

      const target = Math.max(len, (this.screenRadius || 0) * 1.12);
      const lx = w / 2 + (dx / len) * target;
      const ly = h / 2 + (dy / len) * target;
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = rgba(axis.rgb, 0.95);
      ctx.font = '600 13px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(axis.name, lx, ly);
      ctx.globalCompositeOperation = 'lighter';
    }

    ctx.globalCompositeOperation = 'source-over';
  }

  fit() {
    // walk the orbit distance in until the silhouette fills the frame
    for (let pass = 0; pass < 8; pass++) {
      this.project();
      const radius = this.screenRadius;
      if (!radius) break;
      const limit = (Math.min(this.cssW, this.cssH) / 2) * 0.86;
      const need = radius / limit;
      if (need > 1.005 || need < 0.7) {
        const next = clamp(this.distance * need, 1.2, 60);
        if (Math.abs(next - this.distance) < 0.02) break;
        this.distance = next;
        this.cam = this.camera();
      } else {
        break;
      }
    }
    this.dirty = true;
  }

  resize() {
    const host = this.canvas.parentElement || this.canvas;
    const w = Math.max(1, host.clientWidth || 800);
    const h = Math.max(1, host.clientHeight || 600);
    this.cssW = w;
    this.cssH = h;
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.cam = null;
    this.dirty = true;
  }

  tick() {
    requestAnimationFrame(this.tick);
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.lastTime) / 1000);
    this.lastTime = now;
    let announce = false;

    if (this.spin) {
      this.angles.xw = (this.angles.xw + dt * 0.42) % (Math.PI * 2);
      this.angles.zw = (this.angles.zw + dt * 0.23) % (Math.PI * 2);
      this.projector = null;
      this.dirty = true;
      announce = true;
    }

    if (this.playing) {
      this.reveal = Math.min(1, this.reveal + dt / (this.duration || 1.6));
      if (this.reveal >= 1) this.playing = false;
      this.applyReveal();
      this.dirty = true;
      announce = true;
    }

    if (this.dirty) {
      this.project();
      this.render();
      this.dirty = false;
    }

    if (announce) this.onChange?.();
  }

  dispose() {
    this.resizeObserver?.disconnect();
  }
}
