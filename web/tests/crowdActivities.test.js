import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CAST, Performer, ROWS, audience, inHall, seats } from '../src/features/crowd/activities.js';
import { EDGES, NODES, toLocal } from '../src/features/crowd/routes.js';
import { buildClips } from '../src/world/characters/poses.js';
import { PoseBank } from '../src/world/characters/poseBank.js';
import { fixWave } from '../src/shared/waveClip.js';
import { loadRig } from './helpers/rig.js';

test('khu nào cũng có bot có việc riêng, không ai ngồi hay đứng chồng lên nhau', () => {
  assert.deepEqual([...new Set(CAST.map((c) => c.zone))].sort(), ['floor2', 'floor3', 'ground', 'hall']);
  assert.ok(CAST.some((c) => c.zone === 'hall' && c.label === 'tự học'));
  const people = CAST.map((spec) => new Performer(spec, () => 0.5));
  people.forEach((a, i) => people.slice(i + 1).forEach((b) => {
    if (a.zone === b.zone) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 0.45, `${a.label} – ${b.label}`);
  }));
});

test('người đứng làm việc riêng không chắn đường bot đi lại', () => {
  for (const spec of CAST.filter((c) => c.zone !== 'hall')) {
    for (const [a, b] of EDGES.filter(([from]) => NODES[from].zone === spec.zone)) {
      const p = toLocal(NODES[a].d, NODES[a].a), q = toLocal(NODES[b].d, NODES[b].a);
      const t = Math.max(0, Math.min(1, ((spec.x - p.x) * (q.x - p.x) + (spec.z - p.z) * (q.z - p.z)) / ((q.x - p.x) ** 2 + (q.z - p.z) ** 2)));
      const gap = Math.hypot(spec.x - p.x - t * (q.x - p.x), spec.z - p.z - t * (q.z - p.z));
      assert.ok(gap > 0.95, `${spec.zone} ${spec.label} cách ${a}–${b} ${gap.toFixed(2)} m`);
    }
  }
});

test('ghế giảng đường: mỗi dãy có ghế, cách nhau khoảng nửa mét, quay về bục', () => {
  for (let row = 0; row < ROWS; row++) for (const block of ['E', 'M', 'W']) {
    const list = seats(row, block);
    assert.ok(list.length >= 1);
    const gap = list.length > 1 ? Math.hypot(list[0].x - list[1].x, list[0].z - list[1].z) : 0.6;
    assert.ok(gap > 0.5 && gap < 0.85, `hàng ${row} ${block}: ${gap.toFixed(2)} m`);
    for (const s of list) assert.ok(Math.cos(s.heading) > 0.8 && inHall(s));
  }
});

test('người ngồi thêm: đủ số, mỗi người một ghế trống, không quá số ghế', () => {
  const people = [...CAST.filter((c) => c.seated), ...audience(60)];
  assert.equal(audience(60).length, 60);
  people.forEach((a, i) => people.slice(i + 1).forEach((b) => assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 0.45)));
  assert.ok(audience(60).some((p) => p.label === 'tự học'));
  assert.ok(audience(1000).length < 1000);
});

test('inHall: hành lang, sảnh thang máy, tầng dưới không tính là trong giảng đường', () => {
  assert.equal(inHall({ x: 2.7, y: 9.7, z: 10.6 }), false);       // hành lang ngay ngoài cửa đông
  for (const p of [{ x: 5.28, y: 9.7, z: 10.95 }, { x: -4.3, y: 9.7, z: 12.2 }, { x: -3, y: 6.1, z: 3 }, { x: 0, y: 1.6, z: -40 }]) assert.equal(inHall(p), false);
  assert.ok(inHall({ x: -3.2, y: 13.8, z: -5.3 }));
});

test('người có việc riêng thay phiên động tác; giảng viên đi lại trên bục; người ngồi chỉ chào khi được vẫy', () => {
  let n = 0;
  const random = () => { n = (n * 16807 + 11) % 2147483647; return n / 2147483647; };
  const teacher = new Performer(CAST[0], random);
  const clips = new Set(), xs = [];
  for (let i = 0; i < 4000; i++) { teacher.update(0.05); clips.add(teacher.clip); xs.push(teacher.x); }
  assert.deepEqual([...clips].sort(), ['Talk', 'Teach', 'Walk']);
  assert.ok(Math.max(...xs) - Math.min(...xs) > 2);

  const student = new Performer(CAST.find((c) => c.seated), random);
  const player = { x: student.x + 1, y: student.y, z: student.z };
  student.update(0.05, [], player);
  assert.equal(student.state, 'act');
  student.answer(player);
  assert.equal(student.clip, 'SitWave');
  for (let i = 0; i < 45; i++) student.update(0.05, [], player);
  assert.equal(student.state, 'act');
});

for (const file of ['HUST_Character.glb', 'HUST_Female_Character.glb']) {
  test(`${file}: ngồi đúng ghế, tay trên mặt bàn, chân chạm sàn, động tác lặp không giật`, () => {
    const { root, clips } = loadRig(file);
    const all = buildClips(clips.map((c) => (c.name === 'Wave' ? fixWave(c) : c)), root);
    const names = new Set(all.map((c) => c.name));
    for (const spec of CAST) for (const name of spec.clips) assert.ok(names.has(name), name);
    const at = (name) => root.getObjectByName(name).getWorldPosition(new THREE.Vector3());
    for (const clip of all.filter((c) => /^Sit|Talk|Teach|Phone|Look|Call|Read/.test(c.name))) {
      const mixer = new THREE.AnimationMixer(root);
      mixer.clipAction(clip).play();
      const pose = (time) => { mixer.setTime(time); root.updateMatrixWorld(true); return [at('HandR'), at('HandL'), at('Head')]; };
      const first = pose(0), last = pose(clip.duration - 1e-4);
      if (clip.name !== 'SitWave') first.forEach((p, i) => assert.ok(p.distanceTo(last[i]) < 0.02, `${clip.name} giật ở chỗ lặp`));
      for (let t = 0; t < clip.duration; t += 0.1) {
        const hands = pose(t);
        for (const p of hands) assert.ok([p.x, p.y, p.z].every(Number.isFinite));
        if (!clip.name.startsWith('Sit')) continue;
        assert.ok(Math.abs(at('Hips').y - 0.56) < 0.01, `${clip.name} hông ${at('Hips').y}`);
        for (const foot of ['FootL', 'FootR']) assert.ok(Math.abs(at(foot).y - 0.115) < 0.03, `${clip.name} cổ chân ${at(foot).y}`);
        for (const p of hands.slice(0, 2)) assert.ok(p.y > 0.76 || p.z < 0.25, `${clip.name} tay chìm vào bàn`);
      }
      mixer.stopAllAction();
      mixer.uncacheRoot(root);
    }
  });
}

test('PoseBank: tư thế tính sẵn trùng với AnimationMixer, chuyển động tác thì trộn dần', () => {
  const { root, clips } = loadRig('HUST_Character.glb');
  const bones = ['Hips', 'Head', 'HandR', 'FootL'].map((name) => root.getObjectByName(name));
  const bank = new PoseBank(root, bones, bones.map(() => new THREE.Matrix4()), buildClips(clips, root));
  const out = new Float32Array(bank.size), at = (i) => new THREE.Vector3(out[i * 12 + 3], out[i * 12 + 7], out[i * 12 + 11]);
  const mixer = new THREE.AnimationMixer(root);
  for (const name of ['Walk', 'SitType', 'Talk']) {
    const baked = bank.get(name);
    const action = mixer.clipAction(clips.find((c) => c.name === name) ?? bank.clips.get(name)).play();
    for (let t = 0; t < baked.duration; t += 0.07) {
      mixer.setTime(t);
      root.updateMatrixWorld(true);
      bank.sample(out, 0, baked, t + baked.duration * 3);
      bones.forEach((bone, i) => assert.ok(at(i).distanceTo(bone.getWorldPosition(new THREE.Vector3())) < 0.006, `${name} ${bone.name} ${t.toFixed(2)}`));
    }
    action.stop();
  }
  bank.sample(out, 0, bank.get('Idle'), 0);
  const from = at(2);
  bank.sample(out, 0, bank.get('SitType'), 0);
  const to = at(2);
  bank.sample(out, 0, bank.get('Idle'), 0);
  bank.sample(out, 0, bank.get('SitType'), 0, 0.5);
  assert.ok(at(2).distanceTo(from.lerp(to, 0.5)) < 1e-4);
  assert.equal(bank.get('không có'), bank.get('Idle'));
});
