// The wall's rules: node --test src/model.test.ts (Node 24 strips the types itself)
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildTabs, place, roomsOf, readings, initialsFor, tabOfLabel, relabel, shortName, decodeEntities, roomIcon, SECURITY, TASKS, HIDDEN, roomless, pickWeather, securityIssues, binaryWord, tabNamed, shownKey, type PlaceInput, isGuarded,
} from "./model.ts";

const floors = [
  { floor_id: "lower_floor", name: "Lower floor", level: -1 },
  { floor_id: "entrance_floor", name: "Entrance floor", level: 0 },
];
const tabs = buildTabs(floors);

function house(): PlaceInput {
  return {
    tabs,
    areas: {
      hall: { area_id: "hall", name: "Hall", floor_id: "entrance_floor" },
      living_room: { area_id: "living_room", name: "Living Room", floor_id: "entrance_floor" },
      lower_hall: { area_id: "lower_hall", name: "Lower hall", floor_id: "lower_floor" },
      shed: { area_id: "shed", name: "Shed", floor_id: null },
    },
    devices: {
      door: { id: "door", name: "Test door", name_by_user: null, area_id: "hall", labels: [] },
      far: { id: "far", name: "Far lock", name_by_user: null, area_id: null, labels: [] },
      lamp: { id: "lamp", name: "Living Room Lamp", name_by_user: null, area_id: "living_room", labels: [] },
      tv: { id: "tv", name: "42&quot; TV", name_by_user: null, area_id: "living_room", labels: ["l_lower"] },
      vac: { id: "vac", name: "Robot vacuum", name_by_user: null, area_id: "living_room", labels: ["l_hide"] },
      sensor: { id: "sensor", name: "Hall sensor", name_by_user: null, area_id: "hall", labels: [] },
      shedlamp: { id: "shedlamp", name: "Shed lamp", name_by_user: null, area_id: "shed", labels: [] },
      off: { id: "off", name: "Off lamp", name_by_user: null, area_id: "hall", labels: [], disabled_by: "user" },
    },
    entities: {
      "lock.door": { entity_id: "lock.door", device_id: "door", labels: [] },
      "binary_sensor.door": { entity_id: "binary_sensor.door", device_id: "door", labels: [] },
      "button.door_wake": { entity_id: "button.door_wake", device_id: "door", labels: [] },
      "lock.far": { entity_id: "lock.far", device_id: "far", labels: [] },
      "light.lamp": { entity_id: "light.lamp", device_id: "lamp", labels: [] },
      "switch.lamp_child_lock": { entity_id: "switch.lamp_child_lock", device_id: "lamp", labels: [], entity_category: "config" },
      "media_player.tv": { entity_id: "media_player.tv", device_id: "tv", labels: [] },
      "vacuum.robot": { entity_id: "vacuum.robot", device_id: "vac", labels: [] },
      "sensor.hall_t": { entity_id: "sensor.hall_t", device_id: "sensor", labels: [] },
      "sensor.hall_h": { entity_id: "sensor.hall_h", device_id: "sensor", labels: [] },
      "light.shed": { entity_id: "light.shed", device_id: "shedlamp", labels: [] },
      "light.off": { entity_id: "light.off", device_id: "off", labels: [] },
      "light.hidden": { entity_id: "light.hidden", labels: [], hidden: true, area_id: "hall" },
      "scene.evening": { entity_id: "scene.evening", labels: ["l_tasks"] },
    },
    states: {
      "lock.door": { entity_id: "lock.door", state: "locked", attributes: {} },
      "binary_sensor.door": { entity_id: "binary_sensor.door", state: "off", attributes: { device_class: "door" } },
      "button.door_wake": { entity_id: "button.door_wake", state: "unknown", attributes: {} },
      "lock.far": { entity_id: "lock.far", state: "unlocked", attributes: {} },
      "light.lamp": { entity_id: "light.lamp", state: "on", attributes: {} },
      "switch.lamp_child_lock": { entity_id: "switch.lamp_child_lock", state: "off", attributes: {} },
      "media_player.tv": { entity_id: "media_player.tv", state: "off", attributes: {} },
      "vacuum.robot": { entity_id: "vacuum.robot", state: "docked", attributes: {} },
      "sensor.hall_t": { entity_id: "sensor.hall_t", state: "20.46", attributes: { device_class: "temperature", unit_of_measurement: "°C" } },
      "sensor.hall_h": { entity_id: "sensor.hall_h", state: "44.6", attributes: { device_class: "humidity", unit_of_measurement: "%" } },
      "light.shed": { entity_id: "light.shed", state: "off", attributes: {} },
      "light.off": { entity_id: "light.off", state: "off", attributes: {} },
      "light.hidden": { entity_id: "light.hidden", state: "off", attributes: {} },
      "scene.evening": { entity_id: "scene.evening", state: "unknown", attributes: {} },
    },
    labels: {
      l_lower: { label_id: "l_lower", name: "Wall: Lower floor" },
      l_hide: { label_id: "l_hide", name: "Wall: Hidden" },
      l_tasks: { label_id: "l_tasks", name: "Wall:Tasks" },
      other: { label_id: "other", name: "Kitchen stuff" },
    },
  };
}

const byKey = (input: PlaceInput) => Object.fromEntries(place(input).map((p) => [p.key, p]));

test("tabs are the floors highest first, then Tasks and Security", () => {
  assert.deepEqual(tabs.map((t) => t.key), ["entrance_floor", "lower_floor", TASKS, SECURITY]);
  assert.equal(tabs[0].title, "Entrance floor");
});

test("a device lives on its room's floor", () => {
  const p = byKey(house());
  assert.equal(p.lamp.tab, "entrance_floor");
  assert.equal(p.lamp.why, "floor");
  assert.deepEqual(p.lamp.entities, ["light.lamp"], "the settings switch is not shown");
});

test("locks and door sensors go to Security, the lock as the device's face", () => {
  const p = byKey(house());
  assert.equal(p.door.tab, SECURITY);
  assert.equal(p.door.why, "type");
  assert.equal(p.door.primary, "lock.door");
  assert.deepEqual(p.door.entities, ["lock.door", "binary_sensor.door"], "the wake button is not shown");
});

test("a device with no room in this house is not shown (a lock from somewhere else)", () => {
  const p = byKey(house());
  assert.equal(p.far.tab, null);
  assert.equal(p.far.why, "no-room");
});

test("a Wall label moves a device, Wall: Hidden takes it off, and labels match loosely", () => {
  const p = byKey(house());
  assert.equal(p.tv.tab, "lower_floor");
  assert.equal(p.tv.why, "label");
  assert.equal(p.tv.name, '42" TV');
  assert.equal(p.vac.tab, null);
  assert.equal(p.vac.why, "hidden");
  assert.equal(p["scene.evening"].tab, TASKS, "an entity without a device and without a room, placed by its label");
});

test("a room without a floor keeps its devices off the floor tabs; hidden and disabled things never show", () => {
  const p = byKey(house());
  assert.equal(p.shedlamp.tab, null);
  assert.equal(p.shedlamp.why, "no-floor");
  assert.equal(p.off, undefined);
  assert.equal(p["light.hidden"], undefined);
});

test("rooms of a floor tab, with the room's readings", () => {
  const input = house();
  const rooms = roomsOf("entrance_floor", place(input), input);
  assert.deepEqual(rooms.map((r) => r.area.name), ["Hall", "Living Room"]);
  const hall = rooms.find((r) => r.area.area_id === "hall")!;
  assert.equal(hall.temperature, "20.5°C");
  assert.equal(hall.humidity, "45%");
});

test("labels: reading a wall label, and rewriting a device's labels for a new tab", () => {
  const input = house();
  assert.equal(tabOfLabel(input.labels.l_lower, tabs), "lower_floor");
  assert.equal(tabOfLabel(input.labels.l_hide, tabs), HIDDEN);
  assert.equal(tabOfLabel(input.labels.other, tabs), null);
  assert.equal(tabOfLabel({ label_id: "x", name: "Wall: Attic" }, tabs), null, "a floor that does not exist");
  assert.deepEqual(relabel(["other", "l_lower"], SECURITY, input.labels, "l_sec"), ["other", "l_sec"]);
  assert.deepEqual(relabel(["other", "l_lower"], null, input.labels, null), ["other"], "automatic: wall labels removed");
});

test("names and icons", () => {
  assert.equal(shortName("Living Room TV", "Living Room"), "TV");
  assert.equal(shortName("TV", "Living Room"), "TV");
  assert.equal(decodeEntities("42&quot; TV"), '42" TV');
  assert.equal(roomIcon({ area_id: "k", name: "Kitchen" }), "mdi:silverware-fork-knife");
  assert.equal(roomIcon({ area_id: "n", name: "Kids Room" }), "mdi:teddy-bear");
  assert.equal(roomIcon({ area_id: "x", name: "Mystery", icon: "mdi:star" }), "mdi:star");
});

test("a room named after a person takes its icon from Home Assistant", () => {
  assert.equal(roomIcon({ area_id: "a", name: "Alice Room" }), "mdi:home-outline");
  assert.equal(roomIcon({ area_id: "a", name: "Alice Room", icon: "mdi:teddy-bear" }), "mdi:teddy-bear");
});

test("a machine's temperature is not the room's; a thermostat's reading is", () => {
  const input = house();
  input.devices.printer = { id: "printer", name: "K2", name_by_user: null, area_id: "living_room", labels: [] };
  input.entities["light.k2"] = { entity_id: "light.k2", device_id: "printer", labels: [] };
  input.entities["sensor.k2_nozzle"] = { entity_id: "sensor.k2_nozzle", device_id: "printer", labels: [] };
  input.states["light.k2"] = { entity_id: "light.k2", state: "on", attributes: {} };
  input.states["sensor.k2_nozzle"] = { entity_id: "sensor.k2_nozzle", state: "50.2", attributes: { device_class: "temperature", unit_of_measurement: "°C" } };
  assert.equal(readings("living_room", input).temperature, undefined, "the printer's nozzle is not the living room");
  input.entities["climate.lr"] = { entity_id: "climate.lr", area_id: "living_room", labels: [] };
  input.states["climate.lr"] = { entity_id: "climate.lr", state: "heat", attributes: { current_temperature: 21.3 } };
  assert.equal(readings("living_room", input).temperature, "21.3°C");
});

test("initials grow until they differ", () => {
  assert.deepEqual(initialsFor(["Alice", "Albert", "Bob"]), ["Ali", "Alb", "B"]);
  assert.deepEqual(initialsFor(["Mary Jane", "Bob"]), ["MJ", "B"]);
});

test("an appliance probe hotter than a room is not the room's temperature", () => {
  const input = house();
  input.devices.fryer = { id: "fryer", name: "Airfryer", name_by_user: null, area_id: "living_room", labels: [] };
  input.entities["sensor.fryer_t"] = { entity_id: "sensor.fryer_t", device_id: "fryer", labels: [] };
  input.states["sensor.fryer_t"] = { entity_id: "sensor.fryer_t", state: "200", attributes: { device_class: "temperature", unit_of_measurement: "°C" } };
  assert.equal(readings("living_room", input).temperature, undefined);
});

test("a TV's tile is its Cast player: Android TV players are not shown unless a wall label asks", () => {
  const input = house();
  input.devices.cast = { id: "cast", name: "Living Room TV", name_by_user: null, area_id: "living_room", labels: [] };
  input.devices.remote = { id: "remote", name: "Living Room Google", name_by_user: null, area_id: "living_room", labels: [] };
  input.devices.bridge = { id: "bridge", name: "Living Room TV bridge", name_by_user: null, area_id: "living_room", labels: [] };
  input.entities["media_player.cast"] = { entity_id: "media_player.cast", device_id: "cast", labels: [], platform: "cast" };
  input.entities["media_player.remote"] = { entity_id: "media_player.remote", device_id: "remote", labels: [], platform: "androidtv_remote" };
  input.entities["media_player.bridge"] = { entity_id: "media_player.bridge", device_id: "bridge", labels: [], platform: "androidtv" };
  for (const id of ["media_player.cast", "media_player.remote", "media_player.bridge"]) input.states[id] = { entity_id: id, state: "off", attributes: {} };
  let p = byKey(input);
  assert.equal(p.cast.tab, "entrance_floor");
  assert.equal(p.remote, undefined);
  assert.equal(p.bridge, undefined);
  input.devices.remote.labels = ["l_lower"];
  p = byKey(input);
  assert.equal(p.remote.tab, "lower_floor", "a wall label brings it back");
});

test("a device with two things to work gets a tile for each (a two-gang switch, a fan with a light)", () => {
  const input = house();
  input.devices.gang = { id: "gang", name: "Wall switch", name_by_user: null, area_id: "hall", labels: [] };
  input.entities["light.gang_left"] = { entity_id: "light.gang_left", device_id: "gang", labels: [] };
  input.entities["light.gang_right"] = { entity_id: "light.gang_right", device_id: "gang", labels: [] };
  input.states["light.gang_left"] = { entity_id: "light.gang_left", state: "on", attributes: { friendly_name: "Wall switch Left" } };
  input.states["light.gang_right"] = { entity_id: "light.gang_right", state: "off", attributes: { friendly_name: "Wall switch Right" } };
  input.devices.fan = { id: "fan", name: "Ceiling fan", name_by_user: null, area_id: "living_room", labels: [] };
  input.entities["fan.ceiling"] = { entity_id: "fan.ceiling", device_id: "fan", labels: [] };
  input.entities["light.ceiling_fan"] = { entity_id: "light.ceiling_fan", device_id: "fan", labels: [] };
  input.states["fan.ceiling"] = { entity_id: "fan.ceiling", state: "off", attributes: { friendly_name: "Ceiling fan" } };
  input.states["light.ceiling_fan"] = { entity_id: "light.ceiling_fan", state: "on", attributes: { friendly_name: "Ceiling fan Light" } };
  const p = byKey(input);
  assert.equal(p.gang.primary, "light.gang_left");
  assert.equal(p.gang.name, "Wall switch Left");
  assert.equal(p["gang#light.gang_right"].primary, "light.gang_right");
  assert.equal(p["gang#light.gang_right"].name, "Wall switch Right");
  assert.equal(p.fan.primary, "light.ceiling_fan", "the light ranks first");
  assert.equal(p["fan#fan.ceiling"].domain, "fan", "and the fan has its own tile");
  assert.deepEqual(p.door.entities, ["lock.door", "binary_sensor.door"], "a lock with its door sensor stays one tile");
});

test("a thermometer with a settings entity still gives the room temperature (Hue motion sensors, calibration)", () => {
  const input = house();
  input.entities["number.hall_t_calibration"] = { entity_id: "number.hall_t_calibration", device_id: "sensor", labels: [], entity_category: "config" };
  input.states["number.hall_t_calibration"] = { entity_id: "number.hall_t_calibration", state: "0", attributes: {} };
  input.entities["switch.hall_motion_sensing"] = { entity_id: "switch.hall_motion_sensing", device_id: "sensor", labels: [], entity_category: "config" };
  assert.equal(readings("hall", input).temperature, "20.5°C");
});

test("a thermostat with no reading is no reading, not 0°C", () => {
  const input = house();
  input.entities["climate.hall"] = { entity_id: "climate.hall", area_id: "hall", labels: [] };
  input.states["climate.hall"] = { entity_id: "climate.hall", state: "heat", attributes: { current_temperature: null, current_humidity: null } };
  const r = readings("hall", input);
  assert.equal(r.temperature, "20.5°C", "the room's thermometer");
  assert.equal(r.humidity, "45%");
});

test("something put on a floor by a label without a room is shown on that floor", () => {
  const input = house();
  input.entities["script.goodnight"] = { entity_id: "script.goodnight", labels: ["l_lower"] };
  input.states["script.goodnight"] = { entity_id: "script.goodnight", state: "off", attributes: { friendly_name: "Goodnight" } };
  const placed = place(input);
  assert.deepEqual(roomless("lower_floor", placed).map((p) => p.key), ["script.goodnight"]);
  assert.deepEqual(roomsOf("lower_floor", placed, input).flatMap((r) => r.items.map((i) => i.key)), ["tv"], "rooms are as before");
});

test("the weather shown is the home one, not whichever loaded first", () => {
  const input = house();
  const w = (id: string) => ({ entity_id: id, state: "sunny", attributes: {} });
  const states = { "weather.elsewhere": w("weather.elsewhere"), "weather.forecast_home": w("weather.forecast_home") };
  assert.equal(pickWeather(states, input.entities, input.areas, input.labels), "weather.forecast_home");
  input.labels.l_weather = { label_id: "l_weather", name: "Wall: Weather" };
  input.entities["weather.elsewhere"] = { entity_id: "weather.elsewhere", labels: ["l_weather"] };
  assert.equal(pickWeather(states, input.entities, input.areas, input.labels), "weather.elsewhere", "a label decides");
  assert.equal(pickWeather({}, input.entities, input.areas, input.labels), undefined);
});

test("Security counts smoke, leaks and a triggered alarm, not only locks and doors", () => {
  const input = house();
  const items = [
    { key: "a", deviceId: null, name: "Dishwasher leak", areaId: "hall", entities: ["binary_sensor.leak"], primary: "binary_sensor.leak", domain: "binary_sensor", security: true, tab: SECURITY, why: "type" as const },
    { key: "b", deviceId: null, name: "House alarm", areaId: "hall", entities: ["alarm_control_panel.house"], primary: "alarm_control_panel.house", domain: "alarm_control_panel", security: true, tab: SECURITY, why: "type" as const },
    { key: "c", deviceId: null, name: "Front door", areaId: "hall", entities: ["lock.door", "binary_sensor.door"], primary: "lock.door", domain: "lock", security: true, tab: SECURITY, why: "type" as const },
  ];
  const states = { ...input.states,
    "binary_sensor.leak": { entity_id: "binary_sensor.leak", state: "on", attributes: { device_class: "moisture" } },
    "alarm_control_panel.house": { entity_id: "alarm_control_panel.house", state: "triggered", attributes: {} },
    "binary_sensor.door": { entity_id: "binary_sensor.door", state: "on", attributes: { device_class: "door" } },
  };
  assert.deepEqual(securityIssues(items, states).map((i) => i.kind), ["moisture", "triggered", "open"]);
  assert.equal(binaryWord("door", true), "open");
  assert.equal(binaryWord("moisture", false), "dry");
  assert.equal(binaryWord("smoke", true), "detected");
  assert.equal(binaryWord("motion", false), "clear");
});

test("a home tab is named by its key or its title", () => {
  assert.equal(tabNamed("lower_floor", tabs), "lower_floor");
  assert.equal(tabNamed("Lower floor", tabs), "lower_floor");
  assert.equal(tabNamed("tasks", tabs), TASKS);
  assert.equal(tabNamed("attic", tabs), null);
});

test("where devices live is worked out again only when what it reads changes", () => {
  const input = house();
  const before = shownKey(input.entities, input.states);
  const lamp = { ...input.states["light.lamp"], state: "off" };
  assert.equal(shownKey(input.entities, { ...input.states, "light.lamp": lamp }), before, "a light switching is not a reason");
  const rest = { ...input.states };
  delete rest["sensor.hall_t"];
  assert.notEqual(shownKey(input.entities, rest), before, "an entity going is");
});

test("a garage door asks first: it goes to Security, is counted when open, and is not a quick toggle (Q3-3)", () => {
  const tabs = buildTabs([{ floor_id: "ground", name: "Ground floor", level: 0, icon: null }]);
  const states = {
    "cover.garage_door": { entity_id: "cover.garage_door", state: "open", attributes: { device_class: "garage" } },
    "cover.blind": { entity_id: "cover.blind", state: "open", attributes: { device_class: "blind" } },
    "valve.water": { entity_id: "valve.water", state: "open", attributes: { device_class: "water" } },
  };
  const reg = (entity_id: string) => ({ entity_id, area_id: "hall", device_id: null, labels: [], hidden: false, entity_category: null, platform: "x" });
  const items = place({ tabs, areas: { hall: { area_id: "hall", name: "Hall", floor_id: "ground", icon: null } } as never, devices: {},
    entities: { "cover.garage_door": reg("cover.garage_door"), "cover.blind": reg("cover.blind"), "valve.water": reg("valve.water") } as never,
    states: states as never, labels: {} });
  const by = Object.fromEntries(items.map((i) => [i.primary, i]));
  assert.equal(by["cover.garage_door"].tab, SECURITY);
  assert.equal(by["valve.water"].tab, SECURITY);
  assert.equal(by["cover.blind"].tab, "ground");
  assert.equal(isGuarded("cover.blind", states["cover.blind"] as never), false);
  assert.deepEqual(securityIssues(items.filter((i) => i.tab === SECURITY), states as never).map((i) => i.kind), ["open"]);
});

test("a lock-status sensor reads Locked or Unlocked and counts when unlocked (Q3-6)", () => {
  assert.equal(binaryWord("lock", true), "unlocked");
  assert.equal(binaryWord("lock", false), "locked");
  const item = { key: "a", deviceId: null, name: "Side door", areaId: "hall", entities: ["binary_sensor.side"], primary: "binary_sensor.side",
    domain: "binary_sensor", security: true, tab: SECURITY, why: "type" as const };
  const state = (v: string) => ({ "binary_sensor.side": { entity_id: "binary_sensor.side", state: v, attributes: { device_class: "lock" } } });
  assert.deepEqual(securityIssues([item], state("on") as never), [{ kind: "unlocked", name: "Side door" }]);
  assert.deepEqual(securityIssues([item], state("off") as never), []);
});

test("one tile of a two-control device moves alone: its own wall label wins over the device's (Q3-5)", () => {
  const tabs = buildTabs([{ floor_id: "ground", name: "Ground floor", level: 0, icon: null }]);
  const reg = (entity_id: string, labels: string[]) => ({ entity_id, area_id: "hall", device_id: "fan1", labels, hidden: false, entity_category: null, platform: "x" });
  const states = { "light.fan_light": { entity_id: "light.fan_light", state: "off", attributes: {} }, "fan.ceiling": { entity_id: "fan.ceiling", state: "off", attributes: {} } };
  const input = (deviceLabels: string[], lightLabels: string[]) => ({ tabs, areas: { hall: { area_id: "hall", name: "Hall", floor_id: "ground", icon: null } } as never,
    devices: { fan1: { id: "fan1", name: "Ceiling fan", name_by_user: null, area_id: "hall", labels: deviceLabels, disabled_by: null } } as never,
    entities: { "light.fan_light": reg("light.fan_light", lightLabels), "fan.ceiling": reg("fan.ceiling", []) } as never, states: states as never,
    labels: { hide: { label_id: "hide", name: "Wall: Hidden" } } as never });
  const tabsOf = (items: ReturnType<typeof place>) => Object.fromEntries(items.map((i) => [i.primary, i.tab]));
  assert.deepEqual(tabsOf(place(input([], ["hide"]))), { "light.fan_light": null, "fan.ceiling": "ground" });
  assert.deepEqual(tabsOf(place(input(["hide"], []))), { "light.fan_light": null, "fan.ceiling": null });
});

