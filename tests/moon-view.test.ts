import assert from "node:assert/strict";
import { test } from "node:test";
import { JUPITER_MOONS, PLUTO_MOONS } from "@/lib/constants";
import { focusJupiterMoon, moonView } from "@/lib/moon-view";
import type { SceneAction } from "@/lib/realtime-tools";

const show = (...moons: string[]): SceneAction => ({
  name: "show_moons",
  moons,
});

test("a moon request frames its parent without a separate planet call", () => {
  assert.deepEqual(moonView([show(...JUPITER_MOONS)]), {
    planet: "Jupiter",
    moons: ["Io", "Europa", "Ganymede", "Callisto"],
  });
  assert.deepEqual(moonView([show(...PLUTO_MOONS)]), {
    planet: "Pluto",
    moons: PLUTO_MOONS,
  });
  assert.equal(moonView([{ name: "show_orbit" }]), undefined);
  assert.equal(moonView([show("Io", "Charon")])?.planet, undefined);
});

test("parallel requests for the same system create one view regardless of parent call order", () => {
  const parent: SceneAction = { name: "focus_planet", planet: "Jupiter" };
  const calls = [show("Io", "Europa"), show("Europa", "Ganymede", "Callisto")];
  for (const actions of [
    [parent, ...calls],
    [...calls, parent],
  ]) {
    assert.deepEqual(moonView(actions), {
      planet: "Jupiter",
      moons: JUPITER_MOONS,
    });
  }
});

test("a close-up waits for a moving camera and updates its orbit pivot", (t) => {
  const originalFrame = Object.getOwnPropertyDescriptor(
    globalThis,
    "requestAnimationFrame",
  );
  let frame: FrameRequestCallback | undefined;
  Object.defineProperty(globalThis, "requestAnimationFrame", {
    value: (callback: FrameRequestCallback) => {
      frame = callback;
      return 1;
    },
    configurable: true,
  });
  t.after(() => {
    if (originalFrame)
      Object.defineProperty(globalThis, "requestAnimationFrame", originalFrame);
    else Reflect.deleteProperty(globalThis, "requestAnimationFrame");
  });
  const camera = { position: { x: 0, y: 0, z: 0 } };
  const objects = new Map([
    ["main camera", camera],
    ["Jupiter group", { position: { x: 590, y: 0, z: -870 } }],
    ["Europa", { position: { x: -280, y: 2, z: 165 } }],
  ]);
  const orbit = {
    target: { x: 0, y: 0, z: 0 },
    setTarget(x: number, y: number, z: number) {
      this.target = { x, y, z };
    },
  };
  const scene = {
    findObjectByName: (name: string) => objects.get(name),
    controls: { orbitControls: orbit },
  };
  assert.equal(focusJupiterMoon(scene, "Io"), undefined);
  assert.equal(
    focusJupiterMoon({ ...scene, controls: undefined }, "Europa"),
    undefined,
  );
  assert.ok(focusJupiterMoon(scene, "Europa"));
  camera.position.x = 80;
  frame?.(0);
  camera.position.x = 100;
  frame?.(1000);
  assert.equal(camera.position.x, 100);
  frame?.(1100);
  frame?.(1200);
  assert.equal(camera.position.x, 100);
  frame?.(1300);
  assert.deepEqual(orbit.target, { x: 310, y: 2, z: -705 });
  assert.deepEqual(camera.position, { x: 224, y: 4, z: -655 });
});
