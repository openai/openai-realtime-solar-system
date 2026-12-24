import { parsePosition } from "@/lib/coordinates";

const stationId = 25544; // NORAD catalog number for the ISS

export async function GET(request: Request) {
  try {
    const response = await fetch(
      `https://api.wheretheiss.at/v1/satellites/${stationId}`,
      {
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(8_000)]),
      },
    );
    if (!response.ok) throw new Error("ISS lookup failed");
    const data = await response.json();
    if (data?.id !== stationId) throw new Error("Unexpected satellite");
    return Response.json(parsePosition(data), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return Response.json(
      { error: "Failed to fetch ISS position" },
      { status: 502 },
    );
  }
}
