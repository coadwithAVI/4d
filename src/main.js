import './style.css';
import { View4D } from './viewer.js';
import { createUI } from './ui.js';

const canvas = document.getElementById('scene');

try {
  const viewer = new View4D(canvas);
  createUI(viewer);

  // handy when poking at the maths from the console
  window.viewer4d = viewer;
} catch (error) {
  console.error(error);
  const stage = document.getElementById('stage');
  const box = document.createElement('div');
  box.className = 'fatal';
  box.innerHTML =
    '<b>WebGL could not start.</b><span>The same mathematics runs in a terminal: <code>npm run measure</code>.</span>';
  stage?.append(box);
}
