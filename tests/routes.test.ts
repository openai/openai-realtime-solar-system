import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { GET as getPosition } from "@/app/api/iss/route";
import { POST as createCall } from "@/app/api/session/route";
import { INSTRUCTIONS, TOOLS } from "@/lib/config";

const originalEnv = process.env;
const offer = "v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n";
const answer = "v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\na=sendrecv\r\n";

function sessionRequest(body = offer, headers = {}) {
  return new Request("http://localhost/api/session", {
    method: "POST",
    body,
    headers: { "content-type": "application/sdp", ...headers },
  });
}

beforeEach(() => {
  process.env = { ...originalEnv, OPENAI_API_KEY: "test-server-key" };
  delete process.env.OPENAI_BASE_URL;
});
afterEach(() => {
  process.env = originalEnv;
});

test("invalid offers and a missing key fail before calling OpenAI", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.error(),
  );
  for (const [request, status] of [
    [sessionRequest(""), 400],
    [sessionRequest("v=0\r\nm=video 9"), 400],
    [sessionRequest(offer, { "content-type": "text/plain" }), 415],
    [sessionRequest(offer, { "sec-fetch-site": "cross-site" }), 403],
    [sessionRequest(offer + "a".repeat(65_536)), 413],
  ] as const) {
    assert.equal((await createCall(request)).status, status);
  }
  delete process.env.OPENAI_API_KEY;
  const response = await createCall(sessionRequest());
  assert.equal(response.status, 500);
  assert.equal(fetch.mock.callCount(), 0);
});

test("the SDK sends the offer and full session together and returns only SDP", async (t) => {
  const fetch = t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response(answer, {
        headers: { "Content-Type": "application/sdp", "X-Private": "secret" },
      }),
  );
  const response = await createCall(
    sessionRequest(offer, { "sec-fetch-site": "same-origin" }),
  );
  // The SDK probes FormData support with a local data URL.
  const calls = fetch.mock.calls.filter(
    ({ arguments: [url] }) => url !== "data:,",
  );
  assert.equal(calls.length, 1);
  const [input, init] = calls[0].arguments;
  assert.ok(input);
  const request = new Request(input, init);
  assert.equal(request.url, "https://api.openai.com/v1/realtime/calls");
  assert.equal(request.method, "POST");
  assert.equal(request.headers.get("authorization"), "Bearer test-server-key");
  assert.equal(request.headers.get("accept"), "application/sdp");
  const form = await request.formData();
  assert.equal(form.get("sdp"), offer);
  assert.deepEqual(JSON.parse(String(form.get("session"))), {
    type: "realtime",
    model: "gpt-realtime-2.1",
    reasoning: { effort: "low" },
    parallel_tool_calls: true,
    audio: { output: { voice: "marin" } },
    instructions: INSTRUCTIONS,
    tools: TOOLS,
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("content-type"), "application/sdp");
  assert.equal(response.headers.has("x-private"), false);
  assert.equal(await response.text(), answer);
});

test("SDK errors are sanitized and call creation is never retried", async (t) => {
  for (const status of [200, 401, 429, 503]) {
    const fetch = t.mock.method(
      globalThis,
      "fetch",
      async (url: RequestInfo | URL) =>
        url === "data:,"
          ? new Response()
          : Response.json(
              { error: { message: "sensitive upstream detail" } },
              { status },
            ),
    );
    const response = await createCall(sessionRequest());
    assert.equal(response.status, status === 429 ? 429 : 502);
    assert.doesNotMatch(await response.text(), /sensitive|test-server-key/);
    assert.equal(
      fetch.mock.calls.filter(({ arguments: [url] }) => url !== "data:,")
        .length,
      1,
    );
    fetch.mock.restore();
  }
});

const issRequest = () => new Request("http://localhost/api/iss");

test("the ISS route requests the station over HTTPS and returns only coordinates", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      id: 25544,
      latitude: 12.34,
      longitude: -56.78,
      altitude: 430,
    }),
  );
  const response = await getPosition(issRequest());
  const [url, init] = fetch.mock.calls[0].arguments;
  assert.equal(url, "https://api.wheretheiss.at/v1/satellites/25544");
  assert.equal(init?.redirect, "error");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await response.json(), {
    latitude: 12.34,
    longitude: -56.78,
  });
});

test("the ISS route rejects upstream failures, other satellites and invalid coordinates", async (t) => {
  for (const data of [
    Response.error(),
    new Response("rate limited", { status: 429 }),
    Response.json({ id: 123, latitude: 1, longitude: 2 }),
    Response.json({ id: 25544 }),
    Response.json({ id: 25544, latitude: "invalid", longitude: 0 }),
    Response.json({ id: 25544, latitude: -90.001, longitude: 180 }),
  ]) {
    const fetch = t.mock.method(globalThis, "fetch", async () => data);
    const response = await getPosition(issRequest());
    assert.equal(response.status, 502);
    assert.deepEqual(await response.json(), {
      error: "Failed to fetch ISS position",
    });
    fetch.mock.restore();
  }
});
