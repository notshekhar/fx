/** What an event carries: a delta's string, or a record each handler reads. */
export type EventData = Record<string, unknown> | string | undefined;
export type EventHandlers = Readonly<Record<string, (sessionId: string, data: EventData) => void>>;
