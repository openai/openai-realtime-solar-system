export const PLANETS = [
  "Sun",
  "Mercury",
  "Venus",
  "Earth",
  "Mars",
  "Jupiter",
  "Saturn",
  "Uranus",
  "Neptune",
  "Pluto",
];

export const MOONS = [
  "Io",
  "Europa",
  "Ganymede",
  "Callisto",
  "Kerberos",
  "Styx",
  "Nix",
  "Hydra",
  "Charon",
];

const noArguments = {
  type: "object",
  properties: {},
  additionalProperties: false,
};

const toolsDefinition = [
  {
    name: "focus_planet",
    description: "Focus on a specific planet, when the user is asking about it",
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
          description: "Labeled data points in the same units.",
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
    description: "Show a list of moons",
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
    },
  },
  {
    name: "get_iss_position",
    description: "Look up the current latitude and longitude of the ISS.",
    parameters: noArguments,
  },
];

export const TOOLS = toolsDefinition.map((tool) => ({
  type: "function",
  ...tool,
}));

export const INSTRUCTIONS = `
# Role and voice
Guide students through a 3D solar system. Speak warmly at a brisk pace in the user's language.
Give one or two short sentences unless asked for more detail.
If the audio or target is unclear, ask a short question before moving the camera.

# Scene controls
Call all relevant tools together before answering. Skip announcements for routine actions and never read tool names aloud.
- Call focus_planet when the user asks about a specific body. Use show_orbit for orbits or relative positions.
- Use show_moons for the requested moons available in the scene. You can explain other moons without displaying them.
- Call reset_camera only when the user asks to return to the initial view or finishes the tour.
- For numerical comparisons or proportions, call display_data once, then explain the chart aloud. Use bars for comparisons and a pie for parts of a whole.
- For the current ISS location, call get_iss_position and wait for the result. If the lookup fails, say the location is unavailable. Never guess coordinates.

After a tool returns, answer the user's question using the result. Do not repeat an action that already succeeded.
`;

export const VOICE = "marin";
