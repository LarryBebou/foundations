import configModule = require("./config");
import permissionsModule = require("./permissions");
import repositoryModule = require("./repository");
import schemaModule = require("./schema");
import serviceModule = require("./service");
import uiModule = require("./ui");
import type { HmpCoreSession } from "../../hmp-core/types";
import type { Player } from "./internal";

declare const Audio: { stopAllSounds(): void };

const { loadConfig } = configModule;
const { createPermissions } = permissionsModule;
const { createRepository } = repositoryModule;
const { migrations } = schemaModule;
const { createAdminService } = serviceModule;
const { createAdminUi } = uiModule;
const messageOf = (error: unknown): string => error instanceof Error ? error.message : String(error);

const Hmp = Imports.get("hmp-lib");
const database = Imports.get("hmp-mysql");
const core = Imports.get("hmp-core");
const ui = Imports.get("hmp-ui");
const inventory = Imports.get("hmp-inventory");
const characters = Imports.get("hmp-characters");
const banking = Imports.get("hmp-banking");
const jobs = Imports.get("hmp-jobs");
const spells = Imports.get("hmp-spells");
const world = Imports.get("hmp-world");
const logger = Hmp.logger.create("hmp-admin");
const config = loadConfig(Hmp);
const repository = createRepository(database);
const permissions = createPermissions({ core, config });
const admin = createAdminService({
    repository, permissions, core, inventory, banking, characters, jobs, spells, world, audio: { stopAllSounds: () => Audio.stopAllSounds() }, config, logger, migrations,
    listPlayers: () => PlayerManager.getAll(),
    getPlayer: (id) => PlayerManager.getById(id) || PlayerManager.getAll().find((player) => player.id === id) || null,
});
const adminUi = createAdminUi({ admin, ui, banking, inventory, spells });

for (const name of ["permissions", "players", "actions", "moderation", "audit", "noclip", "status"] as const) Exports.register(name, admin[name]);
Exports.register("ui", adminUi);

Events.on("hmp:session:ready", (session: unknown) => {
    admin.onSessionReady(session as HmpCoreSession<Player>).catch((error: unknown) => logger.error(`Ban check failed: ${messageOf(error)}`));
});
Events.on("playerDisconnect", (player: Player) => { adminUi.close(player); admin.disconnect(player); });
Events.on("hmp:session:ended", (session: unknown) => { const player = (session as HmpCoreSession<Player>)?.player; if (player) { adminUi.close(player); admin.disconnect(player); } });
Events.on("hmp:groups:changed", () => { admin.revalidateNoclip().catch((error: unknown) => logger.error(`No-clip permission refresh failed: ${messageOf(error)}`)); });
Events.on("playerTeleportComplete", (player: Player, requestId: number, status: number, completion: HogwartsMpTeleportCompletion) => admin.onTeleportComplete(player, requestId, status, completion));
Events.on("playerMapTravelComplete", (player: Player, requestId: number, status: number, completion: HogwartsMpMapTravelCompletion) => admin.onMapTravelComplete(player, requestId, status, completion));
Events.on("playerHoldEnded", (player: Player, owner: string, reason: string) => admin.onHoldEnded(player, owner, reason));
Events.on("playerMoveEnded", (player: Player, owner: string, reason: HogwartsMpPlayerMoveEnd) => {
    const ended = admin.onMoveEnded(owner);
    if (ended) adminUi.moveEnded(ended.actor, player, ended.mode, reason);
});

if (config.command) {
    const commands = Hmp.command.createRouter({ logger, prefix: "[admin]" });
    commands.register(config.command, { description: "Open the HMP administration menu." }, ({ player }) => adminUi.open(player));
    const silenceUsage = "Usage: /silence [room|server|on|off|restore] [reason]";
    commands.register("silence", {
        usage: "/silence [room|server|on|off|restore] [reason]",
        description: "Stop the game's ambience once in your room or on the server, keep it off until /silence off, or bring it back now with /silence restore.",
        guard: async ({ player }) => (await admin.permissions.has(player, "admin.environment")) || "Only administrators can use /silence.",
    }, async ({ player, args, reply }) => {
        const action = args[0] === undefined ? "room" : args[0];
        const reason = args.slice(1).join(" ");
        try {
            if (action === "on" || action === "off") {
                const enabled = await admin.actions.environment.silenceMode(player, action === "on", reason);
                reply(enabled ? "The game's ambience is stopped for every player, in each room they enter and for those who join or reconnect, until /silence off." : "Silence mode is off, with no loading screen. The ambience comes back at each player's next load, or now for everyone with /silence restore.");
                return;
            }
            if (action === "restore") {
                const reloaded = await admin.actions.environment.restoreAmbience(player, reason);
                reply(`Reloading the area of ${reloaded} player(s) in Overland where they stand, so the ambience comes back.`);
                return;
            }
            if (action !== "room" && action !== "server") return void reply(silenceUsage);
            const result = await admin.actions.environment.silence(player, action, reason);
            reply(result.scope === "server" ? `Stopped every sound for ${result.players} player(s) on the server.` : `Stopped every sound for ${result.players} player(s) in ${result.region}.`);
        } catch (error) {
            reply(messageOf(error));
        }
    });
    Events.on("chatCommand", commands.handle);
}

Events.on("resourceStop", (name?: string) => {
    if (!name || name === "hmp-admin") admin.stop().catch((error: unknown) => logger.error(`Shutdown failed: ${messageOf(error)}`));
});

Events.on("resourceStart", async (name?: string) => {
    if (name && name !== "hmp-admin") return;
    await admin.ready();
    if (config.bootstrapSecret) logger.warn("Closed-test bootstrap access is enabled. Remove HMP_ADMIN_BOOTSTRAP_SECRET after verified staff identities are available.");
    if (config.allowUnsafeAssertedBans) logger.warn("Unsafe asserted-identity bans are enabled. This must not be used in production.");
    if (config.silenceAtStart) logger.info("Silence mode is on from startup (silenceAtStart): the game's ambience stays off until /silence off.");
    logger.info("Moderation, administration, recovery, and audit services ready");
});
