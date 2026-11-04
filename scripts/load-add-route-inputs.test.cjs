const assert = require("node:assert/strict");
const fs = require("node:fs");

const form = fs.readFileSync("src/app/loads/add-load-form.tsx", "utf8");
const editor = fs.readFileSync("src/app/loads/load-stops-editor.tsx", "utf8");

// Pickup and delivery locations should only be entered in their route cards.
assert.doesNotMatch(form, /label="Pickup City, State \*"/);
assert.doesNotMatch(form, /label="Delivery City, State \*"/);
assert.match(editor, /label="City\/state \*"/);
assert.match(editor, /ZIP code/);
assert.match(editor, /zipCode/);
assert.doesNotMatch(editor, /City \/ State|ZIP code<\/button>/);
assert.match(editor, /Pickup · A/);
assert.match(editor, /Delivery · B/);

// A two-endpoint route is the default; added stops remain optional and ordered.
assert.match(form, /function emptyRoute\(\): LoadStop\[\]/);
assert.match(editor, /\+ Add stop/);
assert.match(editor, /next\.splice\(next\.length - 1, 0, createEmptyLoadStop\(\)\)/);

// Legacy endpoint columns and structured route data are derived from one route.
assert.match(form, /normalizeUsLocationOrZip\(effectiveStops\[0\]/);
assert.match(form, /legacyLoadEndpoints\(effectiveStops\)/);
assert.match(form, /route_stops: effectiveStops/);
assert.match(form, /routeStopsRef\.current\.map/);
assert.match(form, /routeMileageKey\(routeStops\)/);
assert.match(form, /Loaded Miles will recalculate automatically/);
assert.match(form, /routeLocationsAreReady\(routeStops\)/);
assert.match(form, /void calculateLoadedMiles\(\)/);
assert.match(form, /}, 1000\)/);
assert.doesNotMatch(form, /Calculate Loaded Miles/);
assert.match(form, /pickup: pickup\.value/);
assert.match(form, /delivery: delivery\.value/);

console.log("PASS Add Load uses one A-to-B route with optional intermediate stops");
