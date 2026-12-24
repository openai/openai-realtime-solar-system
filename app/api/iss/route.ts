// Fetch the ISS position
export async function GET() {
  try {
    const response = await fetch("http://api.open-notify.org/iss-now.json");
    if (!response.ok) {
      console.error("Failed to fetch ISS position", response);
      return Response.json(
        { error: "Failed to fetch ISS position" },
        { status: response.status },
      );
    }
    const data = await response.json();
    return Response.json(data.iss_position);
  } catch (error) {
    console.error("Failed to fetch ISS location:", error);
    return Response.json(
      { error: "Failed to fetch ISS position" },
      { status: 500 },
    );
  }
}
