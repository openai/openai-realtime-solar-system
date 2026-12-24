import type { ChartData } from "@/lib/components-mapping";
import { MOONS, PLANETS } from "@/lib/config";

export type SceneAction =
  | { name: "focus_planet"; planet: string }
  | { name: "show_moons"; moons: string[] }
  | { name: "display_data"; chart: ChartData }
  | { name: "get_iss_position" | "show_orbit" | "reset_camera" };

export type ToolEvent =
  | { type: "response.create"; response: { tool_choice: "none" } }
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
    (call.status === undefined || call.status === "completed") &&
    typeof call.call_id === "string" &&
    call.call_id.trim().length > 0 &&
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
    (!("status" in item) || item.status === "completed") &&
    (!("role" in item) || item.role === "assistant") &&
    (!("phase" in item) || item.phase == null || item.phase === "final_answer")
  );
}

// Match the decimal values the charts can render, including scientific notation.
function isDecimal(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value) &&
    Number.isFinite(Number(value))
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
        args.moons.length <= MOONS.length &&
        new Set(args.moons).size === args.moons.length &&
        args.moons.every((moon: string) => MOONS.includes(moon))
      ) {
        return { name, moons: args.moons };
      }
      break;
    case "display_data":
      if (
        (args.chart === "bar" || args.chart === "pie") &&
        typeof args.title === "string" &&
        args.title.trim() &&
        (args.text === undefined || typeof args.text === "string") &&
        Array.isArray(args.data) &&
        args.data.length > 0 &&
        args.data.every(
          (point: { label: unknown; value: unknown }) =>
            typeof point?.label === "string" &&
            point.label.trim() &&
            isDecimal(point.value) &&
            (args.chart !== "pie" || Number(point.value) >= 0),
        )
      ) {
        return { name, chart: args };
      }
      break;
    case "get_iss_position":
    case "show_orbit":
    case "reset_camera":
      if (Object.keys(args).length === 0) return { name };
  }
}

function coordinate(value: unknown, limit: number) {
  const number = isDecimal(value) ? Number(value) : value;
  if (
    typeof number !== "number" ||
    !Number.isFinite(number) ||
    Math.abs(number) > limit
  ) {
    throw new Error("Invalid ISS coordinates");
  }
  return number;
}

async function getIssPosition(signal: AbortSignal) {
  // A timeout fails this lookup, while an interruption cancels the whole turn.
  const request = new AbortController();
  const abort = () => request.abort();
  const timer = setTimeout(abort, 10_000);
  signal.addEventListener("abort", abort, { once: true });
  try {
    const response = await fetch("/api/iss", { signal: request.signal });
    if (!response.ok) throw new Error("ISS lookup failed");
    const position = await response.json();
    return {
      latitude: coordinate(position?.latitude, 90),
      longitude: coordinate(position?.longitude, 180),
    };
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", abort);
  }
}

// Call IDs and pending lookups belong to a single WebRTC session.
export function createToolHandler(
  updateScene: (actions: SceneAction[]) => void,
  send: (event: ToolEvent) => void,
) {
  const seen = new Set<string>();
  let pending: AbortController | undefined;
  function cancel() {
    pending?.abort();
  }

  async function handleResponse(response: {
    status: string;
    output: unknown[];
  }) {
    if (response.status !== "completed" || !Array.isArray(response.output))
      return;
    const calls = response.output
      .filter(isCompletedCall)
      .filter(({ call_id }) => {
        if (seen.has(call_id)) return false;
        seen.add(call_id);
        return true;
      });
    if (!calls.length) return;
    cancel();
    pending = new AbortController();
    const { signal } = pending;

    const actions: SceneAction[] = [];
    let position: ReturnType<typeof getIssPosition> | undefined;
    for (const call of calls) {
      let result: string;
      try {
        const action = parseAction(call.name, call.arguments);
        if (!action) throw new Error("Invalid tool call");
        if (action.name === "get_iss_position") {
          // Multiple calls in one turn should report the same position.
          const first = !position;
          position ??= getIssPosition(signal);
          result = JSON.stringify({ issPosition: await position });
          if (first) actions.push(action);
        } else {
          result = JSON.stringify({ success: true });
          actions.push(action);
        }
      } catch {
        result = JSON.stringify({
          error:
            call.name === "get_iss_position"
              ? "ISS position unavailable"
              : "Invalid tool name or arguments",
        });
      }
      if (signal.aborted) return;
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
    // The scene tools are independent. Ask for one spoken summary without
    // allowing the follow-up itself to start another round of tool calls.
    if (!response.output.some(isAnswer)) {
      send({ type: "response.create", response: { tool_choice: "none" } });
    }
  }
  return { handleResponse, cancel };
}
