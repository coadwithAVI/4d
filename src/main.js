import './style.css';
import { View4D } from './viewer.js';
import { CanvasViewer } from './viewer2d.js';
import { createUI } from './ui.js';

const stage = document.getElementById('stage');
let canvas = document.getElementById('scene');

/**
 * A canvas that has already failed to give us WebGL2 will refuse to give us 2D
 * as well, so the fallback always starts from a clean sheet.
 */
function freshCanvas() {
  const next = document.createElement('canvas');
  next.id = canvas.id;
  canvas.replaceWith(next);
  canvas = next;
  return next;
}

function note(text) {
  if (!stage) return;
  const box = document.createElement('div');
  box.className = 'render-note';
  box.textContent = text;
  stage.append(box);
}

/**
 * Boot order matters: the interface and the mathematics do not depend on the
 * GPU, so they are set up even when drawing fails. A machine without working
 * WebGL still gets every slider, the shape list and the results table.
 */
let viewer = null;

// ?canvas forces the software path — handy for checking that the fallback works
// without having to disable WebGL in the browser.
const forceCanvas = new URLSearchParams(window.location.search).has('canvas');

try {
  if (forceCanvas) throw new Error('forced by ?canvas');
  viewer = new View4D(canvas);
  window.viewer4d = viewer;
} catch (error) {
  // Older Intel GPUs, blocklisted drivers and "use hardware acceleration" being
  // switched off all land here. Fall back to a software-drawn 2D canvas rather
  // than a dead grey rectangle.
  console.warn('WebGL2 unavailable — falling back to the 2D canvas renderer.', error);
  try {
    viewer = new CanvasViewer(freshCanvas());
    window.viewer4d = viewer;
    note('Software renderer — WebGL2 is unavailable in this browser.');
  } catch (fallbackError) {
    console.error(fallbackError);
    if (stage) {
      const box = document.createElement('div');
      box.className = 'fatal';
      box.innerHTML =
        '<b>Nothing could draw the stage.</b><span>The same mathematics runs in a terminal: <code>npm run measure</code>.</span>';
      stage.append(box);
    }
  }
}

/**
 * If neither renderer could start, the controls are still worth having: the
 * sliders, the derived formulas and the results table are all plain arithmetic.
 * This stand-in swallows the drawing calls so createUI stays unchanged.
 */
const inertViewer = {
  angles: { xw: 0, yw: 0, zw: 0 },
  reveal: 1,
  onChange: null,
  setModel() {},
  setAngle() {},
  fit() {},
  replayStack() {},
  setSpin() {},
  setEye() {},
  resetView() {},
};

createUI(viewer ?? inertViewer);
