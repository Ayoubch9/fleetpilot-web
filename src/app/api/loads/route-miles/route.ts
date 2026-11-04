import { NextResponse } from "next/server";
import { getMileVoxaAccessEntitlement } from "@/lib/beta-access";
import { createClient } from "@/lib/supabase/server";
import {
  calculateLoadRouteMileage,
  LoadRouteMileageError,
} from "@/lib/load-route-mileage";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const { data: membership } = await supabase
    .from("company_members")
    .select("company_id")
    .eq("user_id", user.id)
    .maybeSingle();

  if (!membership?.company_id) {
    return NextResponse.json(
      { error: "No MileVoxa company is linked to this account." },
      { status: 403 }
    );
  }

  const entitlement = await getMileVoxaAccessEntitlement(
    supabase,
    membership.company_id,
    user.created_at
  );
  if (!entitlement.allowed) {
    return NextResponse.json(
      { error: "Your MileVoxa access is not active." },
      { status: 403 }
    );
  }

  const body = await request.json().catch(() => null);
  const stops = Array.isArray(body?.stops) ? body.stops : [];
  if (
    stops.length < 2 ||
    stops.length > 20 ||
    stops.some((stop: unknown) => {
      if (!stop || typeof stop !== "object") return true;
      const value = stop as { location?: unknown; zipCode?: unknown };
      return (
        typeof value.location !== "string" ||
        value.location.trim().length > 100 ||
        (value.zipCode !== undefined && typeof value.zipCode !== "string") ||
        (typeof value.zipCode === "string" && value.zipCode.trim().length > 5) ||
        (typeof value.zipCode === "string" && value.zipCode.trim() !== "" && !/^\d{5}$/.test(value.zipCode.trim()))
      );
    })
  ) {
    return NextResponse.json(
      { error: "Provide 2 to 20 load stops with a City/State and optional ZIP code." },
      { status: 400 }
    );
  }

  const apiKey = process.env.OPENROUTESERVICE_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "Route estimates are not configured yet. Enter Loaded Miles manually." },
      { status: 503 }
    );
  }

  try {
    const route = await calculateLoadRouteMileage(
      stops.map((stop: { location: string; zipCode?: string }) => ({
        location: stop.location.trim(),
        zipCode: stop.zipCode?.trim() || "",
      })),
      apiKey
    );
    return NextResponse.json({
      loadedMiles: route.roundedMiles,
      routeMiles: route.miles,
      stopCount: route.stopCount,
      provider: "OpenRouteService / OpenStreetMap",
    });
  } catch (error) {
    if (error instanceof LoadRouteMileageError) {
      const status =
        error.code === "INVALID_LOCATION" ? 400 :
        error.code === "LOCATION_NOT_FOUND" ? 422 : 502;
      return NextResponse.json({ error: error.message }, { status });
    }
    return NextResponse.json(
      { error: "Could not estimate this route. Enter Loaded Miles manually." },
      { status: 502 }
    );
  }
}
