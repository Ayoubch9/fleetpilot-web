import { isUsZipCode, normalizeUsLocationOrZip } from "@/lib/load-domain";

const ORS_BASE_URL = "https://api.heigit.org";
const GEOCODER_BASE_URL = `${ORS_BASE_URL}/pelias/v1`;
const METERS_PER_MILE = 1609.344;

export class LoadRouteMileageError extends Error {
  constructor(
    message: string,
    public readonly code: "INVALID_LOCATION" | "LOCATION_NOT_FOUND" | "PROVIDER_ERROR"
  ) {
    super(message);
    this.name = "LoadRouteMileageError";
  }
}

export type LoadRouteMileageStop = {
  location: string;
  zipCode?: string;
};

type GeoJsonResponse = {
  features?: Array<{
    geometry?: { coordinates?: unknown };
  }>;
};

function asCoordinates(value: unknown): [number, number] | null {
  if (!Array.isArray(value) || value.length < 2) return null;
  const longitude = Number(value[0]);
  const latitude = Number(value[1]);
  if (
    !Number.isFinite(longitude) ||
    !Number.isFinite(latitude) ||
    longitude < -180 || longitude > 180 ||
    latitude < -90 || latitude > 90
  ) return null;
  return [longitude, latitude];
}

async function parseProviderJson(response: Response) {
  if (!response.ok) {
    throw new LoadRouteMileageError(
      "The route-mileage provider is temporarily unavailable.",
      "PROVIDER_ERROR"
    );
  }
  try {
    return await response.json();
  } catch {
    throw new LoadRouteMileageError(
      "The route-mileage provider returned an invalid response.",
      "PROVIDER_ERROR"
    );
  }
}

export async function calculateLoadRouteMileage(
  stops: LoadRouteMileageStop[],
  apiKey: string,
  fetcher: typeof fetch = fetch
) {
  if (stops.length < 2 || stops.length > 20) {
    throw new LoadRouteMileageError(
      "A route needs 2 to 20 locations.",
      "INVALID_LOCATION"
    );
  }

  const normalizedStops = stops.map((stop) => {
    const normalized = normalizeUsLocationOrZip(stop.location);
    if (!normalized.ok) {
      throw new LoadRouteMileageError(
        'Enter a valid U.S. city and state for each stop, such as "Atlanta, GA".',
        "INVALID_LOCATION"
      );
    }
    const zipCode = stop.zipCode?.trim() || "";
    if (zipCode && !isUsZipCode(zipCode)) {
      throw new LoadRouteMileageError(
        "Enter a valid five-digit ZIP code or leave the ZIP field blank.",
        "INVALID_LOCATION"
      );
    }
    const location = normalized.value;
    const lookup = zipCode || location;
    return { location, lookup, isZip: isUsZipCode(lookup) };
  });

  const uniqueLocations = [...new Set(normalizedStops.map((stop) => stop.lookup))];
  const coordinatesByLocation = new Map<string, [number, number]>();
  await Promise.all(uniqueLocations.map(async (location) => {
    const isZip = /^\d{5}$/.test(location);
    const params = new URLSearchParams({
      text: location,
      "boundary.country": "US",
      size: "1",
      layers: isZip ? "postalcode" : "locality",
    });
    let response: Response;
    try {
      response = await fetcher(`${GEOCODER_BASE_URL}/search?${params}`, {
        method: "GET",
        headers: { Authorization: apiKey },
        cache: "no-store",
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw new LoadRouteMileageError(
        "Could not reach the free route-mileage service. Try again or enter miles manually.",
        "PROVIDER_ERROR"
      );
    }
    const result = await parseProviderJson(response) as GeoJsonResponse;
    const coordinates = asCoordinates(result.features?.[0]?.geometry?.coordinates);
    if (!coordinates) {
      throw new LoadRouteMileageError(
        `Could not locate route stop: ${location}. Check the ZIP or city/state.`,
        "LOCATION_NOT_FOUND"
      );
    }
    coordinatesByLocation.set(location, coordinates);
  }));

  const coordinates = normalizedStops.map((stop) => coordinatesByLocation.get(stop.lookup)!);
  let routeResponse: Response;
  try {
    routeResponse = await fetcher(
      `${ORS_BASE_URL}/openrouteservice/v2/directions/driving-hgv/json`,
      {
        method: "POST",
        headers: {
          Authorization: apiKey,
          "Content-Type": "application/json",
        },
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
        body: JSON.stringify({
          coordinates,
          instructions: false,
          elevation: false,
        }),
      }
    );
  } catch {
    throw new LoadRouteMileageError(
      "Could not reach the free route-mileage service. Try again or enter miles manually.",
      "PROVIDER_ERROR"
    );
  }

  const result = await parseProviderJson(routeResponse) as {
    routes?: Array<{ summary?: { distance?: unknown } }>;
    features?: Array<{ properties?: { summary?: { distance?: unknown } } }>;
  };
  const distanceMeters = Number(
    result.routes?.[0]?.summary?.distance ??
    result.features?.[0]?.properties?.summary?.distance
  );
  if (!Number.isFinite(distanceMeters) || distanceMeters <= 0) {
    throw new LoadRouteMileageError(
      "The route-mileage provider could not calculate this route. Enter miles manually.",
      "PROVIDER_ERROR"
    );
  }

  return {
    distanceMeters,
    miles: distanceMeters / METERS_PER_MILE,
    roundedMiles: Math.round(distanceMeters / METERS_PER_MILE),
    stopCount: normalizedStops.length,
  };
}
