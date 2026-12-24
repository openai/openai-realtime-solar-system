export function isDecimal(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value) &&
    Number.isFinite(Number(value))
  );
}

function coordinate(value: unknown, limit: number) {
  const number = isDecimal(value) ? Number(value) : value;
  if (
    typeof number !== "number" ||
    !Number.isFinite(number) ||
    Math.abs(number) > limit
  ) {
    throw new Error("Invalid ISS coordinates");
  }
  return number;
}

export function parsePosition(position: unknown) {
  if (
    !position ||
    typeof position !== "object" ||
    !("latitude" in position) ||
    !("longitude" in position)
  ) {
    throw new Error("Missing ISS coordinates");
  }
  return {
    latitude: coordinate(position.latitude, 90),
    longitude: coordinate(position.longitude, 180),
  };
}
