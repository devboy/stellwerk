import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { SHARP } from '../darkroom/depthOfField.ts';
import { blurRadius, mount } from '../darkroom/lens.ts';
import { aspectOf, formatOf } from '../studio/formats.ts';
import { FILMS, type FilmId } from './films.ts';
import { screenFilm } from './screening.ts';
import { looks, testSet } from './testStage.ts';

const choice = (film: FilmId, format: '9:16' | '16:9' = '9:16') => ({
  film,
  size: formatOf(format).size,
  seconds: FILMS.find(({ id }) => id === film)!.seconds,
  among: null,
  of: 'desk' as const,
  soft: true,
});
type Set = Awaited<ReturnType<typeof testSet>>;

/** What a film looks like at some part of its length, stage and camera. */
function frame({ set, scene }: Set, film: FilmId, part: number): string {
  const order = choice(film),
    screening = screenFilm(set, order)!;
  screening.stage(part * order.seconds);
  scene.updateMatrixWorld();
  const { stand, lens } = screening.shot(part * order.seconds);
  return `${looks(scene)}\n${JSON.stringify([stand.eye, stand.target, lens])}`;
}

/** Runs a film from its beginning and stops it in the middle, without taking it off the stage. */
function interrupt({ set }: Set, film: FilmId, until: number): void {
  const order = choice(film),
    screening = screenFilm(set, order)!;
  for (let step = 0; step <= 12; step += 1) screening.stage((until * order.seconds * step) / 12);
}

test('whatever film was stopped before, the next film and the next photo look as they would alone', async () => {
  const set = await testSet(),
    untouched = looks(set.scene);
  const parts = [0.1, 0.5, 0.93];
  const alone = new Map(
    FILMS.map(({ id }) => [
      id,
      parts.map(part => {
        const picture = frame(set, id, part);
        set.set.enter().leave();
        return picture;
      }),
    ]),
  );
  assert.equal(looks(set.scene), untouched, 'a film that left has left no trace');
  for (const first of FILMS)
    for (const until of [0.45, 1]) {
      for (const next of FILMS)
        for (const [index, part] of parts.entries()) {
          interrupt(set, first.id, until);
          assert.equal(
            frame(set, next.id, part),
            alone.get(next.id)![index],
            `${next.id} at ${part} after ${first.id} stopped at ${until}`,
          );
        }
      interrupt(set, first.id, until);
      set.set.enter();
      set.set.enter().leave();
      assert.equal(looks(set.scene), untouched, `a photo after ${first.id} stopped at ${until}`);
    }
});

test('patching itself shows every cable again once it has left', async () => {
  const { set } = await testSet(),
    screening = screenFilm(set, choice('patching'))!;
  screening.stage(0);
  assert.deepEqual(
    [...set.scene.cables().values()].map(({ object }) => object.visible),
    [false, false, false, false],
  );
  screening.leave();
  assert.deepEqual(
    [...set.scene.cables().values()].map(({ object }) => object.visible),
    [true, true, true, true],
  );
});

test('what a film has to show sharp stays sharp at every moment, tall and wide', async () => {
  const stage = await testSet(),
    { set, scene, panels } = stage;
  for (const { id } of FILMS)
    for (const format of ['9:16', '16:9'] as const) {
      const order = choice(id, format),
        aspect = aspectOf(order.size),
        screening = screenFilm(set, order)!;
      let checked = 0;
      for (let moment = 0; moment < 20; moment += 1) {
        const second = (moment / 19) * order.seconds;
        screening.stage(second);
        scene.updateMatrixWorld();
        const { stand, lens } = screening.shot(second),
          camera = new THREE.PerspectiveCamera();
        mount(camera, stand, lens, aspect);
        // What the film names, the faceplates where they are now, and the names it has written.
        const faces = [...panels.values()].flatMap(({ object, width, height }) =>
          [
            [0.5, 0.5],
            [0, 0],
            [1, 1],
          ].map(([x, y]) => object.localToWorld(new THREE.Vector3(x! * width, -y! * height, 0))),
        );
        const names = (scene.getObjectByName('props')?.children ?? [])
          .filter(
            (mesh): mesh is THREE.Mesh =>
              mesh instanceof THREE.Mesh && mesh.geometry.type === 'PlaneGeometry' && mesh.visible,
          )
          .flatMap(mesh => {
            const at = mesh.geometry.getAttribute('position');
            return Array.from({ length: at.count }, (_, index) =>
              mesh.localToWorld(new THREE.Vector3().fromBufferAttribute(at, index)),
            );
          });
        for (const point of [...screening.sharp(second), ...faces, ...names]) {
          const seen = point.clone().project(camera);
          if (Math.abs(seen.x) > 1 || Math.abs(seen.y) > 1 || seen.z > 1) continue;
          const away = -point.clone().applyMatrix4(camera.matrixWorldInverse).z,
            blur = blurRadius(lens, away, aspect);
          checked += 1;
          assert.ok(
            blur <= SHARP * 1.02,
            `${id} ${format} at ${second.toFixed(1)} s: ${(blur / SHARP).toFixed(2)} times the limit`,
          );
        }
      }
      assert.ok(checked > 100, `${id} ${format} shows something`);
      screening.leave();
    }
});
