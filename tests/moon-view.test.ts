import assert from "node:assert/strict";
import { test } from "node:test";
import { JUPITER_MOONS, PLUTO_MOONS } from "@/lib/constants";
import { moonView } from "@/lib/moon-view";
import type { SceneAction } from "@/lib/realtime-tools";

const show = (...moons: string[]): SceneAction => ({
  name: "show_moons",
  moons,
});

test("a moon request frames its parent without a separate planet call", () => {
  assert.deepEqual(moonView([show(...JUPITER_MOONS)]), {
    planet: "Jupiter",
    moons: ["Io", "Europa", "Ganymede", "Callisto"],
  });
  assert.deepEqual(moonView([show(...PLUTO_MOONS)]), {
    planet: "Pluto",
    moons: PLUTO_MOONS,
  });
  assert.equal(moonView([{ name: "show_orbit" }]), undefined);
  assert.equal(moonView([show("Io", "Charon")])?.planet, undefined);
});

test("parallel requests for the same system create one view regardless of parent call order", () => {
  const parent: SceneAction = { name: "focus_planet", planet: "Jupiter" };
  const calls = [show("Io", "Europa"), show("Europa", "Ganymede", "Callisto")];
  for (const actions of [
    [parent, ...calls],
    [...calls, parent],
  ]) {
    assert.deepEqual(moonView(actions), {
      planet: "Jupiter",
      moons: JUPITER_MOONS,
    });
  }
});
