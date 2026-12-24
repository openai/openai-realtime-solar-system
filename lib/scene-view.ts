import { moonView } from "@/lib/moon-view";
import type { ChartData, SceneAction } from "@/lib/realtime-tools";

export type CameraAction = Exclude<SceneAction, { name: "display_data" }>;

// A batch can have many independent tools, but only one visible camera.
// An explicit exit wins. For comparisons use the overview, irrespective of order.
export function chooseCamera(actions: SceneAction[]): CameraAction | undefined {
  const reset = actions.find((a) => a.name === "reset_camera");
  if (reset) return reset;
  const orbit = actions.find((a) => a.name === "show_orbit");
  if (orbit) return orbit;
  const planets = actions.filter((a) => a.name === "focus_planet");
  const moons = moonView(actions);
  const targets = new Set(planets.map((a) => a.planet));
  if (moons?.planet) targets.add(moons.planet);
  if (targets.size > 1 || (moons && !moons.planet))
    return { name: "show_orbit" };
  if (moons) return { name: "show_moons", moons: moons.moons };
  // The station view already includes Earth.
  const iss = actions.find((a) => a.name === "get_iss_position");
  if (iss && (!planets.length || planets[0].planet === "Earth")) return iss;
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
