import { JUPITER_MOONS, PLUTO_MOONS } from "@/lib/constants";
import type { ChartData, SceneAction } from "@/lib/realtime-tools";

export type CameraAction = Exclude<SceneAction, { name: "display_data" }>;

export function moonSystem(moons: string[]) {
  if (!moons.length) return;
  if (moons.every((m) => JUPITER_MOONS.includes(m))) return "Jupiter";
  if (moons.every((m) => PLUTO_MOONS.includes(m))) return "Pluto";
}

// Choose one view per turn, independent of the order of parallel calls.
export function chooseCamera(actions: SceneAction[]): CameraAction | undefined {
  const reset = actions.find((a) => a.name === "reset_camera");
  if (reset) return reset;
  const planets = actions.filter((a) => a.name === "focus_planet");
  const names = actions.flatMap((a) =>
    a.name === "show_moons" ? a.moons : [],
  );
  const moons = [...new Set(names)];
  const target = moons.length ? moonSystem(moons) : planets[0]?.planet;
  if (
    actions.some((a) => a.name === "show_orbit") ||
    (moons.length && !target) ||
    planets.some((a) => a.planet !== target)
  )
    return { name: "show_orbit" };
  if (moons.length) return { name: "show_moons", moons };
  // The station view already includes Earth.
  const iss = actions.find((a) => a.name === "get_iss_position");
  if (iss && (!target || target === "Earth")) return iss;
  return planets[0];
}

export interface SceneView {
  camera?: CameraAction | { name: "main_camera" };
  chart?: ChartData;
  chartId: number;
}

export type ViewUpdate =
  SceneAction[] | "dismiss_chart" | "main_camera" | "orbit_camera";

export function updateView(previous: SceneView, update: ViewUpdate): SceneView {
  if (update === "dismiss_chart") return { ...previous, chart: undefined };
  if (update === "orbit_camera")
    return { ...previous, camera: { name: "show_orbit" } };
  if (update === "main_camera")
    return previous.camera?.name === "show_orbit"
      ? { ...previous, camera: { name: update } }
      : previous;
  if (!update.length) return { chartId: previous.chartId };
  const chart = update.findLast((a) => a.name === "display_data")?.chart;
  return {
    // A chart-only turn must not cancel a pending camera move or moon reveal.
    camera: update.find((a) => a.name !== "display_data") ?? previous.camera,
    chart,
    chartId: previous.chartId + (chart ? 1 : 0),
  };
}
