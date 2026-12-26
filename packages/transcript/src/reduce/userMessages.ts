/** What reaches the thread from outside the reply: prompts, queued messages, team mail, images. */
import type { Transcript } from "../types";
import { btwOf } from "../btw";
import { teamPartOf } from "../team";
import { closeOpenBlock, created, editReply, lastIsReply } from "./editing";
import type { EventHandler, EventHandlers } from "./handler";

const imagePathsIn = (value: unknown): string[] =>
    Array.isArray(value) ? value.filter((path): path is string => typeof path === "string") : [];

const userQueued: EventHandler = (transcript, { record }, at) => {
    // Sent while a turn runs: shown as waiting until the agent takes it in.
    const id = String(record.id ?? `queued-${at}`);
    const queued = transcript.queued ?? [];
    if (queued.some((item) => item.id === id)) return transcript;
    const agent = typeof record.agent === "string" && record.agent ? record.agent : undefined;
    const images = imagePathsIn(record.images);
    const item = {
        id,
        text: String(record.text ?? ""),
        createdAt: typeof record.ts === "number" ? record.ts : at,
        ...(agent ? { agent } : {}),
        ...(images.length > 0 ? { images } : {}),
    };
    return { ...transcript, queued: [...queued, item] };
};

const userMessage: EventHandler = (transcript, { record }, at) => {
    // The prompt that opens a turn, sent by the host as the turn starts
    // so the live transcript never has to borrow it from history. A
    // queued message arrives here too, when the agent takes it in.
    const id = String(record.id ?? `user-${at}`);
    transcript = withoutQueued(transcript, id);
    if (transcript.messages.some((message) => message.id === id)) return transcript;
    // Taken in mid-turn: the reply so far is finished, and what follows
    // answers this message in a reply of its own.
    if (transcript.running && lastIsReply(transcript)) {
        transcript = editReply(transcript, at, (parts) => closeOpenBlock(parts, at));
    }
    const createdAt = typeof record.ts === "number" ? record.ts : at;
    const text = String(record.text ?? "");
    // A turn the thread team opened draws as a team card.
    const team = teamPartOf(record.team as Parameters<typeof teamPartOf>[0], text);
    const btw = btwOf(record.btw);
    const agent = typeof record.agent === "string" && record.agent ? record.agent : undefined;
    return {
        ...transcript,
        running: true,
        messages: [
            ...transcript.messages,
            {
                id,
                role: "user",
                parts: team ? [team] : text ? [{ type: "text", text, state: "done" }] : [],
                metadata: created(createdAt, { ...(btw ? { btw } : {}), ...(agent ? { agent } : {}) }),
            },
        ],
    };
};

/** Mail reaching the model between two steps of this reply. */
const teamMessage: EventHandler = (transcript, { record }, at) => {
    const team = teamPartOf(record.team as Parameters<typeof teamPartOf>[0], "");
    if (!team) return transcript;
    return editReply(transcript, at, (parts) => {
        closeOpenBlock(parts, at);
        parts.push({ ...team, data: { ...team.data, midTurn: true } });
    });
};

const attachedImages: EventHandler = (transcript, { data }) => {
    const urls = imagePathsIn(data);
    if (urls.length === 0) return transcript;
    const messages = transcript.messages.slice();
    for (let i = messages.length - 1; i >= 0; i--) {
        if (messages[i]!.role !== "user") continue;
        messages[i] = {
            ...messages[i]!,
            parts: [...messages[i]!.parts, ...urls.map((url) => ({ type: "file" as const, url, mediaType: "image/*" }))],
        };
        break;
    }
    return { ...transcript, messages };
};

/** The transcript without queued message `id`. */
function withoutQueued(transcript: Transcript, id: string): Transcript {
    const queued = transcript.queued;
    if (!queued?.some((item) => item.id === id)) return transcript;
    const rest = queued.filter((item) => item.id !== id);
    if (rest.length > 0) return { ...transcript, queued: rest };
    const { queued: _gone, ...without } = transcript;
    return without;
}

export const USER_MESSAGE_EVENTS: EventHandlers = {
    "user-queued": userQueued,
    "user-queued-drop": (transcript, { record }) => withoutQueued(transcript, String(record.id ?? "")),
    "user-message": userMessage,
    "team-message": teamMessage,
    "attached-images": attachedImages,
};
