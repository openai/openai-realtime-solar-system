import { parsePosition } from "@/lib/coordinates";

export async function GET(request: Request) {
  try {
    const response = await fetch("http://api.open-notify.org/iss-now.json", {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(8_000)]),
    });
    if (!response.ok) throw new Error("ISS lookup failed");
    const data = await response.json();
    return Response.json(parsePosition(data.iss_position), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return Response.json(
      { error: "Failed to fetch ISS position" },
      { status: 502 },
    );
  }
}
