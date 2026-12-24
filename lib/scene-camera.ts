import type { Application, SPEObject, SplineEvent } from "@splinetool/runtime";
import { JUPITER_MOONS, PLANETS } from "@/lib/constants";
import { moonSystem, type SceneView } from "@/lib/scene-view";

// Spline leaves controls untyped. Keep the scene-specific surface here.
type Scene = {
  canvas: EventTarget;
  emitEvent: Application["emitEvent"];
  emitEventReverse: Application["emitEventReverse"];
  addEventListener: Application["addEventListener"];
  removeEventListener: Application["removeEventListener"];
  findObjectByName(name: string): Pick<SPEObject, "position"> | undefined;
  controls?: {
    orbitControls?: {
      object?: {
        name?: string;
        zoom?: number;
        transitionState?: { settled: boolean };
      };
      setTarget(x: number, y: number, z: number): void;
    };
  };
};

// Unit-zoom distances include moon depth and labels at the scene's 44° field of view.
export function framingDistance(name: string, aspect: number) {
  if (name === "Jupiter") return Math.max(690, 115 + 830 / aspect);
  if (name === "Pluto") return Math.max(93, 38 + 55 / aspect);
  if (name === "Venus") return 180 * Math.max(1, 1 / aspect);
  if (name === "Uranus") return 210 * Math.max(1, 1 / aspect);
  return 100 * Math.max(1, 0.45 / aspect);
}

function frameObject(scene: Scene, name: string) {
  const local = scene.findObjectByName(name)?.position;
  const position = scene.findObjectByName("main camera")?.position;
  const parent = JUPITER_MOONS.includes(name) ? "Jupiter" : name;
  const grouped = parent === "Jupiter" || parent === "Pluto";
  const group = grouped
    ? scene.findObjectByName(`${parent} group`)?.position
    : undefined;
  if (!local || !position || (grouped && !group)) return;

  // Both groups in this scene are unrotated. Orbit controls use world space.
  const x = local.x + (group?.x ?? 0);
  const y = local.y + (group?.y ?? 0);
  const z = local.z + (group?.z ?? 0);
  const angle = name === "Pluto" ? [-0.626, -0.022, 0.78] : [-0.86, 0.02, 0.5];
  let frame: number | undefined;
  const fit = () => {
    if (frame !== undefined) window.cancelAnimationFrame(frame);
    const deadline = performance.now() + 15_000;
    let verifiedFrames = 0;
    const place = () => {
      const orbit = scene.controls?.orbitControls;
      if (!orbit || typeof orbit.setTarget !== "function") return;
      // A native transition can own a stationary camera for several seconds.
      // Recheck after placement in case Spline starts it on the next frame.
      if (
        orbit.object?.name !== "high level camera" &&
        orbit.object?.transitionState?.settled !== false
      ) {
        const aspect =
          Math.max(window.innerWidth, 1) / Math.max(window.innerHeight, 1);
        const distance =
          framingDistance(name, aspect) * (orbit.object?.zoom ?? 1);
        const px = x + angle[0] * distance;
        const py = y + angle[1] * distance;
        const pz = z + angle[2] * distance;
        if (
          verifiedFrames &&
          Math.hypot(position.x - px, position.y - py, position.z - pz) < 0.01
        ) {
          if (++verifiedFrames >= 3) return;
        } else {
          orbit.setTarget(x, y, z);
          Object.assign(position, { x: px, y: py, z: pz });
          verifiedFrames = 1;
        }
      }
      if (performance.now() < deadline)
        frame = window.requestAnimationFrame(place);
    };
    frame = window.requestAnimationFrame(place);
  };
  fit();
  window.addEventListener("resize", fit);
  return () => {
    if (frame !== undefined) window.cancelAnimationFrame(frame);
    window.removeEventListener("resize", fit);
  };
}

// Spline retains moon copies and camera switch states across calls.
export function createCameraController(scene: Scene, onNavigation: () => void) {
  const shown = new Set<string>();
  const emit = (name: string) => scene.emitEvent("mouseDown", name);
  let overhead = false;
  let reverse = false;

  function selectCamera(next: boolean) {
    if (overhead === next) return;
    const name = next ? "trigger_camera_high_level" : "trigger_camera_main";
    // Each switch toggles between two Spline states on successive trips.
    if (reverse) scene.emitEventReverse("mouseDown", name);
    else emit(name);
    overhead = next;
    if (!overhead) reverse = !reverse;
  }

  function apply(camera: SceneView["camera"]) {
    let cancelFrame: (() => void) | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function reveal(moons: string[]) {
      const moon = moons.shift();
      if (!moon) return;
      emit(moon);
      shown.add(moon);
      if (moons.length) timer = setTimeout(() => reveal(moons), 100);
    }
    function planet(name: string, clicked = false) {
      // Only these planets lack native camera states.
      if (name === "Venus" || name === "Uranus")
        cancelFrame = frameObject(scene, name);
      else if (!clicked) emit(name);
    }

    selectCamera(camera?.name === "show_orbit");
    if (camera?.name === "reset_camera") emit("trigger_reset");
    if (camera?.name === "get_iss_position") emit("ISS");
    if (camera?.name === "focus_planet") planet(camera.planet);
    if (camera?.name === "show_moons") {
      const system = moonSystem(camera.moons);
      if (system) {
        const single = system === "Jupiter" && camera.moons.length === 1;
        if (!single) emit(system);
        reveal(camera.moons.filter((name) => !shown.has(name)));
        cancelFrame = frameObject(scene, single ? camera.moons[0] : system);
      }
    }

    // Manual rotation or zoom retires automatic fitting, but moons keep appearing.
    function takeControl() {
      cancelFrame?.();
      cancelFrame = undefined;
      onNavigation();
    }
    function onDrag(event: Event) {
      if ("buttons" in event && event.buttons) takeControl();
    }
    function onClick({ target: { name } }: SplineEvent) {
      if (!PLANETS.includes(name) && name !== "ISS") return;
      takeControl();
      clearTimeout(timer);
      selectCamera(false);
      planet(name, true);
    }
    scene.canvas.addEventListener("pointermove", onDrag);
    scene.canvas.addEventListener("wheel", takeControl);
    scene.addEventListener("mouseDown", onClick);
    return () => {
      scene.canvas.removeEventListener("pointermove", onDrag);
      scene.canvas.removeEventListener("wheel", takeControl);
      scene.removeEventListener("mouseDown", onClick);
      clearTimeout(timer);
      cancelFrame?.();
    };
  }
  return { apply };
}
