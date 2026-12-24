import type { ChartData } from "@/lib/components-mapping";
import { MOONS, PLANETS } from "@/lib/config";

export type SceneAction =
  | { name: "focus_planet"; planet: string }
  | { name: "show_moons"; moons: string[] }
  | { name: "display_data"; chart: ChartData }
  | { name: "get_iss_position" | "show_orbit" | "reset_camera" };

export type ToolEvent =
  | { type: "response.create" }
  | {
      type: "conversation.item.create";
      item: { type: "function_call_output"; call_id: string; output: string };
    };

type FunctionCall = {
  type: "function_call";
  status?: string;
  call_id: string;
  name: string;
  arguments: string;
};

function isCompletedCall(item: unknown): item is FunctionCall {
  if (!item || typeof item !== "object") return false;
  const call = item as Partial<FunctionCall>;
  return (
    call.type === "function_call" &&
    (!call.status || call.status === "completed") &&
    typeof call.call_id === "string" &&
    typeof call.name === "string" &&
    typeof call.arguments === "string"
  );
}

function isAnswer(item: unknown) {
  return (
    item != null &&
    typeof item === "object" &&
    "type" in item &&
    item.type === "message" &&
    (!("phase" in item) || item.phase !== "commentary")
  );
}

function parseAction(name: string, raw: string): SceneAction | undefined {
  const args = JSON.parse(raw);
  if (!args || typeof args !== "object" || Array.isArray(args)) return;
  switch (name) {
    case "focus_planet":
      if (PLANETS.includes(args.planet)) return { name, planet: args.planet };
      break;
    case "show_moons":
      if (
        Array.isArray(args.moons) &&
        args.moons.length > 0 &&
        args.moons.every((moon: string) => MOONS.includes(moon))
      ) {
        return { name, moons: args.moons };
      }
      break;
    case "display_data":
      if (
        (args.chart === "bar" || args.chart === "pie") &&
        typeof args.title === "string" &&
        Array.isArray(args.data) &&
        args.data.length > 0 &&
        args.data.every(
          (point: { label: unknown; value: unknown }) =>
            typeof point?.label === "string" &&
            typeof point.value === "string" &&
            point.value.trim() &&
            Number.isFinite(Number(point.value)),
        )
      ) {
        return { name, chart: args };
      }
      break;
    case "get_iss_position":
    case "show_orbit":
    case "reset_camera":
      return { name };
  }
}

async function getIssPosition(signal?: AbortSignal) {
  const response = await fetch("/api/iss", { signal });
  if (!response.ok) throw new Error("ISS lookup failed");
  const position = await response.json();
  if (position?.latitude == null || position.longitude == null) {
    throw new Error("Missing ISS coordinates");
  }
  return { latitude: position.latitude, longitude: position.longitude };
}

// One response can contain a spoken preamble, several calls and a final answer.
export async function handleToolCalls(
  response: { status: string; output: unknown[] },
  updateScene: (actions: SceneAction[]) => void,
  send: (event: ToolEvent) => void,
  signal?: AbortSignal,
) {
  if (response.status !== "completed" || signal?.aborted) return;
  const calls = response.output.filter(isCompletedCall);
  if (!calls.length) return;

  const actions: SceneAction[] = [];
  for (const call of calls) {
    let result: string;
    try {
      const action = parseAction(call.name, call.arguments);
      if (!action) throw new Error("Invalid tool call");
      result = JSON.stringify(
        action.name === "get_iss_position"
          ? { issPosition: await getIssPosition(signal) }
          : { success: true },
      );
      actions.push(action);
    } catch {
      result = JSON.stringify({
        error:
          call.name === "get_iss_position"
            ? "ISS position unavailable"
            : "Invalid tool name or arguments",
      });
    }
    if (signal?.aborted) return;
    send({
      type: "conversation.item.create",
      item: {
        type: "function_call_output",
        call_id: call.call_id,
        output: result,
      },
    });
  }

  if (actions.length) updateScene(actions);
  if (!response.output.some(isAnswer)) send({ type: "response.create" });
}
