/** Reading a tool result, or a thrown error, for what went wrong. */

/**
 * The failure a tool's RESULT reports, when it reports one: MCP-style tools
 * return `{ content, isError: true }` rather than throwing, and that is still
 * a failed call the row should draw red.
 */
export function resultFailure(output: unknown): string | undefined {
    if (!output || typeof output !== "object" || (output as { isError?: unknown }).isError !== true) return undefined;
    const content = (output as { content?: unknown }).content;
    if (Array.isArray(content)) {
        const text = content
            .map((part) => (part && typeof part === "object" && typeof (part as { text?: unknown }).text === "string" ? (part as { text: string }).text : ""))
            .join("")
            .trim();
        if (text) return text;
    }
    return "Failed";
}

export function errorText(error: unknown): string {
    if (typeof error === "string") return error;
    if (error instanceof Error) return error.message;
    if (error && typeof error === "object" && "message" in error) return String((error as { message: unknown }).message);
    try {
        return JSON.stringify(error);
    } catch {
        return String(error);
    }
}
