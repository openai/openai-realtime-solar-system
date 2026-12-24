import assert from "node:assert/strict";
import { type TestContext, test } from "node:test";
import { createSession } from "@/lib/realtime-session";

function setup(t: TestContext) {
  const stop = t.mock.fn();
  const tracks = [{ stop }];
  const stream = { getTracks: () => tracks, getAudioTracks: () => tracks };
  const getUserMedia = t.mock.fn(async () => stream);
  const channel = {
    readyState: "open",
    close: t.mock.fn(),
    onopen: () => {},
    onclose: () => {},
    send: t.mock.fn(),
  };
  const peerClose = t.mock.fn();
  const replaceTrack = t.mock.fn(async () => {});
  const setRemoteDescription = t.mock.fn(() => channel.onopen());
  let peer: Peer;
  class Peer {
    constructor() {
      peer = this;
    }
    connectionState = "connected";
    onconnectionstatechange = () => {};
    close = peerClose;
    addTrack = () => ({ replaceTrack });
    createDataChannel = () => channel;
    createOffer = async () => ({ sdp: "offer" });
    setLocalDescription = async () => {};
    setRemoteDescription = setRemoteDescription;
  }
  for (const [name, value] of Object.entries({
    navigator: { mediaDevices: { getUserMedia } },
    RTCPeerConnection: Peer,
    Audio: class {},
  })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, name, original);
      else Reflect.deleteProperty(globalThis, name);
    });
  }
  const fetch = t.mock.method(
    globalThis,
    "fetch",
    async () => new Response("answer"),
  );
  const handlers = {
    onOpen: t.mock.fn(),
    onClose: t.mock.fn(),
    onMicrophone: t.mock.fn(),
    onError: t.mock.fn(),
    onActions: t.mock.fn(),
    onLog: t.mock.fn(),
  };
  const session = createSession(handlers);
  t.after(() => session.close());
  return {
    ...session,
    ...handlers,
    changeState(state: RTCPeerConnectionState) {
      peer.connectionState = state;
      peer.onconnectionstatechange();
    },
    stop,
    getUserMedia,
    fetch,
    channel,
    peerClose,
    setRemoteDescription,
    replaceTrack,
  };
}

test("cancel during permission stops the late stream without creating a call", async (t) => {
  const s = setup(t);
  const start = s.start();
  s.close();
  await start;
  assert.equal(s.stop.mock.callCount(), 1);
  assert.equal(s.fetch.mock.callCount(), 0);
  assert.equal(s.onClose.mock.callCount(), 1);
  assert.equal(s.onOpen.mock.callCount(), 0);
});

test("a channel that opens during negotiation needs no additional configuration", async (t) => {
  const s = setup(t);
  await s.start();
  const [url, init] = s.fetch.mock.calls[0].arguments;
  assert.equal(url, "/api/session");
  assert.equal(init?.method, "POST");
  assert.equal(init?.body, "offer");
  assert.deepEqual(init?.headers, { "Content-Type": "application/sdp" });
  assert.equal(s.channel.send.mock.callCount(), 0);
  assert.equal(s.onOpen.mock.callCount(), 1);
  assert.deepEqual(s.onMicrophone.mock.calls[0].arguments, [true]);

  await s.toggleMicrophone();
  const unmute = s.toggleMicrophone();
  s.channel.onclose();
  await unmute;
  s.close();
  assert.equal(s.stop.mock.callCount(), 2);
  assert.equal(s.onClose.mock.callCount(), 1);
  assert.equal(s.peerClose.mock.callCount(), 1);
  assert.equal(s.replaceTrack.mock.callCount(), 0);
});

test("a peer that never opens times out and cannot reopen the session", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const s = setup(t);
  s.setRemoteDescription.mock.mockImplementation(() => {});
  await s.start();
  t.mock.timers.tick(30_000);
  s.channel.onopen();
  assert.equal(s.onClose.mock.callCount(), 1);
  assert.match(s.onClose.mock.calls[0].arguments[0], /timed out/);
  assert.equal(s.onOpen.mock.callCount(), 0);
  assert.equal(s.stop.mock.callCount(), 1);
  assert.equal(s.peerClose.mock.callCount(), 1);
});

test("a rejected offer releases the microphone without exposing upstream details", async (t) => {
  const s = setup(t);
  s.fetch.mock.mockImplementation(
    async () => new Response("private", { status: 429 }),
  );
  await s.start();
  assert.equal(s.setRemoteDescription.mock.callCount(), 0);
  assert.match(s.onClose.mock.calls[0].arguments[0], /rate limit/);
  assert.doesNotMatch(s.onClose.mock.calls[0].arguments[0], /private/);
  assert.equal(s.stop.mock.callCount(), 1);
  assert.equal(s.peerClose.mock.callCount(), 1);
});

test("brief network changes recover but a sustained outage releases the mic", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const s = setup(t);
  await s.start();
  s.changeState("disconnected");
  t.mock.timers.tick(1_000);
  s.changeState("connected");
  t.mock.timers.tick(10_000);
  assert.equal(s.stop.mock.callCount(), 0);
  s.changeState("disconnected");
  t.mock.timers.tick(10_000);
  assert.equal(s.stop.mock.callCount(), 1);
  assert.equal(s.peerClose.mock.callCount(), 1);
});

test("simultaneous unmute requests acquire one microphone and allow retry after failure", async (t) => {
  const s = setup(t);
  await s.start();
  await s.toggleMicrophone();
  s.replaceTrack.mock.mockImplementationOnce(async () => {
    throw new Error("track rejected");
  });
  await Promise.all([s.toggleMicrophone(), s.toggleMicrophone()]);
  assert.equal(s.getUserMedia.mock.callCount(), 2);
  assert.equal(s.stop.mock.callCount(), 2);
  assert.equal(s.onError.mock.callCount(), 1);
  await s.toggleMicrophone();
  assert.equal(s.getUserMedia.mock.callCount(), 3);
  assert.deepEqual(s.onMicrophone.mock.calls.at(-1)?.arguments, [true]);
});

test("capture can be muted before the data channel opens and stays muted on open", async (t) => {
  const s = setup(t);
  s.channel.readyState = "connecting";
  s.setRemoteDescription.mock.mockImplementation(() => {});
  await s.start();
  assert.equal(s.onOpen.mock.callCount(), 0);
  assert.deepEqual(s.onMicrophone.mock.calls[0].arguments, [true]);
  await s.toggleMicrophone();
  assert.equal(s.stop.mock.callCount(), 1);
  s.channel.readyState = "open";
  s.channel.onopen();
  assert.deepEqual(
    s.onMicrophone.mock.calls.map((c) => c.arguments),
    [[true], [false]],
  );
  assert.equal(s.getUserMedia.mock.callCount(), 1);
  assert.equal(s.onOpen.mock.callCount(), 1);
});
