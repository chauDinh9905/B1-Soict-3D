import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { fixWave } from '../src/shared/waveClip.js';
import { Walker } from '../src/features/crowd/routes.js';
import { loadRig } from './helpers/rig.js';

for (const file of ['HUST_Character.glb', 'HUST_Female_Character.glb']) {
  test(`${file}: vẫy tay ở phía trước, ngang đầu, rồi về tư thế đứng yên`, () => {
    const { root, clips } = loadRig(file);
    const clip = clips.find((c) => c.name === 'Wave');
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
