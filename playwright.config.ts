import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:3210";

export default defineConfig({
  testDir: "./tests/browser",
  snapshotPathTemplate: "{testDir}/snapshots/{arg}{ext}",
  use: {
    baseURL,
    launchOptions: {
      args: [
        "--use-fake-device-for-media-stream",
        "--use-fake-ui-for-media-stream",
        "--allow-loopback-in-peer-connection",
        "--enable-unsafe-swiftshader",
      ],
    },
  },
  webServer: {
    command: "npm start -- --hostname 127.0.0.1 --port 3210",
    url: baseURL,
    env: { OPENAI_API_KEY: "" },
  },
});
