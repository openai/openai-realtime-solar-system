import type { SPEObject } from "@splinetool/runtime";
import { JUPITER_MOONS, PLUTO_MOONS } from "@/lib/constants";
import type { SceneAction } from "@/lib/realtime-tools";

// Parallel calls can describe one view in any order. Collect all the names
// before deciding whether to frame a single moon or its planetary system.
export function moonView(actions: SceneAction[]) {
  const moons = [
    ...new Set(
      actions.flatMap((action) =>
        action.name === "show_moons" ? action.moons : [],
      ),
    ),
  ];
  if (!moons.length) return;
  if (moons.every((name) => JUPITER_MOONS.includes(name))) {
    return { planet: "Jupiter", moons };
  }
  if (moons.every((name) => PLUTO_MOONS.includes(name))) {
    return { planet: "Pluto", moons };
  }
  // There is no common close-up for moons from two different planets.
  return { planet: undefined, moons };
}

type Point = SPEObject["position"];
type Orbit = {
  setTarget(x: number, y: number, z: number): void;
};
type Scene = {
  findObjectByName(name: string): Pick<SPEObject, "position"> | undefined;
  controls?: { orbitControls?: Orbit };
};

function copy({ x, y, z }: Point) {
  return { x, y, z };
}

// The hosted scene has a Jupiter camera state but no individual moon states.
// The four moons are positioned relative to the unrotated Jupiter group.
export function focusJupiterMoon(scene: Scene, name: string) {
  const group = scene.findObjectByName("Jupiter group")?.position;
  const moon = scene.findObjectByName(name)?.position;
  const camera = scene.findObjectByName("main camera");
  if (!group || !moon || !camera || !scene.controls?.orbitControls) return;

  const x = group.x + moon.x;
  const y = group.y + moon.y;
  const z = group.z + moon.z;
  const position = camera.position;
  let last = copy(position);
  let stillFrames = 0;
  let frame: number;
  const focus = () => {
    // Spline can start the planet transition on the next frame. Wait until
    // the camera is stationary instead of guessing the animation duration.
    const distance = Math.hypot(
      position.x - last.x,
      position.y - last.y,
      position.z - last.z,
    );
    stillFrames = distance > 0.001 ? 0 : stillFrames + 1;
    if (stillFrames < 3) {
      last = copy(position);
      frame = requestAnimationFrame(focus);
      return;
    }

    const orbit = scene.controls?.orbitControls;
    if (typeof orbit?.setTarget !== "function") return;
    // Match the Jupiter viewing angle from about 100 scene units away.
    // Moving the orbit pivot with the camera keeps the moon centered.
    orbit.setTarget(x, y, z);
    position.x = x - 86;
    position.y = y + 2;
    position.z = z + 50;
  };
  frame = requestAnimationFrame(focus);
  return () => cancelAnimationFrame(frame);
}
