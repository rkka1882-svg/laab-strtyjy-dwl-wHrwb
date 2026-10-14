import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cameraLimits, clampCamera, zoomCamera } from '../../components/game/mapCamera';

test('zoom keeps the map point under the focal position, including after a long pan', () => {
  const x = -1400, y = -650, z = 4;
  const next = zoomCamera(x, y, z, 1.6, 400, 180, 900, 420);
  assert.ok(Math.abs((400 - x) / z - (400 - next.x) / next.zoom) < 0.000001);
  assert.ok(Math.abs((180 - y) / z - (180 - next.y) / next.zoom) < 0.000001);
  const back = zoomCamera(next.x, next.y, next.zoom, 1 / 1.6, 400, 180, 900, 420);
  assert.ok(Math.abs(back.x - x) < 0.000001);
  assert.ok(Math.abs(back.y - y) < 0.000001);
});

test('continuous pans cross the whole world without a viewBox reset or changing zoom', () => {
  let x = 0, y = 0;
  for (let step = 0; step < 1000; step++) {
    const next = clampCamera(x - 3, y - 0.5, 5, 900, 420);
    x = next.x; y = next.y;
  }
  assert.equal(x, -3000);
  assert.equal(y, -500);
  // Screen-to-map picking is the exact inverse of the rendered transform.
  const mapX = 800, mapY = 240;
  const screenX = x + mapX * 900 / 1000 * 5;
  const screenY = y + mapY * 900 / 1000 * 5;
  assert.equal((screenX - x) / 5 * 1000 / 900, mapX);
  assert.equal((screenY - y) / 5 * 1000 / 900, mapY);
});

test('inertia bounds are ordered at all zoom levels and screen orientations', () => {
  for (const [width, height] of [[900, 420], [402, 874], [1440, 900]]) {
    for (const zoom of [1, 1.6, 5, 1000 / 60]) {
      const limits = cameraLimits(zoom, width, height);
      assert.ok(limits.minX <= limits.maxX);
      assert.ok(limits.minY <= limits.maxY);
      const camera = clampCamera(-1e6, 1e6, zoom, width, height);
      assert.equal(camera.x, limits.minX);
      assert.equal(camera.y, limits.maxY);
    }
  }
});

test('zoom limits cannot leave the full-world or close-up bounds', () => {
  assert.equal(zoomCamera(0, 0, 1, 0.01, 450, 210, 900, 420).zoom, 1);
  assert.equal(zoomCamera(0, 0, 10, 100, 450, 210, 900, 420).zoom, 1000 / 60);
});
