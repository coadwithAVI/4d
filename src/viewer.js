/**
 * viewer.js — a small three.js scene that draws objects living in 4D.
 *
 * Every vertex of the model carries an (x, y, z, w). Each frame we rotate in
 * four dimensions, project down to three, and hand the result to an ordinary
 * three.js camera. The fourth axis is never "drawn" — it is compressed into
 * perspective and into colour, which is the only honest way to show it.
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { makeProjector, DEG } from './math4d.js';

const AXES = [
  { name: 'x', dir: [1, 0, 0, 0], color: 0xff6482 },
  { name: 'y', dir: [0, 1, 0, 0], color: 0x63f5a5 },
  { name: 'z', dir: [0, 0, 1, 0], color: 0x5ea9ff },
  { name: 'w', dir: [0, 0, 0, 1], color: 0xc084fc },
];

/** Blue -> violet -> pink across the stack. */
function stackColor(t) {
  const hue = (196 + ((t + 1) / 2) * 128) / 360;
  return new THREE.Color().setHSL(hue, 0.86, 0.62);
}

function hex(color) {
  return `#${color.toString(16).padStart(6, '0')}`;
}

function makeLabel(text, color) {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  ctx.font = 'bold 86px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = hex(color);
  ctx.fillText(text, size / 2, size / 2 + 4);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    opacity: 0.9,
  });
  const sprite = new THREE.Sprite(material);
  sprite.renderOrder = 10;
  return sprite;
}

function disposeTree(object) {
  object.traverse((child) => {
    if (child.geometry) child.geometry.dispose();
    if (child.material) {
      if (child.material.map) child.material.map.dispose();
      child.material.dispose();
    }
  });
}

function clearGroup(group) {
  const children = group.children.slice();
  group.clear();
  children.forEach(disposeTree);
}

export class View4D {
  constructor(canvas) {
    this.canvas = canvas;
    this.angles = { xw: 0, yw: 0, zw: 0 };
    this.eye = 2.6;
    this.reveal = 1;
    this.playing = false;
    this.spin = false;
    this.axisLen = 1.2;
    this.items = [];
    this.pages = [];
    this.axisItems = [];
    this.railsGroup = null;
    this.dirty = true;
    this.onChange = null;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setClearColor(0x05060c, 1);

    this.scene = new THREE.Scene();
    this.mode = 'webgl';

    this.modelGroup = new THREE.Group();
    this.axesGroup = new THREE.Group();
    this.scene.add(this.modelGroup, this.axesGroup);

    this.camera = new THREE.PerspectiveCamera(38, 1, 0.05, 400);
    this.camera.up.set(0, 0, 1);
    this.camera.position.set(3.2, -4.6, 3.4);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.rotateSpeed = 0.75;
    this.controls.zoomSpeed = 0.8;
    this.controls.minDistance = 1;
    this.controls.maxDistance = 60;
    this.controls.target.set(0, 0, 0);

    this.lastTime = performance.now();

    // the four axis labels are built once and only ever moved
    this.axisLabels = {};
    for (const spec of AXES) {
      const sprite = makeLabel(spec.name, spec.color);
      this.axisLabels[spec.name] = sprite;
      this.axesGroup.add(sprite);
    }

    this.buildAxes(1.2);
    this.resize();

    this.composer = this.buildComposer();

    if (typeof ResizeObserver !== 'undefined') {
      const host = canvas.parentElement || canvas;
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(host);
    } else {
      window.addEventListener('resize', () => this.resize());
    }

    this.tick = this.tick.bind(this);
    requestAnimationFrame(this.tick);
  }

  /* ---------------------------------------------------------------- */
  /* post processing                                                   */
  /* ---------------------------------------------------------------- */

  buildComposer() {
    try {
      const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
      const target = new THREE.WebGLRenderTarget(Math.max(1, size.x), Math.max(1, size.y), {
        type: THREE.HalfFloatType,
        samples: 4,
      });
      const composer = new EffectComposer(this.renderer, target);
      composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.3, 0.6, 0.72);
      composer.addPass(this.bloom);
      composer.addPass(new OutputPass());
      composer.setPixelRatio?.(this.renderer.getPixelRatio());
      return composer;
    } catch (error) {
      console.warn('post-processing unavailable, falling back to plain rendering', error);
      return null;
    }
  }

  /* ---------------------------------------------------------------- */
  /* model                                                             */
  /* ---------------------------------------------------------------- */

  clearModel() {
    clearGroup(this.modelGroup);
    this.items = [];
    this.pages = [];
    this.railsGroup = null;
  }

  setModel(model) {
    this.clearModel();

    const count = Math.max(1, model.pages.length);
    const shells = model.density === 'shells';
    const budget = shells ? 0.34 : 1.05;
    const meshOpacity = Math.min(shells ? 0.3 : 0.5, Math.max(0.018, budget / count));

    model.pages.forEach((page, index) => {
      const group = new THREE.Group();
      group.name = `page-${index}`;
      const color = stackColor(page.t);
      const edgeColor = stackColor(page.t).offsetHSL(0, -0.08, 0.2);
      const mats = [];
      // the end slices are real boundary pieces of a 4D solid, so they get more weight
      const boost = shells ? (page.cap ? 1.7 : 0.85) : 1;

      for (const surface of page.meshes || []) {
        const geometry = new THREE.BufferGeometry();
        const attribute = new THREE.BufferAttribute(
          new Float32Array((surface.positions.length / 4) * 3),
          3,
        );
        attribute.setUsage(THREE.DynamicDrawUsage);
        geometry.setAttribute('position', attribute);
        geometry.setIndex(new THREE.BufferAttribute(surface.indices, 1));

        const material = new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: Math.min(0.4, meshOpacity * boost),
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });

        const object = new THREE.Mesh(geometry, material);
        object.frustumCulled = false;
        group.add(object);
        this.items.push({ attr: attribute, orig4: surface.positions });
        mats.push({ material, base: Math.min(0.4, meshOpacity * boost) });
      }

      for (const stroke of page.lines || []) {
        if (!stroke.positions.length) continue;
        const geometry = new THREE.BufferGeometry();
        const attribute = new THREE.BufferAttribute(
          new Float32Array((stroke.positions.length / 4) * 3),
          3,
        );
        attribute.setUsage(THREE.DynamicDrawUsage);
        geometry.setAttribute('position', attribute);
        const material = new THREE.LineBasicMaterial({
          color: edgeColor,
          transparent: true,
          opacity: page.cap && shells ? 0.6 : 0.34,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        const object = new THREE.LineSegments(geometry, material);
        object.frustumCulled = false;
        group.add(object);
        this.items.push({ attr: attribute, orig4: stroke.positions });
        mats.push({ material, base: page.cap && shells ? 0.6 : 0.34 });
      }

      this.modelGroup.add(group);
      this.pages.push({ group, mats });
    });

    // rails: the sweep lines that tie the stack together
    const railGroup = new THREE.Group();
    for (const rail of model.rails || []) {
      if (!rail.positions.length) continue;
      const geometry = new THREE.BufferGeometry();
      const attribute = new THREE.BufferAttribute(new Float32Array((rail.positions.length / 4) * 3), 3);
      attribute.setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute('position', attribute);
      const material = new THREE.LineBasicMaterial({
        color: 0xb9c4ff,
        transparent: true,
        opacity: 0.18,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const object = new THREE.LineSegments(geometry, material);
      object.frustumCulled = false;
      railGroup.add(object);
      this.items.push({ attr: attribute, orig4: rail.positions });
    }
    this.modelGroup.add(railGroup);
    this.railsGroup = railGroup;

    this.buildAxes(Math.max(1.1, model.extent * 1.5));
    this.reveal = 1;
    this.playing = false;
    this.applyReveal();
    this.dirty = true;
  }

  /* ---------------------------------------------------------------- */
  /* axes                                                              */
  /* ---------------------------------------------------------------- */

  buildAxes(length) {
    this.axisLen = length;

    // rebuild the lines, but keep the cached label sprites alive
    for (const child of [...this.axesGroup.children]) {
      if (child.isSprite) continue;
      this.axesGroup.remove(child);
      child.geometry.dispose();
      child.material.dispose();
    }
    this.axisItems = [];

    for (const spec of AXES) {
      const end = [spec.dir[0] * length, spec.dir[1] * length, spec.dir[2] * length, spec.dir[3] * length];
      const orig4 = new Float32Array([0, 0, 0, 0, ...end]);

      const geometry = new THREE.BufferGeometry();
      const attribute = new THREE.BufferAttribute(new Float32Array(6), 3);
      attribute.setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute('position', attribute);

      const material = new THREE.LineBasicMaterial({
        color: spec.color,
        transparent: true,
        opacity: spec.dir[3] ? 0.45 : 0.16,
        depthWrite: false,
        depthTest: false,
      });
      const object = new THREE.LineSegments(geometry, material);
      object.frustumCulled = false;
      object.renderOrder = 5;

      const sprite = this.axisLabels[spec.name];
      sprite.scale.setScalar(Math.min(length * 0.18, 0.4));

      this.axesGroup.add(object);
      this.axisItems.push({ attr: attribute, orig4, sprite, line: object, end });
    }
    this.dirty = true;
  }

  /* ---------------------------------------------------------------- */
  /* state                                                             */
  /* ---------------------------------------------------------------- */

  setAngle(axis, degrees) {
    if (!(axis in this.angles)) return;
    this.angles[axis] = degrees * DEG;
    this.dirty = true;
  }

  setEye(distance) {
    this.eye = Math.max(0.6, distance);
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
  }

  setReveal(value) {
    this.reveal = Math.max(0, Math.min(1, value));
    this.playing = false;
    this.applyReveal();
  }

  applyReveal() {
    const total = this.pages.length;
    if (!total) return;
    const scaled = this.reveal * total;
    const full = Math.floor(scaled + 1e-6);
    const frac = Math.max(0, Math.min(1, scaled - full));

    this.pages.forEach((page, index) => {
      const shown = index < full ? 1 : index === full ? frac : 0;
      page.group.visible = shown > 0.002;
      for (const entry of page.mats) entry.material.opacity = entry.base * shown;
    });

    if (this.railsGroup) this.railsGroup.visible = this.reveal > 0.995;
  }

  /**
   * Frame the current object.
   *
   * A bounding sphere is not enough here: 4D perspective enlarges the near
   * slices, so the projected size is bigger than the model radius. Instead we
   * measure the real camera-space extent and push the camera back until
   * everything sits inside ~82% of the frame.
   */
  fit() {
    this.update4D();

    const dir = this.camera.position.clone();
    if (dir.lengthSq() < 1e-6) dir.set(0.55, -0.78, 0.5);
    dir.normalize();

    const tanHalf = Math.tan((this.camera.fov * Math.PI) / 360);
    const aspect = this.camera.aspect || 1;
    const forward = dir.clone().negate();
    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 0, 1)).normalize();
    if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
    const camUp = new THREE.Vector3().crossVectors(right, forward).normalize();

    let distance = 3;
    const point = new THREE.Vector3();
    for (let pass = 0; pass < 6; pass++) {
      const eye = dir.clone().multiplyScalar(distance);
      let need = 0;

      for (const item of [...this.items, ...this.axisItems]) {
        const arr = item.attr.array;
        for (let i = 0; i < arr.length; i += 3) {
          point.set(arr[i] - eye.x, arr[i + 1] - eye.y, arr[i + 2] - eye.z);
          const z = point.dot(forward);
          if (z <= 0.02) {
            need = 8;
            break;
          }
          const xr = Math.abs(point.dot(right)) / (z * tanHalf * aspect);
          const yr = Math.abs(point.dot(camUp)) / (z * tanHalf);
          if (xr > need) need = xr;
          if (yr > need) need = yr;
        }
        if (need >= 8) break;
      }

      if (need <= 0.86) break;
      distance = Math.min(90, Math.max(1.6, distance * (need / 0.86)));
    }

    this.camera.position.copy(dir).multiplyScalar(distance);
    this.controls.target.set(0, 0, 0);
    this.controls.update();
  }

  resetView() {
    this.angles = { xw: 0, yw: 0, zw: 0 };
    this.camera.up.set(0, 0, 1);
    this.camera.position.set(3.2, -4.6, 3.4);
    this.controls.target.set(0, 0, 0);
    this.dirty = true;
    this.fit();
  }

  /* ---------------------------------------------------------------- */
  /* frame loop                                                        */
  /* ---------------------------------------------------------------- */

  update4D() {
    const projector = makeProjector(this.angles, this.eye);
    let modelRadius = 0;
    for (const item of this.items) {
      projector(item.orig4, item.attr.array);
      item.attr.needsUpdate = true;
      const arr = item.attr.array;
      for (let i = 0; i < arr.length; i += 3) {
        const d = arr[i] * arr[i] + arr[i + 1] * arr[i + 1] + arr[i + 2] * arr[i + 2];
        if (d > modelRadius) modelRadius = d;
      }
    }
    this.modelRadius = Math.sqrt(modelRadius);

    for (const item of this.axisItems) {
      projector(item.orig4, item.attr.array);
      item.attr.needsUpdate = true;
      const arr = item.attr.array;
      // the w axis has no direction at all until the object is rotated in 4D;
      // when it collapses onto the origin, hide it instead of stacking a label there
      const length = Math.hypot(arr[3] - arr[0], arr[4] - arr[1], arr[5] - arr[2]);
      const shown = length > this.axisLen * 0.08;
      item.line.visible = shown;
      item.sprite.visible = shown;
      if (shown) {
        // park the label at the tip of the axis, or just outside the object when
        // the axis itself is swallowed by it (which happens a lot in 4D)
        const scale = Math.max(1, (this.modelRadius * 1.1) / length);
        item.sprite.position.set(arr[3] * scale, arr[4] * scale, arr[5] * scale);
      }
    }
    this.dirty = false;
  }

  resize() {
    const host = this.canvas.parentElement || this.canvas;
    const width = host.clientWidth || 800;
    const height = host.clientHeight || 600;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    this.composer?.setSize(width, height);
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
      this.dirty = true;
      announce = true;
    }

    if (this.playing) {
      this.reveal = Math.min(1, this.reveal + dt / (this.duration || 1.6));
      if (this.reveal >= 1) this.playing = false;
      this.applyReveal();
      announce = true;
    }

    if (this.dirty) this.update4D();
    if (announce) this.onChange?.();

    this.controls.update();
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.resizeObserver?.disconnect();
    this.controls.dispose();
    clearGroup(this.modelGroup);
    clearGroup(this.axesGroup);
    Object.values(this.axisLabels).forEach(disposeTree);
    this.composer?.dispose?.();
    this.renderer.dispose();
  }
}
