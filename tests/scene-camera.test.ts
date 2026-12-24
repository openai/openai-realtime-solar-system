import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createCameraController,
  frameObject,
  framingDistance,
} from "@/lib/scene-camera";

test("portrait framing leaves room for the moon systems and accounts for tall screens", () => {
  for (const body of ["Jupiter", "Pluto", "Venus", "Uranus"]) {
    assert.ok(
      framingDistance(body, 375 / 700) > framingDistance(body, 700 / 375),
    );
  }
  assert.equal(framingDistance("Europa", 375 / 700), 100);
});

test("a close-up waits for stationary transitions, checks final placement and stops on cancellation", (t) => {
  const browser = Object.assign(new EventTarget(), {
    innerWidth: 600,
    innerHeight: 380,
  });
  let next: FrameRequestCallback | undefined;
  const globals = {
    window: browser,
    requestAnimationFrame: (fn: FrameRequestCallback) => {
      next = fn;
      return 1;
    },
    cancelAnimationFrame: () => {
      next = undefined;
    },
  };
  for (const [key, value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, key, original);
      else Reflect.deleteProperty(globalThis, key);
    });
  }
  function step() {
    const frame = next;
    assert.ok(frame);
    next = undefined;
    frame(performance.now());
  }

  const position = { x: 0, y: 0, z: 0 };
  const positions = new Map([
    ["main camera", position],
    ["Jupiter group", { x: 590, y: 0, z: -870 }],
    ["Europa", { x: -280, y: 2, z: 165 }],
  ]);
  const transitionState = { settled: false };
  const orbitControls = {
    object: { transitionState, zoom: 1 },
    setTarget: t.mock.fn(),
  };
  const scene = {
    findObjectByName(name: string) {
      const pos = positions.get(name);
      if (pos) return { position: pos };
    },
    controls: { orbitControls },
  };
  assert.equal(frameObject(scene, "Io"), undefined);
  const canvas = new EventTarget();
  const onNavigation = t.mock.fn();
  const controller = createCameraController(
    {
      ...scene,
      canvas,
      addEventListener: () => {},
      removeEventListener: () => {},
      emitEvent: () => {},
      emitEventReverse: () => {},
    },
    onNavigation,
  );
  const cancel = controller.apply({ name: "show_moons", moons: ["Europa"] });
  for (let i = 0; i < 6; i++) step();
  assert.equal(orbitControls.setTarget.mock.callCount(), 0);
  transitionState.settled = true;
  step();
  assert.deepEqual(
    orbitControls.setTarget.mock.calls[0].arguments,
    [310, 2, -705],
  );
  assert.deepEqual(position, { x: 224, y: 4, z: -655 });
  position.x = 0;
  step();
  assert.equal(position.x, 224);
  step();
  step();
  assert.equal(next, undefined);
  orbitControls.object.zoom = 2;
  browser.dispatchEvent(new Event("resize"));
  step();
  assert.equal(position.x, 138);
  // A drag takes ownership of the pose, including after a one-pixel resize.
  canvas.dispatchEvent(Object.assign(new Event("pointermove"), { buttons: 1 }));
  assert.equal(onNavigation.mock.callCount(), 1);
  position.x = 315;
  browser.innerWidth++;
  browser.dispatchEvent(new Event("resize"));
  assert.equal(next, undefined);
  assert.equal(position.x, 315);
  cancel();
  canvas.dispatchEvent(new Event("wheel"));
  assert.equal(onNavigation.mock.callCount(), 1);
});

function controller() {
  const events: string[] = [];
  const canvas = new EventTarget();
  const camera = createCameraController(
    {
      canvas,
      findObjectByName: () => undefined,
      emitEvent: (_, name) => events.push(name),
      emitEventReverse: (_, name) => events.push(`reverse ${name}`),
      addEventListener: () => {},
      removeEventListener: () => {},
    },
    () => {},
  );
  return { events, ...camera };
}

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
  apply({ name: "show_moons", moons: ["Europa"] })();
  assert.deepEqual(events.slice(4), ["Jupiter", "Ganymede", "Callisto"]);
});
