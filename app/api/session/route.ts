import OpenAI from "openai";
import { INSTRUCTIONS, MODEL, TOOLS, VOICE } from "@/lib/config";

const maxOfferBytes = 64 * 1024;

function failure(status: number, error: string) {
  return Response.json(
    { error },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

// Bound chunked requests too. Normal browser offers are only a few kilobytes.
async function readOffer(body: ReadableStream<Uint8Array>) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let sdp = "";
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) return sdp + decoder.decode();
    size += value.byteLength;
    if (size > maxOfferBytes) {
      await reader.cancel();
      return null;
    }
    sdp += decoder.decode(value, { stream: true });
  }
}

function isAudioSdp(sdp: string) {
  return /^v=0\r?\n/.test(sdp) && /^m=audio /m.test(sdp);
}

export async function POST(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin")
    return failure(403, "Cross-origin request");
  const type = request.headers
    .get("content-type")
    ?.split(";")[0]
    .trim()
    .toLowerCase();
  if (type !== "application/sdp")
    return failure(415, "Expected application/sdp");
  if (!request.body) return failure(400, "Missing offer");
  const sdp = await readOffer(request.body).catch(() => "");
  if (sdp === null) return failure(413, "Offer too large");
  if (!isAudioSdp(sdp)) return failure(400, "Invalid audio offer");

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return failure(500, "OPENAI_API_KEY is not configured");

  try {
    // Retrying a call creation can open a second session.
    const client = new OpenAI({ apiKey, timeout: 15_000, maxRetries: 0 });
    const response = await client.realtime.calls.create(
      {
        sdp,
        session: {
          type: "realtime",
          model: MODEL,
          reasoning: { effort: "low" },
          parallel_tool_calls: true,
          audio: { output: { voice: VOICE } },
          instructions: INSTRUCTIONS,
          tools: TOOLS,
        },
      },
      { signal: request.signal },
    );
    const answer = await response.text();
    if (!isAudioSdp(answer)) return failure(502, "Invalid audio answer");
    return new Response(answer, {
      headers: {
        "Content-Type": "application/sdp",
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    const status =
      error instanceof OpenAI.APIError && error.status === 429 ? 429 : 502;
    return failure(status, "Failed to start Realtime session");
  }
}
