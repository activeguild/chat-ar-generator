// @vitest-environment node
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { dragTurn } from '../../../runtime/ar360.js';

const DEG = Math.PI / 180;

/** 画面の中央に見えていた物が、指の動き（px）のぶん見回した後に映る所（画面の右・上が正。-1〜1） */
function centerAfter(dx: number, dy: number) {
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
  const { yaw, pitch } = dragTurn(dx, dy, 60);
  camera.rotation.order = 'YXZ';
  camera.rotation.set(pitch, -yaw, 0);
  camera.updateMatrixWorld();
  return new THREE.Vector3(0, 0, -5).project(camera);
}

describe('dragTurn（指の動きを見回す角度にする。ar360-look-drag.md）', () => {
  it.each([
    ['右', 100, 0, 1, 0],
    ['左', -100, 0, -1, 0],
    ['下', 0, 100, 0, -1],
    ['上', 0, -100, 0, 1],
    ['右下', 100, 100, 1, -1],
  ])('%sへなぞると、景色も同じ向きへ動く（R1）', (_name, dx, dy, right, up) => {
    const { x, y } = centerAfter(dx, dy);
    expect(Math.abs(x) < 1e-9 ? 0 : Math.sign(x)).toBe(right);
    expect(Math.abs(y) < 1e-9 ? 0 : Math.sign(y)).toBe(up);
  });

  it('100 px で 25 度回り、下へなぞると見上げる（R1・R2）', () => {
    const { yaw, pitch } = dragTurn(100, 100, 60);
    expect(yaw / DEG).toBeCloseTo(-25);
    expect(pitch / DEG).toBeCloseTo(25);
  });

  it('2 倍に拡大していると、上下も左右も半分だけ回る（R2）', () => {
    const { yaw, pitch } = dragTurn(100, -100, 30);
    expect(yaw / DEG).toBeCloseTo(-12.5);
    expect(pitch / DEG).toBeCloseTo(-12.5);
  });
});
