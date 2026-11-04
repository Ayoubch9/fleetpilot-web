const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const vm = require("node:vm");

function transpile(file, requireMap = {}, processValue = process) {
  const source = fs.readFileSync(file, "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  const cjs = { exports: {} };
  vm.runInNewContext(output, {
    module: cjs,
    exports: cjs.exports,
    require(id) {
      if (id in requireMap) return requireMap[id];
      return require(id);
    },
    process: processValue,
    AbortSignal,
    URLSearchParams,
    console,
  });
  return cjs.exports;
}

const domain = transpile("src/lib/load-domain.ts", {
  "@/lib/fleetpilot-week": {
    monday: (date) => date,
    parseDate: () => null,
    dbDate: () => "",
  },
  "@/lib/fixed-expense-rate": transpile("src/lib/fixed-expense-rate.ts"),
});
const { calculateLoadRouteMileage, LoadRouteMileageError } = transpile(
  "src/lib/load-route-mileage.ts",
  { "@/lib/load-domain": domain }
);

async function testRouteMileageUsesOrderedStopsAndTruckProfile() {
  const calls = [];
  const coordinateByLocation = {
    "28214": [-80.96, 35.27],
    "28269": [-80.84, 35.22],
  };
  const fetcher = async (url, init) => {
    calls.push({ url, init });
    if (url.includes("/pelias/v1/search?")) {
      const params = new URL(url).searchParams;
      const location = params.get("text");
      return {
        ok: true,
        json: async () => ({
          features: [{ geometry: { coordinates: coordinateByLocation[location] } }],
        }),
      };
    }
    return {
      ok: true,
      json: async () => ({
        routes: [{ summary: { distance: 160934.4 } }],
      }),
    };
  };

  const result = await calculateLoadRouteMileage(
    [
      { location: "Charlotte, NC", zipCode: "28214" },
      { location: "Charlotte, NC", zipCode: "28269" },
      { location: "Charlotte, NC", zipCode: "28214" },
    ],
    "test-only-key",
    fetcher
  );
  const geocodingCalls = calls.filter((call) => call.url.includes("/pelias/v1/search?"));
  const routeCall = calls.find((call) => call.url.includes("/directions/driving-hgv/json"));
  const body = JSON.parse(routeCall.init.body);

  assert.equal(geocodingCalls.length, 2, "repeated stop locations should geocode once per request");
  assert.ok(geocodingCalls.every((call) => call.url.startsWith("https://api.heigit.org/pelias/v1/search?")));
  assert.ok(geocodingCalls.every((call) => call.init.headers.Authorization === "test-only-key"));
  assert.deepEqual(geocodingCalls.map((call) => new URL(call.url).searchParams.get("text")).sort(), ["28214", "28269"]);
  assert.equal(body.coordinates.length, 3);
  assert.deepEqual(body.coordinates, [coordinateByLocation["28214"], coordinateByLocation["28269"], coordinateByLocation["28214"]]);
  assert.equal(result.roundedMiles, 100);
  assert.equal(result.stopCount, 3);
}

async function testBadLocationsAndProviderErrors() {
  let calls = 0;
  const fetcher = async () => {
    calls++;
    return { ok: true, json: async () => ({ features: [] }) };
  };

  await assert.rejects(
    calculateLoadRouteMileage([
      { location: "28A14" },
      { location: "Atlanta, GA" },
    ], "key", fetcher),
    (error) => error instanceof LoadRouteMileageError && error.code === "INVALID_LOCATION"
  );
  assert.equal(calls, 0, "invalid locations must fail before external requests");

  await assert.rejects(
    calculateLoadRouteMileage([
      { location: "Charlotte, NC", zipCode: "28214" },
      { location: "Charlotte, NC", zipCode: "28269" },
    ], "key", fetcher),
    (error) => error instanceof LoadRouteMileageError && error.code === "LOCATION_NOT_FOUND"
  );

  await assert.rejects(
    calculateLoadRouteMileage([
      { location: "Charlotte, NC", zipCode: "28214" },
      { location: "Charlotte, NC", zipCode: "28269" },
    ], "key", async () => ({ ok: false, json: async () => ({}) })),
    (error) => error instanceof LoadRouteMileageError && error.code === "PROVIDER_ERROR"
  );
}

async function testCityOnlyRouteStillWorksWithoutZipCodes() {
  const coordinateByLocation = {
    "Charlotte, NC": [-80.84, 35.22],
    "Atlanta, GA": [-84.39, 33.75],
  };
  const fetcher = async (url) => {
    if (url.includes("/pelias/v1/search?")) {
      const location = new URL(url).searchParams.get("text");
      return { ok: true, json: async () => ({ features: [{ geometry: { coordinates: coordinateByLocation[location] } }] }) };
    }
    return { ok: true, json: async () => ({ routes: [{ summary: { distance: 80467.2 } }] }) };
  };
  const result = await calculateLoadRouteMileage(
    [{ location: "Charlotte, NC" }, { location: "Atlanta, GA" }],
    "test-only-key",
    fetcher
  );
  assert.equal(result.roundedMiles, 50);
}

async function testApiAuthenticationAndMissingKeyFallback() {
  let user = null;
  let routeMileageCalls = 0;
  let routedStops = null;
  let routedApiKey = "";
  const routeEnvironment = {};
  const entitlement = async () => ({ allowed: true });
  const createSupabase = async () => ({
    auth: { getUser: async () => ({ data: { user } }) },
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: { company_id: "company-1" } }) }),
      }),
    }),
  });
  const NextResponse = {
    json(data, init = {}) {
      return { data, status: init.status || 200 };
    },
  };
  const route = transpile(
    "src/app/api/loads/route-miles/route.ts",
    {
      "next/server": { NextResponse },
      "@/lib/beta-access": { getMileVoxaAccessEntitlement: entitlement },
      "@/lib/supabase/server": { createClient: createSupabase },
      "@/lib/load-route-mileage": {
        calculateLoadRouteMileage: async (stops, apiKey) => {
          routeMileageCalls++;
          routedApiKey = apiKey;
          routedStops = stops;
          return { roundedMiles: 1, miles: 1, stopCount: 2 };
        },
        LoadRouteMileageError,
      },
    },
    { env: routeEnvironment }
  );

  const routeStops = [
    { location: "Charlotte, NC", zipCode: "28214" },
    { location: "Charlotte, NC", zipCode: "28269" },
  ];
  const unauthenticated = await route.POST({ json: async () => ({ stops: routeStops }) });
  assert.equal(unauthenticated.status, 401);
  assert.equal(routeMileageCalls, 0);

  user = { id: "user-1", created_at: "2026-01-01T00:00:00.000Z" };
  const missingKey = await route.POST({ json: async () => ({ stops: routeStops }) });
  assert.equal(missingKey.status, 503);
  assert.match(missingKey.data.error, /enter Loaded Miles manually/i);
  assert.equal(routeMileageCalls, 0);

  const invalidLocations = await route.POST({ json: async () => ({ stops: routeStops.slice(0, 1) }) });
  assert.equal(invalidLocations.status, 400, "the API must validate stop count before checking provider configuration");
  assert.equal(routeMileageCalls, 0);

  const invalidZip = await route.POST({ json: async () => ({ stops: [{ ...routeStops[0], zipCode: "1234" }, routeStops[1]] }) });
  assert.equal(invalidZip.status, 400, "the API must reject incomplete ZIP values before calling the provider");
  assert.equal(routeMileageCalls, 0);

  routeEnvironment.OPENROUTESERVICE_API_KEY = "test-only-key";
  const successfulRequest = await route.POST({ json: async () => ({ stops: routeStops }) });
  assert.equal(successfulRequest.status, 200);
  assert.equal(routeMileageCalls, 1);
  assert.equal(routedApiKey, "test-only-key");
  assert.equal(routedStops[0].zipCode, "28214");
  assert.equal(successfulRequest.data.loadedMiles, 1);
}

async function testZipMigrationIsAdditive() {
  const sql = fs.readFileSync("supabase_load_zip_location_setup.sql", "utf8");
  assert.match(sql, /cleaned ~ '\^\[0-9\]\{5\}\$'/);
  assert.match(sql, /milevoxa_valid_us_state_code/);
  assert.doesNotMatch(sql, /create policy|drop policy|disable row level security|update public\.loads/i);
  assert.doesNotMatch(sql, /net profit|revenue fee|mileage fee/i);
}

(async () => {
  await testRouteMileageUsesOrderedStopsAndTruckProfile();
  await testBadLocationsAndProviderErrors();
  await testCityOnlyRouteStillWorksWithoutZipCodes();
  await testApiAuthenticationAndMissingKeyFallback();
  await testZipMigrationIsAdditive();
  console.log("PASS free truck-routing estimate, ZIP validation, authenticated API, and additive migration");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
