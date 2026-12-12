import assert from 'node:assert/strict';
import test from 'node:test';

import * as split from '../src/lib/sidebar-split.ts';
const { SIDEBAR_MIN, SIDEBAR_MAX, CHAT_MIN, COLLAPSE_THRESHOLD, SPLIT_QUERY, maxWidth, clampWidth, dragResult, parseStored } = split;

test('max clamps to 420 on a wide window and keeps the chat at its minimum on a narrower one', () => {
  assert.equal(maxWidth(1920), SIDEBAR_MAX);
  assert.equal(maxWidth(1280), SIDEBAR_MAX);
  assert.equal(maxWidth(1000), 1000 - CHAT_MIN);
  assert.equal(maxWidth(700), SIDEBAR_MIN);
  for (const vp of [1024, 1100, 1280, 1600]) assert.ok(vp - clampWidth(9999, vp) >= CHAT_MIN, `chat crunched at ${vp}`);
});

test('clamp holds the minimum and rounds', () => {
  assert.equal(clampWidth(50, 1280), SIDEBAR_MIN);
  assert.equal(clampWidth(300.6, 1280), 301);
  assert.equal(clampWidth(500, 1280), SIDEBAR_MAX);
});

test('a drag past the threshold collapses; between threshold and minimum it holds the minimum', () => {
  assert.deepEqual(dragResult(COLLAPSE_THRESHOLD - 1, 1280), { collapsed: true });
  assert.deepEqual(dragResult(0, 1280), { collapsed: true });
  assert.deepEqual(dragResult(COLLAPSE_THRESHOLD, 1280), { collapsed: false, width: SIDEBAR_MIN });
  assert.deepEqual(dragResult(330, 1280), { collapsed: false, width: 330 });
  assert.deepEqual(dragResult(900, 1280), { collapsed: false, width: SIDEBAR_MAX });
});

test('stored widths read back clamped; junk and absence give the default', () => {
  assert.equal(parseStored(null, 1280), null);
  assert.equal(parseStored('', 1280), null);
  assert.equal(parseStored('wide', 1280), null);
  assert.equal(parseStored('360', 1280), 360);
  assert.equal(parseStored('500', 1000), 1000 - CHAT_MIN);
});

test('device scope: a precise pointer and a wide window', () => {
  assert.match(SPLIT_QUERY, /min-width: 1024px/);
  assert.match(SPLIT_QUERY, /any-pointer: fine/);
});
