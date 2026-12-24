import { expect, test } from "@playwright/test";

declare global {
  interface Window {
    receiver: RTCPeerConnection;
    events: RTCDataChannel;
    tracks: MediaStreamTrack[];
  }
}

test.beforeEach(async ({ page }) => {
  // No API call, physical microphone or hosted 3D assets are needed. Use a
  // second peer in the same browser so audio and data still travel over WebRTC.
  await page.route("**/scene.splinecode", (route) => route.abort());
  await page.route("**/api/session", (route) => route.abort());
  await page.addInitScript(() => {
    window.tracks = [];
    const getUserMedia = navigator.mediaDevices.getUserMedia.bind(
      navigator.mediaDevices,
    );
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      const stream = await getUserMedia(constraints);
      window.tracks.push(...stream.getAudioTracks());
      return stream;
    };
    const fetch = window.fetch.bind(window);
    window.fetch = async (url, init) => {
      if (url !== "/api/session") return fetch(url, init);
      const receiver = new RTCPeerConnection();
      window.receiver = receiver;
      receiver.ondatachannel = ({ channel }) => {
        window.events = channel;
      };
      await receiver.setRemoteDescription({
        type: "offer",
        sdp: String(init?.body),
      });
      await receiver.setLocalDescription(await receiver.createAnswer());
      if (receiver.iceGatheringState !== "complete") {
        await new Promise<void>((resolve) => {
          receiver.onicegatheringstatechange = () => {
            if (receiver.iceGatheringState === "complete") resolve();
          };
        });
      }
      return new Response(receiver.localDescription?.sdp);
    };
  });
  await page.goto("/");
  await expect(page.getByRole("button", { name: /Retry/ })).toBeVisible();
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await expect(page.getByRole("button", { name: "Disconnect" })).toBeVisible();
  await page.waitForFunction(() => window.events?.readyState === "open");
});

test("camera keys leave the call and muted microphone alone while Tab still activates controls", async ({
  page,
}) => {
  const packets = () =>
    page.evaluate(async () => {
      const report = await window.receiver.getStats();
      for (const stat of report.values()) {
        if (stat.type === "inbound-rtp" && stat.kind === "audio")
          return stat.packetsReceived as number;
      }
      return 0;
    });
  await expect.poll(packets).toBeGreaterThan(0);
  await page.keyboard.press("m");
  await page.keyboard.press("Enter");
  const mute = page.getByRole("button", {
    name: "Mute microphone",
    exact: true,
  });
  await mute.click();
  const unmute = page.getByRole("button", { name: "Unmute microphone" });
  await expect(unmute).toBeVisible();
  // Let packets already in flight drain before measuring the muted interval.
  await page.waitForTimeout(500);
  const stopped = await packets();
  for (const key of ["Space", "Enter"]) {
    await page.keyboard.press(key);
    await expect(unmute).toBeVisible();
    await page.waitForTimeout(500);
    expect(await packets()).toEqual(stopped);
    expect(
      await page.evaluate(() => window.tracks.map((t) => t.readyState)),
    ).toEqual(["ended"]);
  }
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: /Retry/ })).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(unmute).toBeFocused();
  await page.keyboard.press("Enter");
  await expect.poll(packets).toBeGreaterThan(stopped);
  await page.keyboard.press("Space");
  await expect(unmute).toBeFocused();
});

test("failed scene and chart downloads leave the call and chart values available", async ({
  page,
}) => {
  await page.route("**/_next/static/chunks/*.js", (route) => route.abort());
  const requestChart = (title: string) =>
    page.evaluate(
      (title) =>
        window.events.send(
          JSON.stringify({
            type: "response.done",
            response: {
              status: "completed",
              output: [
                {
                  type: "function_call",
                  call_id: title,
                  name: "display_data",
                  arguments: JSON.stringify({
                    chart: "pie",
                    title,
                    data: [
                      { label: "Water", value: "71" },
                      { label: "Land", value: "29" },
                    ],
                  }),
                },
              ],
            },
          }),
        ),
      title,
    );
  await requestChart("Earth");
  await expect(page.getByRole("status")).toContainText("Chart unavailable");
  await expect(page.getByRole("listitem")).toHaveText([
    /Water\s*71/,
    /Land\s*29/,
  ]);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "Earth" })).toHaveCount(0);
  await page.unroute("**/_next/static/chunks/*.js");
  await requestChart("Retry chart");
  await expect(page.locator('canvas[aria-label="Retry chart"]')).toBeVisible();
  expect(
    await page.evaluate(() => [
      window.events.readyState,
      window.tracks[0].readyState,
    ]),
  ).toEqual(["open", "live"]);
});
