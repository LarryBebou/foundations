import configModule = require("./config");
import serviceModule = require("./service");
import type { HmpLibServer } from "../../hmp-lib/types";
import type { HmpCore } from "../../hmp-core/types";
import type { HmpAudioPlayer } from "../types";
import type { NativeServerAudio } from "./internal";

declare const Audio: NativeServerAudio<HmpAudioPlayer>;

const { loadConfig } = configModule;
const { createAudioService } = serviceModule;
const Hmp = Imports.get<HmpLibServer<HmpAudioPlayer>>("hmp-lib");
const logger = Hmp.logger.create("hmp-audio");
const config = loadConfig(Hmp);
let audio: ReturnType<typeof createAudioService<HmpAudioPlayer>>;

function catalogPayload(): string {
    return JSON.stringify({ aliases: Object.fromEntries(audio.catalog.list().map((entry) => [entry.alias, entry.event])) });
}

function syncCatalog(player: HmpAudioPlayer): void {
    if (typeof player?.emit === "function") player.emit("hmp-audio:catalog", catalogPayload());
}

function broadcastCatalog(): void {
    for (const player of PlayerManager.getAll()) syncCatalog(player);
}

audio = createAudioService({ native: Audio, config, events: Events, onCatalogChange: broadcastCatalog });
for (const name of ["sounds", "catalog", "banks", "dialogue", "status"] as const) Exports.register(name, audio[name]);
if (Object.keys(config.dialogue).length && !audio.dialogue.current()) logger.warn("dialogue needs a HogwartsMP host with Audio.setDialoguePolicy; this host ignores it");

// Voice chat volume (Alt + wheel on the client). The game keeps none, so it is stored per account in
// hmp-core metadata. hmp-core starts after hmp-audio, so it is looked up when a player needs it.
const VOICE_VOLUME_KEY = "hmp-audio.voiceVolume";

function core(): HmpCore<HmpAudioPlayer> | null {
    try { return Imports.get<HmpCore<HmpAudioPlayer>>("hmp-core"); } catch { return null; }
}

function accountIdOf(api: HmpCore<HmpAudioPlayer>, player: HmpAudioPlayer): number | null {
    try {
        const account = api.accounts.getByPlayer(player);
        return account && Number.isSafeInteger(account.id) ? account.id : null;
    } catch {
        return null;
    }
}

async function sendVoiceVolume(player: HmpAudioPlayer): Promise<void> {
    const api = core();
    const accountId = api ? accountIdOf(api, player) : null;
    if (!api || accountId === null || typeof player?.emit !== "function") return;
    const volume = await api.metadata.getAccount<number>(accountId, VOICE_VOLUME_KEY);
    if (typeof volume === "number") player.emit("hmp-audio:voice-volume", JSON.stringify({ volume }));
}

Events.onClient("hmp-audio:voice-volume", (player: HmpAudioPlayer, raw: unknown) => {
    let volume = Number.NaN;
    try { volume = Number(JSON.parse(String(raw)).volume); } catch {}
    const api = core();
    const accountId = api ? accountIdOf(api, player) : null;
    if (!api || accountId === null || !(volume >= 0 && volume <= 4)) return;
    api.metadata.setAccount(accountId, VOICE_VOLUME_KEY, Math.round(volume * 10) / 10)
        .catch((error: unknown) => logger.warn(`Could not save a voice volume: ${error instanceof Error ? error.message : String(error)}`));
});
// The keys go out on every step of a join: a client script's ready signal can arrive before the player can
// be sent anything, and the keys only bind once the client has them.
function sendVoiceKeys(player: HmpAudioPlayer): void {
    if (typeof player?.emit !== "function") return;
    player.emit("hmp-audio:voice-keys", JSON.stringify(config.voiceVolume));
    logger.debug(`Sent the voice volume keys to ${player.nickname || `#${player.id}`}`);
}

Events.on("hmp:character:loaded", (payload: { session?: { player?: HmpAudioPlayer } } | undefined) => {
    const player = payload?.session?.player;
    if (!player) return;
    sendVoiceKeys(player);
    sendVoiceVolume(player).catch(() => {});
});
Events.on("loadingFinished", (player: HmpAudioPlayer) => {
    sendVoiceKeys(player);
    sendVoiceVolume(player).catch(() => {});
});

Events.onClient("hmp-audio:ready", (player: HmpAudioPlayer) => {
    syncCatalog(player);
    sendVoiceKeys(player);
    sendVoiceVolume(player).catch(() => {});
});
Events.on("playerConnect", syncCatalog);
Events.on("playerDisconnect", (player: HmpAudioPlayer) => audio.sounds.release({ resource: "hmp-audio", id: `command-${player.id}` }));
Events.on("resourceStop", (name?: string) => {
    if (!name || name === "hmp-audio") audio.stop();
    else audio.cleanup(name);
});

if (config.enableCommands) {
    const commands = Hmp.command.createRouter({ prefix: "[audio]", logger });
    commands.register(config.command, {
        aliases: ["sounds"],
        usage: `/${config.command} <list [search]|play <event> [range]|local <event>|stop <handle>|status>`,
        description: "Inspect and test Foundations audio.",
    }, ({ player, args, invokedAs, reply, usage }) => {
        const action = String(args.shift() || (invokedAs === "sounds" ? "list" : "status")).toLowerCase();
        const owner = { resource: "hmp-audio", id: `command-${player.id}` };
        if (action === "status") {
            const status = audio.status();
            reply(`${status.activeSounds} tracked sound(s), ${status.aliases} alias(es), ${status.banks} leased bank(s)`);
            return;
        }
        if (action === "list") {
            const entries = audio.catalog.list(args.join(" ")).slice(0, 30);
            reply(entries.map((entry) => `${entry.alias}=${entry.event}`).join(", ") || "No matching aliases.");
            return;
        }
        if (action === "play") {
            const event = args[0];
            if (!event || !player.position) return reply(usage);
            const range = args[1] === undefined ? undefined : Number(args[1]);
            const handle = audio.sounds.playAt(owner, event, player.position, { range });
            reply(handle ? `Playing '${audio.catalog.resolve(event)}' at your position as ${handle}.` : `The engine refused '${audio.catalog.resolve(event)}'.`);
            return;
        }
        if (action === "local") {
            const event = args[0];
            if (!event) return reply(usage);
            const handle = audio.sounds.playForPlayer(owner, player, event);
            reply(handle ? `Playing '${audio.catalog.resolve(event)}' privately as ${handle}.` : `The engine refused '${audio.catalog.resolve(event)}'.`);
            return;
        }
        if (action === "stop") {
            reply(audio.sounds.stop(owner, args[0] || "") ? "Stopped." : "That handle is not active or is not yours.");
            return;
        }
        reply(usage);
    });
    Events.on("chatCommand", commands.handle);
}

logger.info(`Audio ready with ${audio.catalogCount()} alias(es)`);
