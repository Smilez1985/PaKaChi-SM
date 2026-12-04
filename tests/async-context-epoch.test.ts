import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AsyncContextEpoch } from '../src/async-context-epoch.ts';

test('keeps an async operation valid while its selection context is unchanged', () => {
  const context = new AsyncContextEpoch();
  const captured = context.capture();
  assert.equal(context.isCurrent(captured), true);
});

test('invalidates an async operation when the selection changes away and back', () => {
  const context = new AsyncContextEpoch();
  const capturedForAnimal = context.capture();
  context.invalidate(); // animal -> humanoid
  context.invalidate(); // humanoid -> animal
  assert.equal(context.isCurrent(capturedForAnimal), false);
  assert.equal(context.isCurrent(context.capture()), true);
});

test('rejects invalid or forged epoch tokens', () => {
  const context = new AsyncContextEpoch();
  assert.equal(context.isCurrent(-1), false);
  assert.equal(context.isCurrent(1.5), false);
  assert.equal(context.isCurrent(Number.NaN), false);
  assert.equal(context.isCurrent(context.capture() + 1), false);
});
