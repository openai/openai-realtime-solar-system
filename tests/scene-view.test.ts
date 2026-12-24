import assert from "node:assert/strict";
import { test } from "node:test";
import type { SceneAction } from "@/lib/realtime-tools";
import { chooseCamera, updateView } from "@/lib/scene-view";

const moons: SceneAction = { name: "show_moons", moons: ["Io", "Europa"] };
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
  assert.deepEqual(
    chooseCamera([
      moons,
      { name: "show_moons", moons: ["Europa", "Ganymede"] },
    ]),
    { name: "show_moons", moons: ["Io", "Europa", "Ganymede"] },
  );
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
