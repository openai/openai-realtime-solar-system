import { MOONS, PLANETS } from "@/lib/constants";
import { isDecimal, parsePosition } from "@/lib/coordinates";

export type ChartData = {
  title: string;
  text?: string;
  chart: "bar" | "pie";
  data: { label: string; value: string }[];
};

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

function isChartData(args: Record<string, unknown>): args is ChartData {
  const { chart, title, text, data } = args;
  if (chart !== "bar" && chart !== "pie") return false;
  if (typeof title !== "string" || !title.trim()) return false;
  if (text !== undefined && typeof text !== "string") return false;
  if (
    Object.keys(args).some(
      (key) => !["chart", "title", "text", "data"].includes(key),
    )
  )
    return false;
  if (!Array.isArray(data) || !data.length) return false;

  const labels = new Set<string>();
  let total = 0;
  for (const point of data) {
    if (
      typeof point?.label !== "string" ||
      !isDecimal(point.value) ||
      Object.keys(point).length !== 2
    )
      return false;
    const label = point.label.trim();
    if (!label || labels.has(label)) return false;
    labels.add(label);
    if (chart === "pie") {
      const value = Number(point.value);
      if (value < 0) return false;
      total += value;
    }
  }
  return chart === "bar" || (total > 0 && Number.isFinite(total));
}

function parseAction(name: string, raw: string): SceneAction | undefined {
  const args = JSON.parse(raw);
  if (!args || typeof args !== "object" || Array.isArray(args)) return;
  switch (name) {
    case "focus_planet":
      if (Object.keys(args).length === 1 && PLANETS.includes(args.planet))
        return { name, planet: args.planet };
      break;
    case "show_moons":
      if (
        Object.keys(args).length === 1 &&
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
      if (isChartData(args)) return { name, chart: args };
      break;
    case "get_iss_position":
    case "show_orbit":
    case "reset_camera":
      if (Object.keys(args).length === 0) return { name };
  }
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
    return parsePosition(await response.json());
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
