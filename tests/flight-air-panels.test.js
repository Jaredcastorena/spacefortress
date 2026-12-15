import test from 'node:test';
import assert from 'node:assert/strict';
import { flightAirDetails, restoreSupplyRunFocus } from '../src/supply-run-panels.js';

const budget = Object.freeze({
  required: 11, aboard: 2, committed: 6, remaining: 3, reachable: 2, shortfall: 1,
  lifeSupportIncoming: 4, lifeSupportMissing: 1, afterRefillShortfall: 2
});

test('flight air folds under Supply run and keeps the summary focusable on refresh', () => {
  assert.equal(flightAirDetails(), '');
  assert.equal(flightAirDetails(null), '');
  const html = flightAirDetails(budget);
  assert.match(html, /<details data-panel-key="supply-air" data-flight-air>/);
  assert.match(html, /<summary data-supply-focus="air-summary">Breathing mix · 1 short now<\/summary>/);
  assert.doesNotMatch(html, /<button|data-action|data-simulation-action/);
  let focused;
  const controls = ['summary', 'air-summary'].map(key => ({ dataset: { supplyFocus: key }, focus() { focused = key; } }));
  restoreSupplyRunFocus({ querySelectorAll: () => controls }, 'air-summary');
  assert.equal(focused, 'air-summary');
});

test('flight air separates paid supplies and existing home claims from a possible refill', () => {
  const html = flightAirDetails(budget);
  for (const [label, amount] of [['Flight needs', 11], ['Aboard', 2], ['Set aside for loading', 6], ['Still to source', 3], ['In reach now', 2], ['Short now', 1]]) {
    assert.ok(html.includes('<dt>' + label + '</dt><dd>' + amount + '</dd>'), label);
  }
  assert.match(html, /Life support<\/dt><dd>4 claimed or in transit · 1 still needed/);
  assert.match(html, /excludes holds and claims\. Other jobs can still take it/);
  assert.match(html, /If life support refills from this stock first, the flight could be 2 short/);
});

test('flight air distinguishes refill risk, available stock, paid loading and supplies aboard', () => {
  const covered = { ...budget, shortfall: 0, reachable: 3, afterRefillShortfall: 1 };
  assert.match(flightAirDetails(covered), /Breathing mix · 1 short if life support refills/);
  const enough = { ...covered, reachable: 4, afterRefillShortfall: 0 };
  assert.match(flightAirDetails(enough), /Breathing mix · in reach[\s\S]*enough remains for the flight/);
  const paid = { ...enough, remaining: 0, committed: 9 };
  assert.match(flightAirDetails(paid), /Breathing mix · loading/);
  const aboard = flightAirDetails({ ...paid, aboard: 11, committed: 0 });
  assert.match(aboard, /Breathing mix · aboard/);
  assert.doesNotMatch(aboard, /If life support refills/);
});
