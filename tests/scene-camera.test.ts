import assert from "node:assert/strict";
import { test } from "node:test";
import { createCameraController, framingDistance } from "@/lib/scene-camera";

function controller() {
  const events: string[] = [];
  const canvas = new EventTarget();
  const camera = { x: 0, y: 0, z: 0 };
  const positions = new Map([
    ["main camera", camera],
    ["Jupiter group", { x: 590, y: 0, z: -870 }],
    ["Europa", { x: -280, y: 2, z: 165 }],
    ["Venus", { x: 110, y: 4, z: -170 }],
    ["Uranus", { x: -210, y: -8, z: 310 }],
  ]);
  const transitionState = { settled: false };
  const targets: number[][] = [];
  const orbitControls = {
    object: { transitionState, zoom: 1 },
    setTarget: (...xyz: number[]) => targets.push(xyz),
  };
  const { apply } = createCameraController(
    {
      canvas,
      controls: { orbitControls },
      findObjectByName(name) {
        const position = positions.get(name);
        if (position) return { position };
      },
      emitEvent: (_, name) => events.push(name),
      emitEventReverse: (_, name) => events.push(`reverse ${name}`),
      addEventListener: () => {},
      removeEventListener: () => {},
    },
    () => events.push("navigate"),
  );
  return { apply, events, canvas, camera, orbitControls, targets };
}

test("portrait framing leaves room for moon systems on tall screens", () => {
  for (const body of ["Jupiter", "Pluto", "Venus", "Uranus"])
    assert.ok(
      framingDistance(body, 375 / 700) > framingDistance(body, 700 / 375),
    );
  assert.equal(framingDistance("Europa", 375 / 700), 100);
});

test("close-ups wait for transitions, recover from drift and respect manual rotation", (t) => {
  const { apply, events, canvas, camera, orbitControls, targets } =
    controller();
  let next: FrameRequestCallback | undefined;
  const browser = Object.assign(new EventTarget(), {
    innerWidth: 600,
    innerHeight: 380,
    requestAnimationFrame(fn: FrameRequestCallback) {
      next = fn;
      return 1;
    },
    cancelAnimationFrame() {
      next = undefined;
    },
  });
  Object.defineProperty(globalThis, "window", {
    value: browser,
    configurable: true,
  });
  t.after(() => {
    Reflect.deleteProperty(globalThis, "window");
  });
  function step(count = 1) {
    for (let i = 0; i < count; i++) {
      const frame = next;
      assert.ok(frame);
      next = undefined;
      frame(performance.now());
    }
  }

  const missing = apply({ name: "show_moons", moons: ["Io"] });
  assert.equal(next, undefined);
  missing();
  const cancel = apply({ name: "show_moons", moons: ["Europa"] });
  step(6);
  assert.deepEqual(targets, []);
  orbitControls.object.transitionState.settled = true;
  step();
  assert.deepEqual(targets, [[310, 2, -705]]);
  assert.deepEqual(camera, { x: 224, y: 4, z: -655 });
  camera.x = 0;
  step();
  assert.equal(camera.x, 224);
  step(2);
  assert.equal(next, undefined);
  orbitControls.object.zoom = 2;
  browser.dispatchEvent(new Event("resize"));
  step();
  assert.equal(camera.x, 138);
  canvas.dispatchEvent(Object.assign(new Event("pointermove"), { buttons: 1 }));
  camera.x = 315;
  browser.innerWidth++;
  browser.dispatchEvent(new Event("resize"));
  assert.equal(next, undefined);
  assert.equal(camera.x, 315);
  cancel();
  canvas.dispatchEvent(new Event("wheel"));
  assert.deepEqual(events, ["Io", "Europa", "navigate"]);
});

test("Venus and Uranus focus use the app camera without native camera states", (t) => {
  const { apply, events, orbitControls, targets } = controller();
  let next: FrameRequestCallback | undefined;
  const browser = Object.assign(new EventTarget(), {
    innerWidth: 800,
    innerHeight: 600,
    requestAnimationFrame(fn: FrameRequestCallback) {
      next = fn;
      return 1;
    },
    cancelAnimationFrame() {
      next = undefined;
    },
  });
  Object.defineProperty(globalThis, "window", {
    value: browser,
    configurable: true,
  });
  t.after(() => {
    Reflect.deleteProperty(globalThis, "window");
  });
  orbitControls.object.transitionState.settled = true;
  for (const planet of ["Venus", "Uranus"] as const) {
    const cancel = apply({ name: "focus_planet", planet });
    assert.ok(next, `Expected app-controlled focus for ${planet}`);
    next(performance.now());
    cancel();
  }
  assert.deepEqual(targets, [
    [110, 4, -170],
    [-210, -8, 310],
  ]);
  assert.deepEqual(events, []);
});

test("every orbit trip restores the main camera before changing its subject", () => {
  const { events, apply } = controller();
  for (const camera of [
    { name: "main_camera" },
    { name: "focus_planet", planet: "Mars" },
    { name: "get_iss_position" },
    { name: "reset_camera" },
  ] as const) {
    apply({ name: "show_orbit" })();
    apply({ name: "show_orbit" })();
    apply(camera)();
  }
  assert.deepEqual(events, [
    "trigger_camera_high_level",
    "trigger_camera_main",
    "reverse trigger_camera_high_level",
    "reverse trigger_camera_main",
    "Mars",
    "trigger_camera_high_level",
    "trigger_camera_main",
    "ISS",
    "reverse trigger_camera_high_level",
    "reverse trigger_camera_main",
    "trigger_reset",
  ]);
});

test("a cancelled reveal resumes without spawning duplicate moons or refocusing a single moon's parent", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { events, apply } = controller();
  const group = {
    name: "show_moons" as const,
    moons: ["Io", "Europa", "Ganymede", "Callisto"],
  };
  const cancel = apply(group);
  t.mock.timers.tick(100);
  cancel();
  apply({ name: "reset_camera" })();
  t.mock.timers.tick(500);
  assert.deepEqual(events, ["Jupiter", "Io", "Europa", "trigger_reset"]);
  const done = apply(group);
  t.mock.timers.tick(100);
  done();
  apply({ name: "show_moons", moons: ["Io"] })();
  assert.deepEqual(events.slice(4), ["Jupiter", "Ganymede", "Callisto"]);
});
