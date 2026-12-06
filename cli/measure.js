#!/usr/bin/env node
/**
 * measure.js — the same mathematics as the website, in your terminal.
 *
 *   npm run measure                        ask me everything, interactively
 *   npm run measure -- spherinder          use the defaults for a shape
 *   npm run measure -- spherinder --d 2 --w 3
 *   npm run measure -- cubinder --json     machine readable
 */

import readline from 'node:readline/promises';
import process from 'node:process';

import {
  SHAPES,
  SHAPE_ORDER,
  computeReport,
  defaults,
  derivedChips,
  display,
  num,
} from '../src/measures.js';

const WIDTH = 78;

const useColor = process.stdout.isTTY && !process.env.NO_COLOR;
const c = (code) => (useColor ? `\x1b[${code}m` : '');
const C = {
  dim: c('2'),
  bold: c('1'),
  mag: c('38;5;177'),
  cyan: c('36'),
  reset: c('0'),
};

const rule = () => `${C.dim}${'─'.repeat(WIDTH)}${C.reset}`;

function wrap(text, width, indent = '') {
  const words = String(text).split(/\s+/);
  const lines = [];
  let line = '';
  for (const word of words) {
    if ((line + ' ' + word).trim().length > width) {
      lines.push(indent + line.trim());
      line = word;
    } else {
      line += ` ${word}`;
    }
  }
  if (line.trim()) lines.push(indent + line.trim());
  return lines.join('\n');
}

function clampParam(q, value) {
  if (!Number.isFinite(value)) return q.value;
  return Math.min(q.max, Math.max(q.min, value));
}

/* ------------------------------------------------------------------ */
/* the report                                                          */
/* ------------------------------------------------------------------ */

export function reportText(report) {
  const { shape, params, g, rows, notes, stack } = report;
  const out = [];

  out.push('');
  out.push(rule());
  out.push(`  ${C.bold}${shape.name.toUpperCase()}${C.reset}  ${C.dim}· ${shape.dim}D${C.reset}`);
  out.push(`  ${C.dim}${shape.blurb}${C.reset}`);
  out.push(rule());
  out.push('');

  out.push(`  ${C.dim}LENGTHS YOU GAVE, ONE PER DIMENSION${C.reset}`);
  for (const q of shape.params) {
    const value = Number(params[q.key]).toFixed(2).padStart(6);
    out.push(
      `    ${`length along ${q.axis}`.padEnd(24)} ${C.mag}${value}${C.reset}  ${C.dim}${q.label}${C.reset}`,
    );
  }
  out.push('');

  out.push(`  ${C.dim}DERIVED${C.reset}`);
  for (const chip of derivedChips(shape.id, g)) out.push(`    ${chip}`);
  out.push('');

  out.push(`  ${C.dim}THE MATHEMATICS${C.reset}`);
  for (const r of rows) {
    out.push(`    ${r.label.padEnd(26)} ${C.bold}= ${display(r.value)}${C.reset} ${C.dim}${r.unit}${C.reset}`);
    out.push(`      ${r.formula.padEnd(26)} ${C.dim}${r.sub}${C.reset}`);
  }
  out.push('');

  out.push(`  ${C.dim}THE STACK${C.reset}`);
  out.push(wrap(stack.note, WIDTH - 4, '    '));
  out.push('');

  if (notes.length) {
    out.push(`  ${C.dim}WHAT IT MEANS${C.reset}`);
    for (const note of notes) {
      out.push(`    ${C.cyan}${note.title}${C.reset}`);
      out.push(wrap(note.body, WIDTH - 6, '      '));
      out.push('');
    }
  }

  out.push(rule());
  out.push(`  ${C.dim}the picture: npm run dev${C.reset}`);
  out.push(rule());
  out.push('');
  return out.join('\n');
}

function printReport(report) {
  process.stdout.write(reportText(report));
}

/* ------------------------------------------------------------------ */
/* argument parsing                                                    */
/* ------------------------------------------------------------------ */

function parseArgs(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('--') && Number.isFinite(Number(next))) {
        flags[key] = Number(next);
        i++;
      } else {
        flags[key] = true;
      }
    } else {
      positional.push(arg);
    }
  }
  return { positional, flags };
}

function usage() {
  process.stdout.write(`
${C.bold}stack → 4D${C.reset}  ·  the fourth dimension, measured

  ${C.cyan}npm run measure${C.reset}                     ask me about every dimension
  ${C.cyan}npm run measure -- spherinder${C.reset}      defaults for one shape
  ${C.cyan}npm run measure -- spherinder --d 2 --w 3${C.reset}
  ${C.cyan}npm run measure -- cubinder --json${C.reset} machine readable

  shapes: ${SHAPE_ORDER.join(', ')}

  lengths are given per axis:
    circle      x = y
    cylinder    x = y, z
    spherinder  x = y = z, then w   (the 4th axis)
    cubinder    x = y, z, then w
    tesseract   x, y, z, w
`);
}

/* ------------------------------------------------------------------ */
/* interactive mode                                                    */
/* ------------------------------------------------------------------ */

async function interactive(rl) {
  process.stdout.write(`\n${C.bold}Which object are we stacking?${C.reset}\n\n`);
  SHAPE_ORDER.forEach((id, index) => {
    const shape = SHAPES[id];
    process.stdout.write(
      `  ${C.mag}${index + 1}${C.reset}  ${shape.name.padEnd(11)} ${C.dim}${shape.dim}D  ${shape.blurb}${C.reset}\n`,
    );
  });

  let id = 'cylinder';
  const choice = (await rl.question('\n  choose 1-5 or a name [3 = spherinder]: ')).trim();
  if (choice) {
    const index = Number(choice);
    if (Number.isInteger(index) && index >= 1 && index <= SHAPE_ORDER.length) {
      id = SHAPE_ORDER[index - 1];
    } else if (SHAPES[choice.toLowerCase()]) {
      id = choice.toLowerCase();
    } else {
      process.stdout.write(`  ${C.dim}not a choice — using the spherinder.${C.reset}\n`);
      id = 'spherinder';
    }
  } else {
    id = 'spherinder';
  }

  const shape = SHAPES[id];
  const params = defaults(shape);

  process.stdout.write(
    `\n${C.bold}Now give me the length along every dimension it uses.${C.reset}\n`,
  );
  process.stdout.write(`${C.dim}Press enter to accept a default.${C.reset}\n\n`);

  for (const q of shape.params) {
    const answer = (await rl.question(
      `  length along ${C.mag}${q.axis}${C.reset}  ${C.dim}(${q.label}, ${q.min}..${q.max})${C.reset} [${q.value}]: `,
    )).trim();
    const value = answer === '' ? q.value : Number(answer);
    params[q.key] = clampParam(q, value);
  }

  return { id, params };
}

/* ------------------------------------------------------------------ */
/* main                                                                */
/* ------------------------------------------------------------------ */

async function main() {
  const { positional, flags } = parseArgs(process.argv.slice(2));

  if (flags.help || flags.h) {
    usage();
    return;
  }

  let id = 'spherinder';
  let params;

  const direct = positional[0]?.toLowerCase();
  if (direct && SHAPES[direct]) {
    const shape = SHAPES[direct];
    id = direct;
    params = defaults(shape);
    for (const q of shape.params) {
      if (typeof flags[q.key] === 'number') params[q.key] = clampParam(q, flags[q.key]);
    }
  } else if (direct && !SHAPES[direct]) {
    process.stderr.write(`\n  unknown shape "${direct}"\n  try: ${SHAPE_ORDER.join(', ')}\n\n`);
    process.exitCode = 1;
    return;
  } else {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    try {
      ({ id, params } = await interactive(rl));
    } catch {
      params = defaults(SHAPES[id]);
    } finally {
      rl.close();
    }
  }

  const slices = typeof flags.slices === 'number' ? flags.slices : SHAPES[id].sliceDefault;
  const report = computeReport(id, params, slices);

  if (flags.json) {
    process.stdout.write(
      JSON.stringify(
        {
          shape: id,
          params: report.params,
          derived: report.g,
          measurements: report.rows.map((r) => ({
            label: r.label,
            formula: r.formula,
            value: Number(r.value.toPrecision(12)),
            unit: r.unit,
          })),
        },
        null,
        2,
      ) + '\n',
    );
    return;
  }

  printReport(report);
}

main().catch((error) => {
  process.stderr.write(`${error?.stack || error}\n`);
  process.exitCode = 1;
});
