import type { Application, SPEObject, SplineEvent } from "@splinetool/runtime";
import { JUPITER_MOONS, PLANETS } from "@/lib/constants";
import { moonView } from "@/lib/moon-view";
import type { SceneView } from "@/lib/scene-view";

type Scene = {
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

// Distances in the hosted scene at unit zoom. For each moon system leave
// room for the nearest moon's depth and the full width of the labels at
// the main camera's 44 degree vertical field of view.
export function framingDistance(name: string, aspect: number) {
  switch (name) {
    case "Jupiter":
      return Math.max(690, 115 + 830 / aspect);
    case "Pluto":
      return Math.max(93, 38 + 55 / aspect);
    case "Venus":
      return 180 * Math.max(1, 1 / aspect);
    case "Uranus":
      return 210 * Math.max(1, 1 / aspect);
    default:
      return 100 * Math.max(1, 0.45 / aspect);
  }
}

// The main camera has no usable states for Venus, Uranus or individual
// Galilean moons. Its built-in planet states also crop moons on phones.
export function frameObject(scene: Scene, name: string) {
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
    if (frame !== undefined) cancelAnimationFrame(frame);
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
      if (performance.now() < deadline) frame = requestAnimationFrame(place);
    };
    frame = requestAnimationFrame(place);
  };
  fit();
  window.addEventListener("resize", fit);
  return () => {
    if (frame !== undefined) cancelAnimationFrame(frame);
    window.removeEventListener("resize", fit);
  };
}

// State here belongs to a single loaded Spline application. The scene keeps
// moon copies and camera switch states even when the user disconnects.
export function createCameraController(
  scene: Pick<
    Application,
    | "emitEvent"
    | "emitEventReverse"
    | "addEventListener"
    | "removeEventListener"
  > &
    Scene & { canvas: EventTarget },
  onNavigation: () => void,
) {
  const shown = new Set<string>();
  let overhead = false;
  let reverse = false;

  function selectCamera(next: boolean) {
    if (overhead === next) return;
    const name = next ? "trigger_camera_high_level" : "trigger_camera_main";
    // Each switch is a two-state Spline interaction. Replaying just the
    // forward event after one round trip silently leaves the old camera on.
    if (reverse) scene.emitEventReverse("mouseDown", name);
    else scene.emitEvent("mouseDown", name);
    overhead = next;
    if (!overhead) reverse = !reverse;
  }

  function apply(camera: SceneView["camera"]) {
    let cancelFrame: (() => void) | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function cancel() {
      cancelFrame?.();
      clearTimeout(timer);
    }
    function planet(name: string, clicked = false) {
      if (name === "Venus" || name === "Uranus") {
        cancelFrame = frameObject(scene, name);
      } else if (!clicked) scene.emitEvent("mouseDown", name);
    }
    function reveal(moons: string[]) {
      const moon = moons.shift();
      if (!moon) return;
      scene.emitEvent("mouseDown", moon);
      shown.add(moon);
      if (moons.length) timer = setTimeout(() => reveal(moons), 100);
    }

    selectCamera(camera?.name === "show_orbit");
    switch (camera?.name) {
      case "reset_camera":
        scene.emitEvent("mouseDown", "trigger_reset");
        break;
      case "focus_planet":
        planet(camera.planet);
        break;
      case "get_iss_position":
        scene.emitEvent("mouseDown", "ISS");
        break;
      case "show_moons": {
        const system = moonView([camera])?.planet;
        if (!system) break;
        const single = system === "Jupiter" && camera.moons.length === 1;
        if (!single) scene.emitEvent("mouseDown", system);
        reveal(camera.moons.filter((name) => !shown.has(name)));
        cancelFrame = frameObject(scene, single ? camera.moons[0] : system);
        break;
      }
    }

    // Native clicks already run the scene's planet animation. Apply the
    // missing states here and retire any earlier resize or reveal callbacks.
    const onClick = ({ target: { name } }: SplineEvent) => {
      if (!PLANETS.includes(name) && name !== "ISS") return;
      cancel();
      onNavigation();
      selectCamera(false);
      planet(name, true);
    };
    // Once the user takes control, a resize must not reapply the initial
    // pose. Keep revealing any remaining moons while the user rotates.
    function takeControl() {
      cancelFrame?.();
      cancelFrame = undefined;
      onNavigation();
    }
    function onDrag(event: Event) {
      if ((event as PointerEvent).buttons) takeControl();
    }
    scene.canvas.addEventListener("pointermove", onDrag);
    scene.canvas.addEventListener("wheel", takeControl);
    scene.addEventListener("mouseDown", onClick);
    return () => {
      scene.canvas.removeEventListener("pointermove", onDrag);
      scene.canvas.removeEventListener("wheel", takeControl);
      scene.removeEventListener("mouseDown", onClick);
      cancel();
    };
  }
  return { apply };
}
