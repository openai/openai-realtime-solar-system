import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { GET as getPosition } from "@/app/api/iss/route";
import { GET as getSession } from "@/app/api/session/route";
import { REALTIME_CLIENT_SECRETS_URL } from "@/lib/constants";

const originalKey = process.env.OPENAI_API_KEY;

afterEach(() => {
  if (originalKey === undefined) delete process.env.OPENAI_API_KEY;
  else process.env.OPENAI_API_KEY = originalKey;
});

test("a missing OpenAI key fails before making a request", async (t) => {
  delete process.env.OPENAI_API_KEY;
  const request = t.mock.method(globalThis, "fetch", async () =>
    Response.error(),
  );

  const response = await getSession();

  assert.equal(request.mock.callCount(), 0);
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), {
    error: "OPENAI_API_KEY is not configured",
  });
});

test("the session route exchanges the server key for a short-lived client secret", async (t) => {
  process.env.OPENAI_API_KEY = "test-server-key";
  const secret = { value: "test-client-secret", expires_at: 123456 };
  const request = t.mock.method(globalThis, "fetch", async () =>
    Response.json(secret),
  );

  const response = await getSession();

  assert.equal(request.mock.callCount(), 1);
  const [url, init] = request.mock.calls[0].arguments;
  assert.equal(url, REALTIME_CLIENT_SECRETS_URL);
  assert.equal(init?.method, "POST");
  assert.equal(init?.cache, "no-store");
  assert.equal(
    new Headers(init?.headers).get("authorization"),
    "Bearer test-server-key",
  );
  assert.deepEqual(JSON.parse(String(init?.body)), {
    expires_after: { anchor: "created_at", seconds: 600 },
    session: {
      type: "realtime",
      model: "gpt-realtime-2.1",
      reasoning: { effort: "low" },
      parallel_tool_calls: true,
      audio: { output: { voice: "marin" } },
    },
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await response.json(), secret);
});

test("the session route forwards upstream errors", async (t) => {
  process.env.OPENAI_API_KEY = "test-server-key";
  const body = { error: { message: "Rate limited" } };
  t.mock.method(globalThis, "fetch", async () =>
    Response.json(body, { status: 429 }),
  );

  const response = await getSession();

  assert.equal(response.status, 429);
  assert.deepEqual(await response.json(), body);
});

test("the ISS route returns only the coordinates", async (t) => {
  const position = { latitude: "12.34", longitude: "-56.78" };
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ message: "success", iss_position: position }),
  );

  const response = await getPosition();

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), position);
});
