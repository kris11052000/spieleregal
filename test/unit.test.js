// Unit tests for main-process helpers (no Electron needed). Usage: node test/unit.test.js
const assert = require('assert/strict');
const { summarize, normWords } = require('../services');
const { contentBox, fitSize, compose, OUT_W, OUT_H } = require('../imagefit');

let failed = 0;
function test(name, fn) {
  try { fn(); console.log(`  ✔ ${name}`); }
  catch (err) { failed++; console.log(`  ✖ ${name}\n      ${err.message}`); }
}

console.log('Spielregal unit tests');

test('summarize: median of the middle 60 %', () => {
  const r = summarize([10, 20, 30, 40, 50, 60, 1000]);
  assert.equal(r.value, 40);
  assert.equal(r.count, 7);
});

test('summarize: fewer than 3 prices gives no value', () => {
  assert.equal(summarize([10, 20]).value, null);
});

test('normWords: lower case, accents and punctuation removed', () => {
  assert.deepEqual(normWords('Pokémon X & Y – 3DS XL!'), ['pokemon', 'x', 'y', '3ds', 'xl']);
});

test('imagefit: finds the object on a white background', () => {
  const w = 100, h = 80, buf = Buffer.alloc(w * h * 4, 255);
  for (let y = 20; y < 60; y++) for (let x = 30; x < 70; x++) { const i = (y * w + x) * 4; buf[i] = buf[i + 1] = buf[i + 2] = 40; }
  const box = contentBox(buf, w, h);
  assert.ok(box.x <= 30 && box.x >= 28, `x=${box.x}`);
  assert.ok(box.y <= 20 && box.y >= 18, `y=${box.y}`);
  assert.ok(box.width >= 40 && box.width <= 44, `width=${box.width}`);
});

test('imagefit: fits wide and tall objects into the 4:3 card', () => {
  const wide = fitSize(2000, 500), tall = fitSize(500, 2000);
  assert.ok(wide.width <= OUT_W * 0.8 + 1 && wide.height <= OUT_H);
  assert.ok(tall.height <= OUT_H * 0.78 + 1 && tall.width <= OUT_W);
});

test('imagefit: compose centers on a white canvas', () => {
  const out = compose(Buffer.alloc(10 * 10 * 4, 0).fill(255, 3, 4), 10, 10);
  assert.equal(out.length, OUT_W * OUT_H * 4);
  assert.equal(out[0], 255, 'corner is white');
});

console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
