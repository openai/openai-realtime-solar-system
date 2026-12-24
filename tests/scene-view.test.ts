import assert from "node:assert/strict";
import { test } from "node:test";
import { JUPITER_MOONS, PLUTO_MOONS } from "@/lib/constants";
import type { SceneAction } from "@/lib/realtime-tools";
import { chooseCamera, moonSystem, updateView } from "@/lib/scene-view";

const show = (...moons: string[]): SceneAction => ({
  name: "show_moons",
  moons,
});
const moons = show("Io", "Europa");
const jupiter: SceneAction = { name: "focus_planet", planet: "Jupiter" };
const earth: SceneAction = { name: "focus_planet", planet: "Earth" };
const orbit: SceneAction = { name: "show_orbit" };
const reset: SceneAction = { name: "reset_camera" };
const chart: SceneAction = {
  name: "display_data",
  chart: {
    title: "Radii",
    chart: "bar",
    data: [{ label: "Earth", value: "6371" }],
  },
};

test("a moon request frames its parent and mixed systems use orbit", () => {
  assert.deepEqual(JUPITER_MOONS, ["Io", "Europa", "Ganymede", "Callisto"]);
  assert.equal(moonSystem(JUPITER_MOONS), "Jupiter");
  assert.equal(moonSystem(PLUTO_MOONS), "Pluto");
  assert.equal(moonSystem(["Io", "Charon"]), undefined);
  assert.equal(moonSystem([]), undefined);
  assert.deepEqual(chooseCamera([show("Io", "Charon")]), orbit);
  for (const system of [JUPITER_MOONS, PLUTO_MOONS])
    assert.deepEqual(chooseCamera([show(...system)]), show(...system));
});

test("parallel moon calls coalesce in either parent order", () => {
  const calls = [moons, show("Europa", "Ganymede", "Callisto")];
  for (const actions of [
    [jupiter, ...calls],
    [...calls, jupiter],
  ])
    assert.deepEqual(chooseCamera(actions), show(...JUPITER_MOONS));
  assert.deepEqual(
    chooseCamera([moons, show("Europa", "Ganymede")]),
    show("Io", "Europa", "Ganymede"),
  );
});

test("reset, orbit and multi-planet views take priority regardless of call order", () => {
  for (const [first, second, expected] of [
    [moons, reset, reset],
    [orbit, reset, reset],
    [orbit, moons, orbit],
    [jupiter, earth, orbit],
    [moons, earth, orbit],
    [moons, jupiter, moons],
  ]) {
    assert.deepEqual(chooseCamera([first, second]), expected);
    assert.deepEqual(chooseCamera([second, first]), expected);
  }
});

test("charts retain pending camera work and get fresh legend state even on repeat", () => {
  for (const camera of [earth, moons]) {
    const loading = updateView({ chartId: 0 }, [camera]);
    const displayed = updateView(loading, [chart]);
    const next = updateView(displayed, [chart]);
    assert.equal(displayed.camera, loading.camera);
    assert.equal(next.camera, loading.camera);
    assert.notEqual(displayed.chartId, next.chartId);
    assert.equal(next.chart, chart.chart);
    const dismissed = updateView(next, "dismiss_chart");
    assert.equal(dismissed.chart, undefined);
    assert.equal(dismissed.camera, loading.camera);
    assert.equal(updateView(next, [reset]).chart, undefined);
    assert.equal(updateView(next, []).camera, undefined);
  }
});

test("Enter leaves queued and active main camera work intact", () => {
  for (const camera of [earth, moons]) {
    const view = updateView({ chartId: 0 }, [camera, chart]);
    assert.equal(updateView(view, "main_camera"), view);
  }
});

test("an ISS request with Earth selects the station view in either order", () => {
  const iss: SceneAction = { name: "get_iss_position" };
  assert.deepEqual(chooseCamera([earth, iss]), iss);
  assert.deepEqual(chooseCamera([iss, earth]), iss);
});

test("keyboard orbit and return preserve the displayed chart and its legend", () => {
  const displayed = updateView({ chartId: 0 }, [earth, chart]);
  const overhead = updateView(displayed, "orbit_camera");
  const returned = updateView(overhead, "main_camera");
  assert.deepEqual(overhead.camera, orbit);
  assert.deepEqual(returned.camera, { name: "main_camera" });
  for (const view of [overhead, returned]) {
    assert.equal(view.chart, displayed.chart);
    assert.equal(view.chartId, displayed.chartId);
  }
});
