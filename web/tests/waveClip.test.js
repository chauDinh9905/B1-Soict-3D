import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { fixWave } from '../src/shared/waveClip.js';
import { Walker } from '../src/features/crowd/routes.js';

/** Đọc xương và clip Wave thẳng từ glb (không cần trình duyệt để giải nén mesh). */
function loadRig(file) {
  const bytes = readFileSync(new URL(`../public/models/characters/${file}`, import.meta.url));
  const size = bytes.readUInt32LE(12);
  const gltf = JSON.parse(bytes.toString('utf8', 20, 20 + size));
  const values = (index) => {
    const a = gltf.accessors[index];
    const start = 28 + size + (gltf.bufferViews[a.bufferView].byteOffset ?? 0) + (a.byteOffset ?? 0);
    const count = a.count * { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type];
    return Float32Array.from({ length: count }, (_, i) => bytes.readFloatLE(start + i * 4));
  };
  const nodes = gltf.nodes.map((n) => {
    const o = new THREE.Object3D();
    o.name = THREE.PropertyBinding.sanitizeNodeName(n.name);
    if (n.translation) o.position.fromArray(n.translation);
    if (n.rotation) o.quaternion.fromArray(n.rotation);
    return o;
  });
  gltf.nodes.forEach((n, i) => n.children?.forEach((c) => nodes[i].add(nodes[c])));
  const root = new THREE.Group();
  gltf.scenes[0].nodes.forEach((i) => root.add(nodes[i]));
  const wave = gltf.animations.find((a) => a.name === 'Wave');
  const tracks = wave.channels.filter((c) => c.target.path === 'rotation').map((c) => new THREE.QuaternionKeyframeTrack(
    `${nodes[c.target.node].name}.quaternion`, values(wave.samplers[c.sampler].input), values(wave.samplers[c.sampler].output)));
  return { root, clip: new THREE.AnimationClip('Wave', -1, tracks) };
}

for (const file of ['HUST_Character.glb', 'HUST_Female_Character.glb']) {
  test(`${file}: vẫy tay ở phía trước, ngang đầu, rồi về tư thế đứng yên`, () => {
    const { root, clip } = loadRig(file);
    const mixer = new THREE.AnimationMixer(root);
    mixer.clipAction(fixWave(clip)).play();
    const at = (time, name) => {
      mixer.setTime(time);
      root.updateMatrixWorld(true);
      return root.getObjectByName(name).getWorldPosition(new THREE.Vector3());
    };
    const start = at(0, 'HandR');
    const xs = [];
    for (let t = 0.4; t <= 1.6; t += 0.05) {
      const hand = at(t, 'HandR');
      assert.ok(hand.z > 0.08, `tay ở trước ngực, z=${hand.z}`);
      assert.ok(hand.y > at(t, 'Head').y, 'tay cao hơn cổ');
      assert.ok(hand.x < -0.25, 'tay không đâm vào đầu');
      xs.push(hand.x);
    }
    assert.ok(Math.max(...xs) - Math.min(...xs) > 0.08, 'cẳng tay có lắc');
    assert.ok(at(1.9999, 'HandR').distanceTo(start) < 0.02);
  });
}

test('người chơi vẫy tay: bot ở gần chào lại, ở xa hoặc khác tầng thì không', () => {
  const bot = new Walker(() => 0.5);
  bot.answer({ x: bot.x + 9, y: bot.y, z: bot.z });
  assert.equal(bot.state, 'walk');
  bot.answer({ x: bot.x + 3, y: bot.y + 3.6, z: bot.z });
  assert.equal(bot.state, 'walk');
  bot.answer({ x: bot.x + 3, y: bot.y, z: bot.z });
  assert.equal(bot.state, 'greet');
});
