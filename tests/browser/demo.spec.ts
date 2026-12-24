import { expect, type Page, test } from "@playwright/test";

declare global {
  interface Window {
    receiver: RTCPeerConnection;
    events: RTCDataChannel;
    tracks: MediaStreamTrack[];
  }
}

function receivedPackets(page: Page) {
  return page.evaluate(async () => {
    const report = await window.receiver.getStats();
    for (const stat of report.values()) {
      if (stat.type === "inbound-rtp" && stat.kind === "audio")
        return stat.packetsReceived as number;
    }
    return 0;
  });
}

function requestChart(page: Page, title: string) {
  return page.evaluate(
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
  const packets = () => receivedPackets(page);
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
  await requestChart(page, "Earth");
  await expect(page.getByRole("status")).toContainText("Chart unavailable");
  await expect(page.getByRole("listitem")).toHaveText([
    /Water\s*71/,
    /Land\s*29/,
  ]);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "Earth" })).toHaveCount(0);
  await page.unroute("**/_next/static/chunks/*.js");
  await requestChart(page, "Retry chart");
  await expect(page.locator('canvas[aria-label="Retry chart"]')).toBeVisible();
  expect(
    await page.evaluate(() => [
      window.events.readyState,
      window.tracks[0].readyState,
    ]),
  ).toEqual(["open", "live"]);
});

for (const [action, result] of [
  ["Mute microphone", "Unmute microphone"],
  ["Disconnect", "Connect"],
]) {
  test(`holding Enter on ${action} does not start another microphone`, async ({
    page,
  }) => {
    await page.getByRole("button", { name: action, exact: true }).focus();
    await page.keyboard.down("Enter");
    await expect(
      page.getByRole("button", { name: result, exact: true }),
    ).toBeVisible();
    // The second keydown, with no keyup in between, has repeat=true.
    await page.keyboard.down("Enter");
    await page.keyboard.up("Enter");
    await page.waitForTimeout(700);
    expect(
      await page.evaluate(() => window.tracks.map((t) => t.readyState)),
    ).toEqual(["ended"]);
    await expect(
      page.getByRole("button", { name: result, exact: true }),
    ).toBeVisible();
  });
}

test("cancelling a pointer press on Unmute leaves Space available for the scene", async ({
  page,
}) => {
  await page
    .getByRole("button", { name: "Mute microphone", exact: true })
    .click();
  const unmute = page.getByRole("button", { name: "Unmute microphone" });
  await unmute.hover();
  await page.mouse.down();
  await page.mouse.move(200, 200, { steps: 5 });
  await page.mouse.up();
  await expect(unmute).toBeVisible();
  await page.keyboard.press("Space");
  await page.waitForTimeout(700);
  expect(
    await page.evaluate(() => window.tracks.map((t) => t.readyState)),
  ).toEqual(["ended"]);
});

test("a Realtime error leaves the chart close button reachable in landscape", async ({
  page,
}) => {
  await page.setViewportSize({ width: 568, height: 320 });
  await requestChart(page, "Earth");
  const close = page.getByRole("button", { name: "Close chart" });
  await expect(page.locator('canvas[aria-label="Earth"]')).toBeVisible();
  await expect(close).toBeVisible();
  await page
    .getByRole("button", { name: "Mute microphone", exact: true })
    .click();
  await page.evaluate(() =>
    window.events.send(JSON.stringify({ type: "error" })),
  );
  const alert = page.getByRole("main").getByRole("alert");
  await expect(alert).toContainText("Realtime reported");
  await expect(page.locator('canvas[aria-label="Earth"]')).toBeInViewport({
    ratio: 1,
  });
  // Click the visible coordinates without Playwright scrolling or retrying
  // the gesture at another alignment.
  const center = await close.evaluate((button) => {
    const rect = button.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  });
  await page.mouse.click(center.x, center.y);
  await expect(close).toHaveCount(0, { timeout: 1500 });
  await page.getByRole("button", { name: "Dismiss error" }).click();
  await expect(alert).toHaveCount(0);
});

test("a phone chart stays below the scene center through orbit and return", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 660 });
  await requestChart(page, "Water on Earth");
  const chart = page.locator('canvas[aria-label="Water on Earth"]');
  await expect(chart).toBeInViewport({ ratio: 1 });
  const top = await page
    .locator("section")
    .evaluate(
      (panel) => panel.getBoundingClientRect().top / window.innerHeight,
    );
  expect(top).toBeGreaterThan(0.6);
  for (const key of ["m", "Enter"]) {
    await page.keyboard.press(key);
    await expect(chart).toBeVisible();
  }
  await page.keyboard.press("d");
  await expect(chart).toHaveCount(0);
});

test("scene retry shows loading progress while the call stays usable", async ({
  page,
}) => {
  const retry = page.getByRole("button", { name: /Retry/ });
  const scene = Promise.withResolvers<void>();
  await page.route("**/scene.splinecode", async (route) => {
    await scene.promise;
    await route.abort();
  });
  await retry.click();
  await expect(page.getByRole("status")).toHaveText("Loading solar system…");
  await page
    .getByRole("button", { name: "Mute microphone", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Unmute microphone" }),
  ).toBeVisible();
  scene.resolve();
  await expect(retry).toBeVisible();
  await expect(page.getByRole("status")).toHaveCount(0);
});

test("the microphone is visible and can be muted during connection setup", async ({
  page,
}) => {
  await page.getByRole("button", { name: "Disconnect" }).click();
  // Delay the session answer on a second connection with permission granted.
  const resume = await page.evaluateHandle(() => {
    const fetch = window.fetch.bind(window);
    let release: () => void;
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    window.fetch = async (url, init) => {
      if (url === "/api/session") await pending;
      return fetch(url, init);
    };
    return () => release();
  });
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Cancel connection" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Mute microphone", exact: true })
    .click();
  expect(
    await page.evaluate(() => window.tracks.map((t) => t.readyState)),
  ).toEqual(["ended", "ended"]);
  await resume.evaluate((release) => release());
  await expect(page.getByRole("button", { name: "Disconnect" })).toBeVisible();
  const unmute = page.getByRole("button", { name: "Unmute microphone" });
  await expect(unmute).toBeEnabled();
  expect(
    await page.evaluate(() => window.tracks.map((t) => t.readyState)),
  ).toEqual(["ended", "ended"]);
  await unmute.click();
  await expect.poll(() => receivedPackets(page)).toBeGreaterThan(0);
});

test("logs leave the call controls usable on a narrow phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 700 });
  await page.getByRole("button", { name: "Open logs" }).click();
  await expect(
    page.getByRole("button", { name: "Close logs" }),
  ).toBeInViewport();
  await page
    .getByRole("button", { name: "Mute microphone", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Unmute microphone" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Disconnect" }).click();
  await expect(
    page.getByRole("button", { name: "Connect", exact: true }),
  ).toBeVisible();
});
