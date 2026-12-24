import assert from "node:assert/strict";
import { test } from "node:test";
import {
  handleToolCalls,
  type SceneAction,
  type ToolEvent,
} from "@/lib/realtime-tools";

function call(id: string, name: string, args = {}) {
  return {
    type: "function_call",
    call_id: id,
    name,
    arguments: JSON.stringify(args),
  };
}

async function run(
  output: unknown[],
  status = "completed",
  signal?: AbortSignal,
) {
  const scenes: SceneAction[][] = [];
  const events: ToolEvent[] = [];
  await handleToolCalls(
    { status, output },
    (actions) => scenes.push(actions),
    (event) => events.push(event),
    signal,
  );
  return { scenes, events };
}

test("a preamble and two tools update the scene together and request one answer", async () => {
  const chart = {
    title: "Earth",
    chart: "pie",
    data: [
      { label: "Water", value: "71" },
      { label: "Land", value: "29" },
    ],
  };
  const { scenes, events } = await run([
    { type: "message", phase: "commentary" },
    call("camera", "focus_planet", { planet: "Earth" }),
    call("chart", "display_data", chart),
  ]);

  assert.deepEqual(scenes, [
    [
      { name: "focus_planet", planet: "Earth" },
      { name: "display_data", chart },
    ],
  ]);
  assert.deepEqual(events, [
    ...["camera", "chart"].map((call_id) => ({
      type: "conversation.item.create",
      item: {
        type: "function_call_output",
        call_id,
        output: JSON.stringify({ success: true }),
      },
    })),
    { type: "response.create" },
  ]);
});

test("an answer already spoken with a tool does not trigger a second reply", async () => {
  for (const phase of ["final_answer", undefined]) {
    const { events } = await run([
      call("orbit", "show_orbit"),
      { type: "message", phase },
    ]);
    assert.deepEqual(
      events.map((e) => e.type),
      ["conversation.item.create"],
    );
  }
});

test("cancelled responses and incomplete calls do not move the camera", async () => {
  const reset = call("reset", "reset_camera");
  const empty = { scenes: [], events: [] };
  assert.deepEqual(await run([reset], "cancelled"), empty);
  assert.deepEqual(await run([{ ...reset, status: "incomplete" }]), empty);
  assert.deepEqual(
    await run([{ type: "message", phase: "commentary" }]),
    empty,
  );
});

test("a malformed call returns an error without losing the next tool", async () => {
  const { scenes, events } = await run([
    { ...call("bad", "display_data"), arguments: "{" },
    call("unknown", "focus_planet", { planet: "trigger_reset" }),
    call("moons", "show_moons", { moons: ["Io", "Europa"] }),
  ]);
  assert.deepEqual(scenes, [[{ name: "show_moons", moons: ["Io", "Europa"] }]]);
  for (const event of events.slice(0, 2)) {
    assert.equal(event.type, "conversation.item.create");
    assert.ok(JSON.parse(event.item.output).error);
  }
  assert.equal(events.length, 4);
});

test("the ISS tool reports lookup failures and skips the animation", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ error: "unavailable" }, { status: 503 }),
  );
  const { scenes, events } = await run([call("iss", "get_iss_position")]);
  assert.deepEqual(scenes, []);
  assert.equal(events[0].type, "conversation.item.create");
  assert.deepEqual(JSON.parse(events[0].item.output), {
    error: "ISS position unavailable",
  });
  assert.deepEqual(events[1], { type: "response.create" });
});

test("disconnecting during a lookup discards the pending result", async (t) => {
  const controller = new AbortController();
  t.mock.method(globalThis, "fetch", async () => {
    controller.abort();
    return Response.json({ latitude: "1", longitude: "2" });
  });
  assert.deepEqual(
    await run(
      [call("iss", "get_iss_position")],
      "completed",
      controller.signal,
    ),
    { scenes: [], events: [] },
  );
});
