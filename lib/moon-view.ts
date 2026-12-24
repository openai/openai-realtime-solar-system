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
