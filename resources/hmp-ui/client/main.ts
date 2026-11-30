import uiModule = require("./ui");
import type { HmpLibClient } from "../../hmp-lib/types";

const { createUiClient } = uiModule;
const Hmp = Imports.get<HmpLibClient>("hmp-lib");
// The contest strip names its key by the player's own keyboard layout.
const keyLabel = (key: string) => { try { return Key.getLabel(key); } catch (_) { return key.toUpperCase(); } };
const ui = createUiClient({ web: Web, events: Events, game: Game, input: Hmp.input, keyLabel });

for (const name of ["notify", "alert", "input", "context", "progress", "contest", "close", "status"] as const) Exports.register(name, ui[name]);

Events.on("hmp-ui:request", (payload) => ui.receiveRequest(payload));
Events.on("hmp-ui:notify", (payload) => ui.receiveNotification(payload));
Events.on("hmp-ui:contest", (payload) => ui.receiveContest(payload));
Events.on("hmp-ui:close", (payload) => ui.receiveClose(payload));
Events.on("resourceStop", (name?: string) => {
    if (!name || name === "hmp-ui") ui.stop();
});

console.info("[hmp-ui] client primitives ready");
