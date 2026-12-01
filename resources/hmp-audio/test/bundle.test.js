const assert = require("node:assert");
const path = require("node:path");

const serverExports = new Map();
const serverHandlers = new Map();
const player = { id: 1, nickname: "Smoke", position: { x: 1, y: 2, z: 3 }, emit() {}, sendChat() {} };
const warnings = [];
const logger = { info() {}, warn(message) { warnings.push(message); }, error() {}, debug() {} };
let configured = {};
const router = { register() {}, handle() {} };
global.Exports = { register: (name, value) => serverExports.set(name, value) };
global.Imports = { get: (name) => {
    if (name !== "hmp-lib") throw new Error(`Unexpected import ${name}`);
    return {
        logger: { create: () => logger },
        text: { clean: (value) => String(value).trim() },
        config: { load: (_path, options) => ({ ...options.defaults, ...configured }), env: { boolean: (_value, fallback) => fallback } },
        command: { createRouter: () => router },
    };
} };
global.PlayerManager = { getAll: () => [player] };
global.Events = {
    on: (name, handler) => serverHandlers.set(name, handler),
    onClient: (name, handler) => serverHandlers.set(`client:${name}`, handler),
    emit() {},
};
let serverSoundId = 10;
global.Audio = {
    playSoundAt: () => ++serverSoundId,
    playSoundOnPlayer: () => ++serverSoundId,
    playSoundForPlayer: () => ++serverSoundId,
    playSoundForAll: () => ++serverSoundId,
    stopSound: () => true,
    stopEventFor: () => "",
    bankFor: () => "",
    loadBank() {},
    unloadBank() {},
};
const serverBundle = path.resolve(__dirname, "..", "dist", "server.js");
require(serverBundle);
assert.deepStrictEqual([...serverExports.keys()], ["sounds", "catalog", "banks", "dialogue", "status"]);
assert.strictEqual(serverExports.get("dialogue").current(), null);
assert.strictEqual(warnings.length, 0, "an unconfigured dialogue policy says nothing on an older host");
assert.ok(serverHandlers.has("client:hmp-audio:ready"));
assert.ok(serverHandlers.has("resourceStop"));
const serverHandle = serverExports.get("sounds").playAt({ resource: "smoke" }, "click", player.position);
assert.ok(serverHandle);
assert.strictEqual(serverExports.get("sounds").stop({ resource: "smoke" }, serverHandle), true);

// HogwartsMP 1.10 has no Audio.setDialoguePolicy: a configured dialogue is warned about and ignored.
configured = { dialogue: { world: false } };
delete require.cache[serverBundle];
require(serverBundle);
assert.ok(warnings.some((message) => message.includes("Audio.setDialoguePolicy")));
const host = { player: true, players: true, npcs: true, characters: true, world: true, floo: true };
global.Audio = {
    ...global.Audio,
    get dialoguePolicy() { return { ...host }; },
    setDialoguePolicy: (patch) => { Object.assign(host, patch); return true; },
};
delete require.cache[serverBundle];
require(serverBundle);
assert.strictEqual(host.world, false, "the configured dialogue is applied at start");
assert.strictEqual(serverExports.get("dialogue").set({ resource: "smoke" }, { floo: "nonverbal" }), true);
serverHandlers.get("resourceStop")("smoke");
assert.strictEqual(host.floo, true, "a stopped resource's hold is dropped");
serverHandlers.get("resourceStop")("hmp-audio");
assert.strictEqual(host.world, true, "stopping hmp-audio restores the host's own");

const clientExports = new Map();
const clientHandlers = new Map();
const clientEmits = [];
global.Exports = { register: (name, value) => clientExports.set(name, value) };
global.Imports = { get: () => ({ logger: { create: () => logger } }) };
global.Events = {
    on: (name, handler) => clientHandlers.set(name, handler),
    emitServer: (name, payload) => clientEmits.push({ name, payload }),
};
let clientSoundId = 20;
global.Audio = {
    playSound: () => ++clientSoundId,
    playSoundAt: () => ++clientSoundId,
    stopSound: () => true,
    stopEventFor: () => "",
    bankFor: () => "",
    loadBank: () => true,
    unloadBank: () => true,
};
require(path.resolve(__dirname, "..", "dist", "client.js"));
assert.deepStrictEqual([...clientExports.keys()], ["sounds", "catalog", "banks", "status"]);
assert.deepStrictEqual(clientEmits.map((entry) => entry.name), ["hmp-audio:ready"]);
assert.ok(clientHandlers.has("hmp-audio:catalog"));
assert.strictEqual(clientHandlers.get("hmp-audio:catalog")({ aliases: { custom: "Custom_Play" } }), undefined);
const localHandle = clientExports.get("sounds").play({ resource: "smoke" }, "custom");
assert.ok(localHandle);
clientHandlers.get("resourceStop")("smoke");
assert.strictEqual(clientExports.get("sounds").get(localHandle), null);
clientHandlers.get("resourceStop")("hmp-audio");

// Voice volume: the server's two keys turn the voices up and down by its step; a panel shows the
// percentage for a moment without taking focus, then hides and saves.
const views = new Map();
const volumes = [];
const bindings = new Map();
const timers = [];
let nextView = 0;
global.Voice = { setVolume: (volume) => volumes.push(volume) };
global.Key = {
    bind: (key, state, handler) => { if (key === "badkey") throw new Error("unknown key"); bindings.set(key, handler); return true; },
    unbind: (key) => bindings.delete(key),
};
global.Web = {
    createView: (url, options) => { const id = ++nextView; views.set(id, { url, options, handlers: new Map(), emitted: [] }); return id; },
    destroyView: (id) => views.delete(id),
    on: (id, name, handler) => views.get(id).handlers.set(name, handler),
    emit: (id, name, payload) => { views.get(id).emitted.push({ name, payload }); return true; },
};
global.setTimeout = (handler) => { timers.push(handler); return timers.length; };
global.clearTimeout = (id) => { timers[id - 1] = null; };
clientEmits.length = 0;
delete require.cache[path.resolve(__dirname, "..", "dist", "client.js")];
require(path.resolve(__dirname, "..", "dist", "client.js"));
clientHandlers.get("hmp-audio:voice-volume")(JSON.stringify({ volume: 1.5 }));
assert.deepStrictEqual(volumes, [1.5], "the saved volume is applied when the server sends it");
clientHandlers.get("hmp-audio:voice-keys")(JSON.stringify({ upKey: "pageup", downKey: "pagedown", step: 10 }));
assert.deepStrictEqual([...bindings.keys()], ["pageup", "pagedown"], "the server's two keys are bound");
bindings.get("pageup")();
assert.strictEqual(views.size, 1, "a press shows the panel");
const [viewId, view] = [...views.entries()][0];
assert.match(view.url, /hmp-audio\/dist\/voice\.html$/);
assert.strictEqual(view.options.focus, false, "the panel never takes focus: the player keeps moving and no cursor shows");
view.handlers.get("voice:ready")();
bindings.get("pageup")();
bindings.get("pagedown")();
assert.deepStrictEqual(volumes, [1.5, 1.6, 1.7, 1.6], "each press moves the voices by 10 %");
assert.deepStrictEqual(view.emitted.at(-1), { name: "voice:show", payload: { volume: 1.6, max: 4 } });
assert.strictEqual(views.size, 1, "presses in a row keep one panel");
timers.filter(Boolean).at(-1)();
assert.strictEqual(views.has(viewId), false, "the panel hides a moment after the last press");
assert.deepStrictEqual(clientEmits.at(-1), { name: "hmp-audio:voice-volume", payload: JSON.stringify({ volume: 1.6 }) });
clientHandlers.get("hmp-audio:voice-keys")(JSON.stringify({ upKey: "num8", downKey: "num2", step: 25 }));
assert.deepStrictEqual([...bindings.keys()], ["num8", "num2"], "new keys replace the old ones");
bindings.get("num2")();
assert.strictEqual(volumes.at(-1), 1.35, "the step comes from the config");
clientHandlers.get("hmp-audio:voice-keys")(JSON.stringify({ upKey: "badkey", downKey: "f9", step: 10 }));
assert.deepStrictEqual([...bindings.keys()], ["f9"], "a key the host does not know is skipped, the other still works");
console.log("hmp-audio bundle contract passed");
