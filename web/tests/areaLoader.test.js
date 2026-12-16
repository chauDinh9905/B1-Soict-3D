import test from 'node:test';
import assert from 'node:assert/strict';
import { AreaLoader } from '../src/world/AreaLoader.js';
import { Group } from 'three';

test('ensureGroup starts requested area first and loads every group member once', async () => {
  const previous = globalThis.matchMedia;
  globalThis.matchMedia = () => ({ matches: false });
  const calls = [], events = [];
  const ids = ['sanh', 'lophoc', 'giangduong'];
  const building = { id: 'b1', interiors: {}, data: { interiors: ids.map((id) => ({ id })) },
    loadInterior: async (_, def) => {
      calls.push(def.id);
      return (building.interiors[def.id] = { def });
    } };
  const world = { assets: { cache: new Map() }, bus: { on: () => () => {}, emit: (name) => events.push(name) } };
  const loader = new AreaLoader({ world, building, manifest: { areas: ids.map((id) =>
    ({ id, kind: 'interior', loadGroup: ids, model: `${id}.glb`, hash: 'test', portals: [] })) } });
  try {
    await loader.ensureGroup('lophoc');
    await loader.ensureGroup('sanh');
    assert.deepEqual(calls, ['lophoc', 'sanh', 'giangduong']);
    assert.equal(events.filter((name) => name === 'area:groupReady').length, 1);
  } finally {
    clearInterval(loader.timer);
    globalThis.matchMedia = previous;
  }
});

test('mobile eviction removes every member of the loaded group', () => {
  const previous = globalThis.matchMedia;
  globalThis.matchMedia = () => ({ matches: true });
  const ids = ['sanh', 'lophoc', 'giangduong'];
  const events = [];
  const building = { id: 'b1', interiors: Object.fromEntries(ids.map((id) => [id, { root: new Group() }])),
    colliders: [], cameras: {}, poiAnchors: {} };
  const world = { assets: { cache: new Map() }, bus: { on: () => () => {}, emit: (name) => events.push(name) } };
  const loader = new AreaLoader({ world, building, manifest: { areas: ids.map((id) =>
    ({ id, kind: 'interior', loadGroup: ids, model: `${id}.glb`, hash: 'test', cameras: [] })) } });
  try {
    loader.readyGroups.add(ids.join('|'));
    loader.unloadGroup();
    assert.deepEqual(Object.keys(building.interiors), []);
    assert.equal(events.filter((name) => name === 'area:unloaded').length, 3);
    assert.equal(loader.readyGroups.size, 0);
  } finally {
    clearInterval(loader.timer);
    globalThis.matchMedia = previous;
  }
});
