import { expect, type Page, test } from "@playwright/test";

declare global {
  interface Window {
    receiver: RTCPeerConnection;
    events: RTCDataChannel;
    streams: Promise<MediaStream>[];
  }
}

function button(page: Page, name: string | RegExp) {
  return page.getByRole("button", { name, exact: true });
}

function tracks(page: Page) {
  return page.evaluate(async () => {
    const streams = await Promise.all(window.streams);
    return streams.flatMap((s) => s.getAudioTracks()).map((t) => t.readyState);
  });
}

function receivedPackets(page: Page) {
  return page.evaluate(async () => {
    for (const stat of (await window.receiver.getStats()).values()) {
      if (stat.type === "inbound-rtp" && stat.kind === "audio")
        return stat.packetsReceived as number;
    }
    return 0;
  });
}

function send(page: Page, event: object) {
  return page.evaluate(
    (data) => window.events.send(data),
    JSON.stringify(event),
  );
}

function requestTool(page: Page, name: string, args: object) {
  const call = {
    type: "function_call",
    call_id: crypto.randomUUID(),
    name,
    arguments: JSON.stringify(args),
  };
  return send(page, {
    type: "response.done",
    response: { status: "completed", output: [call] },
  });
}

async function requestChart(page: Page, title: string) {
  const data = [
    { label: "Water", value: "71" },
    { label: "Land", value: "29" },
  ];
  await requestTool(page, "display_data", { chart: "pie", title, data });
  return page.locator(`canvas[aria-label="${title}"]`);
}

// Hold one request until the test releases it to its usual route handler.
async function delayRequest(page: Page, url: string) {
  const gate = Promise.withResolvers<void>();
  await page.route(url, async (route) => {
    await gate.promise;
    await route.fallback();
  });
  return gate.resolve;
}

test.beforeEach(async ({ page }) => {
  await page.route("**/scene.splinecode", (route) => route.abort());
  await page.addInitScript(() => {
    window.streams = [];
    const devices = navigator.mediaDevices;
    const capture = devices.getUserMedia.bind(devices);
    devices.getUserMedia = (constraints) => {
      // Record requests immediately, even if permission is still pending.
      const stream = capture(constraints);
      window.streams.push(stream);
      return stream;
    };
  });
  // Only intercept signaling. Audio and events travel over real WebRTC.
  await page.route("**/api/session", async (route) => {
    const body = await page.evaluate(async (sdp) => {
      const peer = new RTCPeerConnection();
      window.receiver = peer;
      peer.ondatachannel = ({ channel }) => {
        window.events = channel;
      };
      const gathered = Promise.withResolvers<void>();
      peer.onicecandidate = ({ candidate }) => {
        if (!candidate) gathered.resolve();
      };
      await peer.setRemoteDescription({ type: "offer", sdp });
      await peer.setLocalDescription(await peer.createAnswer());
      await gathered.promise;
      return peer.localDescription?.sdp;
    }, route.request().postData() ?? "");
    await route.fulfill({ body, contentType: "application/sdp" });
  });
  await page.goto("/");
  await expect(button(page, /Retry/)).toBeVisible();
  await button(page, "Connect").click();
  await expect(button(page, "Disconnect")).toBeVisible();
  await page.waitForFunction(() => window.events?.readyState === "open");
});

test("camera keys keep mute silent and Tab allows unmuting", async ({
  page,
}) => {
  const packets = () => receivedPackets(page);
  await expect.poll(packets).toBeGreaterThan(0);
  await page.keyboard.press("m");
  await page.keyboard.press("Enter");
  await button(page, "Mute microphone").click();
  const unmute = button(page, "Unmute microphone");
  await expect(unmute).toBeVisible();
  // Let packets already in flight drain before measuring the muted interval.
  await page.waitForTimeout(500);
  const stopped = await packets();
  for (const key of ["Space", "Enter"]) {
    await page.keyboard.press(key);
    await expect(unmute).toBeVisible();
    await page.waitForTimeout(500);
    expect(await packets()).toEqual(stopped);
    expect(await tracks(page)).toEqual(["ended"]);
  }
  await page.keyboard.press("Tab");
  await expect(button(page, /Retry/)).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(unmute).toBeFocused();
  await page.keyboard.press("Enter");
  await expect.poll(packets).toBeGreaterThan(stopped);
  await page.keyboard.press("Space");
  await expect(unmute).toBeFocused();
});

test("failed downloads preserve chart values and the call", async ({
  page,
}) => {
  const chunks = "**/_next/static/chunks/*.js";
  await page.route(chunks, (route) => route.abort());
  await requestChart(page, "Earth");
  await expect(page.getByRole("status")).toContainText("Chart unavailable");
  await expect(page.getByRole("listitem")).toHaveText([
    /Water\s*71/,
    /Land\s*29/,
  ]);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "Earth" })).toHaveCount(0);
  await page.unroute(chunks);
  await expect(await requestChart(page, "Retry chart")).toBeVisible();
  expect(await page.evaluate(() => window.events.readyState)).toBe("open");
  expect(await tracks(page)).toEqual(["live"]);
});

for (const [action, result] of [
  ["Mute microphone", "Unmute microphone"],
  ["Disconnect", "Connect"],
]) {
  test(`holding Enter on ${action} keeps the mic off`, async ({ page }) => {
    await button(page, action).focus();
    await page.keyboard.down("Enter");
    await expect(button(page, result)).toBeVisible();
    // A second keydown before keyup generates a native repeat.
    await page.keyboard.down("Enter");
    await page.keyboard.up("Enter");
    expect(await tracks(page)).toEqual(["ended"]);
    await expect(button(page, result)).toBeVisible();
  });
}

test("Space after dragging off Unmute keeps the mic off", async ({ page }) => {
  await button(page, "Mute microphone").click();
  const unmute = button(page, "Unmute microphone");
  await unmute.hover();
  await page.mouse.down();
  await page.mouse.move(200, 200, { steps: 5 });
  await page.mouse.up();
  await expect(unmute).toBeVisible();
  await page.keyboard.press("Space");
  expect(await tracks(page)).toEqual(["ended"]);
});

test("errors leave Close chart reachable in landscape", async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 320 });
  const chart = await requestChart(page, "Earth");
  const close = button(page, "Close chart");
  await expect(chart).toBeVisible();
  await expect(close).toBeVisible();
  await button(page, "Mute microphone").click();
  await send(page, { type: "error" });
  const alert = page.getByRole("main").getByRole("alert");
  await expect(alert).toContainText("Realtime reported");
  await expect(chart).toBeInViewport({ ratio: 1 });
  // Click the center without Playwright auto-scrolling to avoid the alert.
  const box = await close.boundingBox();
  if (!box) throw new Error("Close chart is hidden");
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(close).toHaveCount(0, { timeout: 1500 });
  await button(page, "Dismiss error").click();
  await expect(alert).toHaveCount(0);
});

test("orbit keeps the phone chart below the scene center", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 660 });
  const chart = await requestChart(page, "Water on Earth");
  await expect(chart).toBeInViewport({ ratio: 1 });
  const box = await page.locator("section").boundingBox();
  expect(box?.y).toBeGreaterThan(660 * 0.6);
  for (const key of ["m", "Enter"]) {
    await page.keyboard.press(key);
    await expect(chart).toBeVisible();
  }
  await page.keyboard.press("d");
  await expect(chart).toHaveCount(0);
});

test("mute works while the scene retries", async ({ page }) => {
  const retry = button(page, /Retry/);
  const release = await delayRequest(page, "**/scene.splinecode");
  await retry.click();
  await expect(page.getByRole("status")).toHaveText("Loading solar system…");
  await button(page, "Mute microphone").click();
  await expect(button(page, "Unmute microphone")).toBeVisible();
  release();
  await expect(retry).toBeVisible();
  await expect(page.getByRole("status")).toHaveCount(0);
});

test("mute during setup survives connection", async ({ page }) => {
  await button(page, "Disconnect").click();
  const release = await delayRequest(page, "**/api/session");
  await button(page, "Connect").click();
  await expect(button(page, "Cancel connection")).toBeVisible();
  await button(page, "Mute microphone").click();
  expect(await tracks(page)).toEqual(["ended", "ended"]);
  release();
  await expect(button(page, "Disconnect")).toBeVisible();
  const unmute = button(page, "Unmute microphone");
  await expect(unmute).toBeEnabled();
  expect(await tracks(page)).toEqual(["ended", "ended"]);
  await unmute.click();
  await expect.poll(() => receivedPackets(page)).toBeGreaterThan(0);
});

test("phone logs leave call controls usable", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 });
  await button(page, "Open logs").click();
  await expect(button(page, "Close logs")).toBeInViewport();
  await button(page, "Mute microphone").click();
  await expect(button(page, "Unmute microphone")).toBeVisible();
  await button(page, "Disconnect").click();
  await expect(button(page, "Connect")).toBeVisible();
});

test("frame Jupiter's moons, resize to portrait and focus Europa", {
  tag: "@scene",
}, async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 540, height: 340 });
  await page.unroute("**/scene.splinecode");
  await button(page, /Retry/).click();
  await expect(page.getByRole("status")).toHaveCount(0, { timeout: 60_000 });
  await expect(button(page, /Retry/)).toHaveCount(0);

  const show = (...moons: string[]) =>
    requestTool(page, "show_moons", { moons });

  // Smooth animated texture noise while keeping even the smallest moon
  // larger than the allowed difference. Crop out the call controls.
  await page.addStyleTag({ content: "canvas { filter: blur(1.5px) }" });
  const options = { timeout: 20_000, maxDiffPixels: 40, threshold: 0.1 };
  await show("Io", "Europa", "Ganymede", "Callisto");
  await expect(page).toHaveScreenshot("jupiter.png", {
    ...options,
    clip: { x: 0, y: 147, width: 540, height: 44 },
  });
  await page.setViewportSize({ width: 375, height: 660 });
  await expect(page).toHaveScreenshot("jupiter-portrait.png", {
    ...options,
    clip: { x: 0, y: 308, width: 375, height: 44 },
  });
  await show("Europa");
  await expect(page).toHaveScreenshot("europa.png", {
    ...options,
    clip: { x: 92, y: 235, width: 190, height: 190 },
  });
});
