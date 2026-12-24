import { JUPITER_MOONS, MOONS, PLANETS, PLUTO_MOONS } from "@/lib/constants";

export const MODEL = "gpt-realtime-2.1";

const noArguments = {
  type: "object",
  properties: {},
  additionalProperties: false,
};

const toolsDefinition = [
  {
    name: "focus_planet",
    description: "Focus on a planet. For moons, use show_moons instead.",
    parameters: {
      type: "object",
      properties: {
        planet: {
          type: "string",
          enum: PLANETS,
          description: "The name of the planet to focus on",
        },
      },
      required: ["planet"],
      additionalProperties: false,
    },
  },
  {
    name: "display_data",
    description:
      "Show a bar chart for comparisons or a pie chart for proportions before explaining the result.",
    parameters: {
      type: "object",
      properties: {
        chart: {
          type: "string",
          enum: ["bar", "pie"],
          description: "The most appropriate chart to use",
        },
        title: {
          type: "string",
          description:
            "The title of the response that will be displayed above the chart, be concise",
        },
        text: {
          type: "string",
          description:
            "Optional text to display above the chart for more context, empty if unnecessary",
        },
        data: {
          type: "array",
          description:
            "Use distinct labels and the same units. Pie values must be nonnegative and sum to a positive number.",
          minItems: 1,
          items: {
            type: "object",
            properties: {
              label: {
                type: "string",
                description: "Data item label",
              },
              value: {
                type: "string",
                description:
                  "Numeric string without units or thousands separators",
              },
            },
            required: ["label", "value"],
            additionalProperties: false,
          },
        },
      },
      required: ["chart", "title", "data"],
      additionalProperties: false,
    },
  },
  {
    name: "reset_camera",
    description:
      "Return to the initial view when the user asks to zoom out or ends the tour.",
    parameters: noArguments,
  },
  {
    name: "show_orbit",
    description: "Show an overhead view of the planets and their orbits.",
    parameters: noArguments,
  },
  {
    name: "show_moons",
    description:
      "Show a planetary system or a close-up of one Galilean moon. Include all requested moons in one call.",
    parameters: {
      type: "object",
      properties: {
        moons: {
          type: "array",
          minItems: 1,
          uniqueItems: true,
          maxItems: MOONS.length,
          items: {
            type: "string",
            enum: MOONS,
          },
        },
      },
      required: ["moons"],
      additionalProperties: false,
    },
  },
  {
    name: "get_iss_position",
    description: "Look up the current latitude and longitude of the ISS.",
    parameters: noArguments,
  },
];

export const TOOLS = toolsDefinition.map((tool) => ({
  type: "function" as const,
  ...tool,
}));

export const INSTRUCTIONS = `
# Role and voice
Guide students through a 3D solar system. Speak warmly at a brisk pace in the user's language.
Give one or two short sentences unless asked for more detail.
If the audio or target is unclear, ask a short question before moving the camera.

# Scene controls
Call all relevant tools together before answering. Skip announcements for routine actions and never read tool names aloud.
- Call focus_planet once to show a single listed body. For several planets, their orbits or relative positions, use show_orbit once. Choose only one camera view per turn.
- To show or zoom in on moons, call show_moons once, without focus_planet. Use the requested names only. Show one planetary system at a time. If the request spans systems, ask which one to visit first.
- For Jupiter's moons or the Galilean moons as a group, include all four names, ${JUPITER_MOONS.join(", ")}. For Pluto's moons, include ${PLUTO_MOONS.join(", ")}.
- You can explain other moons without displaying them.
- Call reset_camera only when the user asks to return to the initial view or finishes the tour.
- For numerical comparisons or proportions, call display_data once, then explain the chart aloud. Use bars for comparisons and a pie for parts of a whole.
- For the current ISS location, call get_iss_position and wait for the result. If the lookup fails, say the location is unavailable. Never guess coordinates.

A scene request can still be loading. Never claim a visual action finished just because it was requested. After a tool returns, answer the user's question using the result. Do not repeat an action that already succeeded.
`;

export const VOICE = "marin";
