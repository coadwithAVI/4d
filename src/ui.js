/**
 * ui.js — the control panel, and the wiring between the numbers and the
 * geometry. Everything the user changes ends up in one `state` object, which
 * is turned into a model and handed to the 4D viewer.
 */

import {
  SHAPES,
  SHAPE_ORDER,
  computeReport,
  defaults,
  derivedChips,
  display,
} from './measures.js';
import { buildModel } from './geometry.js';

const SUBTITLES = {
  circle: '2D · a disk, no length along z',
  cylinder: '3D · circles stacked along z',
  spherinder: '4D · spheres stacked along w',
  cubinder: '4D · cylinders stacked along w',
  tesseract: '4D · cubes stacked along w',
};

const ROTATIONS = [
  { key: 'xw', label: 'x–w' },
  { key: 'yw', label: 'y–w' },
  { key: 'zw', label: 'z–w' },
];

const HOW_TO_READ = `
  <details class="howto">
    <summary>How to read a 4D picture</summary>
    <p>
      <b>The fourth axis becomes perspective.</b> A point at w = +L/2 is drawn as if it were
      nearer, so it appears larger and pinker; a point at w = −L/2 appears smaller and bluer.
      That is exactly how a 3D object casts a 2D shadow — one axis is folded into size
      instead of position.
    </p>
    <p>
      <b>The rotation sliders are the proof.</b> A rotation in the x–w plane mixes the
      direction you can point at with the direction you cannot. Nothing rigid in 3D can do
      that, which is why the object appears to shear and turn inside out while its edges
      keep their lengths.
    </p>
    <p>
      <b>Every slice is real.</b> At a fixed w the object is an ordinary 3D solid: a sphere
      for the spherinder, a cylinder for the cubinder, a cube for the tesseract. The picture
      is those slices stacked along the axis you cannot see.
    </p>
    <p>
      <b>Two honest 4D cylinders.</b> Stack balls and you get the spherinder; stack cylinders
      and you get the cubinder. Both deserve the name — they start from different 3D slices.
    </p>
  </details>
`;

const fmtDeg = (rad) => {
  let deg = (rad * 180) / Math.PI;
  deg = ((((deg + 180) % 360) + 360) % 360) - 180;
  return `${Math.round(deg)}°`;
};

export function createUI(viewer) {
  const el = {
    shapeList: document.getElementById('shapeList'),
    shapeBlurb: document.getElementById('shapeBlurb'),
    params: document.getElementById('params'),
    slices: document.getElementById('slices'),
    slicesOut: document.getElementById('slicesOut'),
    stackBar: document.getElementById('stackBar'),
    stackNote: document.getElementById('stackNote'),
    replayBtn: document.getElementById('replayBtn'),
    rotParams: document.getElementById('rotParams'),
    rotNote: document.getElementById('rotNote'),
    spin: document.getElementById('spin'),
    eye: document.getElementById('eye'),
    eyeOut: document.getElementById('eyeOut'),
    resetBtn: document.getElementById('resetBtn'),
    readout: document.getElementById('readout'),
    dimBadge: document.getElementById('dimBadge'),
    stageTitle: document.getElementById('stageTitle'),
    stageSub: document.getElementById('stageSub'),
  };

  const state = {
    id: 'cylinder',
    params: defaults(SHAPES.cylinder),
    slices: SHAPES.cylinder.sliceDefault,
    // remembered so that flipping to a 2D/3D shape and back does not lose the pose
    last4D: { xw: 30, yw: 0, zw: 0 },
  };

  const rotInputs = new Map();
  let report = null;
  let queued = false;

  /* ---------------------------------------------------------------- */
  /* geometry + readout                                                */
  /* ---------------------------------------------------------------- */

  function rebuild() {
    report = computeReport(state.id, state.params, state.slices);
    viewer.setModel(buildModel(state.id, state.params, state.slices));
    renderReadout();
    renderStackNote();
  }

  function schedule() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      rebuild();
    });
  }

  function renderReadout() {
    const { shape, g, rows, notes } = report;
    const chips = derivedChips(shape.id, g)
      .map((text) => `<span>${text}</span>`)
      .join('');

    const body = rows
      .map(
        (r) => `
        <div class="ro-row">
          <div class="ro-label">${r.label}</div>
          <div class="ro-val">${display(r.value)}${r.unit ? `<i>${r.unit}</i>` : ''}</div>
          <div class="ro-formula">${r.formula}</div>
          <div class="ro-sub">${r.sub}</div>
        </div>`,
      )
      .join('');

    const notesHtml = notes
      .map((n) => `<div class="note"><h3>${n.title}</h3><p>${n.body}</p></div>`)
      .join('');

    el.readout.innerHTML = `
      <h2>Measurements</h2>
      <div class="ro-head"><b>${shape.name}</b><span class="chip">${shape.dim}D</span></div>
      <div class="ro-chips">${chips}</div>
      <div class="ro-rows">${body}</div>
      <div class="notes">${notesHtml}</div>
      ${HOW_TO_READ}
    `;
  }

  function renderStackNote() {
    const stack = report.stack;
    el.stackNote.textContent = stack.note;
    const disabled = !stack.enabled;
    el.slices.disabled = disabled;
    el.replayBtn.disabled = disabled;
  }

  /* ---------------------------------------------------------------- */
  /* object choice                                                     */
  /* ---------------------------------------------------------------- */

  function buildShapeButtons() {
    el.shapeList.innerHTML = '';
    for (const id of SHAPE_ORDER) {
      const shape = SHAPES[id];
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'shape-btn';
      button.dataset.id = id;
      button.setAttribute('aria-pressed', String(id === state.id));
      button.innerHTML = `<span class="name">${shape.name}</span><span class="chip">${shape.dim}D</span>`;
      button.addEventListener('click', () => selectShape(id));
      el.shapeList.append(button);
    }
  }

  function syncShapeButtons() {
    for (const button of el.shapeList.querySelectorAll('.shape-btn')) {
      button.setAttribute('aria-pressed', String(button.dataset.id === state.id));
    }
  }

  function selectShape(id) {
    const shape = SHAPES[id];
    state.id = id;
    state.params = defaults(shape);
    state.slices = shape.sliceDefault;

    if (shape.dim >= 4) {
      for (const key of ['xw', 'yw', 'zw']) viewer.setAngle(key, state.last4D[key] ?? 0);
    } else {
      // a w rotation on a flat object does nothing but squash it, so drop it
      for (const key of ['xw', 'yw', 'zw']) viewer.setAngle(key, 0);
    }

    el.slices.min = '2';
    el.slices.max = String(shape.sliceMax);
    el.slices.value = String(state.slices);
    el.slicesOut.textContent = String(state.slices);

    el.shapeBlurb.textContent = shape.blurb;
    el.dimBadge.textContent = `${shape.dim}D`;
    el.stageTitle.textContent = shape.name;
    el.stageSub.textContent = SUBTITLES[id] || '';

    buildParams();
    syncShapeButtons();
    syncRotationState(shape);
    rebuild();
    viewer.fit();
    syncRotationInputs();
  }

  /* ---------------------------------------------------------------- */
  /* length inputs                                                     */
  /* ---------------------------------------------------------------- */

  function buildParams() {
    const shape = SHAPES[state.id];
    el.params.innerHTML = '';

    for (const q of shape.params) {
      const value = state.params[q.key];
      const wrap = document.createElement('div');
      wrap.className = 'param';
      wrap.innerHTML = `
        <div class="param-head">
          <label for="param-${q.key}">length along <b>${q.axis}</b></label>
          <output id="param-${q.key}-out" for="param-${q.key}">${Number(value).toFixed(2)}</output>
        </div>
        <input id="param-${q.key}" type="range" min="${q.min}" max="${q.max}" step="${q.step}" value="${value}" />
        ${q.hint ? `<div class="param-hint">${q.hint}</div>` : ''}
      `;

      const input = wrap.querySelector('input');
      const out = wrap.querySelector('output');
      input.addEventListener('input', () => {
        state.params[q.key] = Number(input.value);
        out.textContent = Number(input.value).toFixed(2);
        schedule();
      });

      el.params.append(wrap);
    }
  }

  /* ---------------------------------------------------------------- */
  /* slices                                                            */
  /* ---------------------------------------------------------------- */

  el.slices.addEventListener('input', () => {
    state.slices = Number(el.slices.value);
    el.slicesOut.textContent = String(state.slices);
    schedule();
  });

  el.replayBtn.addEventListener('click', () => viewer.replayStack(1.7));

  /* ---------------------------------------------------------------- */
  /* 4D rotation                                                       */
  /* ---------------------------------------------------------------- */

  function buildRotationInputs() {
    el.rotParams.innerHTML = '';
    for (const rot of ROTATIONS) {
      const wrap = document.createElement('div');
      wrap.className = 'param';
      wrap.innerHTML = `
        <div class="param-head">
          <label for="rot-${rot.key}">rotate <b>${rot.label}</b></label>
          <output id="rot-${rot.key}-out" for="rot-${rot.key}">0°</output>
        </div>
        <input id="rot-${rot.key}" type="range" min="-180" max="180" step="1" value="0" />
      `;
      const input = wrap.querySelector('input');
      const out = wrap.querySelector('output');
      input.addEventListener('input', () => {
        const degrees = Number(input.value);
        viewer.setAngle(rot.key, degrees);
        state.last4D[rot.key] = degrees;
        out.textContent = `${input.value}°`;
      });
      rotInputs.set(rot.key, { input, out });
      el.rotParams.append(wrap);
    }
  }

  function syncRotationInputs() {
    if (SHAPES[state.id].dim >= 4) {
      state.last4D = {
        xw: (viewer.angles.xw * 180) / Math.PI,
        yw: (viewer.angles.yw * 180) / Math.PI,
        zw: (viewer.angles.zw * 180) / Math.PI,
      };
    }
    for (const [key, { input, out }] of rotInputs) {
      const text = fmtDeg(viewer.angles[key] || 0);
      out.textContent = text;
      if (document.activeElement !== input) input.value = String(parseInt(text, 10));
    }
    el.stackBar.style.width = `${(viewer.reveal * 100).toFixed(1)}%`;
  }

  function syncRotationState(shape) {
    const is4D = shape.dim >= 4;
    for (const [, { input }] of rotInputs) input.disabled = !is4D;
    el.spin.disabled = !is4D;
    el.rotNote.textContent = is4D
      ? 'Turn these slowly. At 90° a slice has traded places with the fourth axis — and the stack lies down sideways.'
      : `This object is ${shape.dim}D: its length along w is zero, so a w rotation has nothing to act on. Choose a 4D shape to use these.`;
  }

  el.spin.addEventListener('change', () => viewer.setSpin(el.spin.checked));

  el.eye.addEventListener('input', () => {
    viewer.setEye(Number(el.eye.value));
    el.eyeOut.textContent = Number(el.eye.value).toFixed(1);
  });

  el.resetBtn.addEventListener('click', () => {
    viewer.resetView();
    viewer.setEye(Number(el.eye.value));
    el.spin.checked = false;
    viewer.setSpin(false);
    syncRotationInputs();
  });

  viewer.onChange = syncRotationInputs;

  /* ---------------------------------------------------------------- */
  /* go                                                                */
  /* ---------------------------------------------------------------- */

  buildShapeButtons();
  buildRotationInputs();
  selectShape(state.id);
}
