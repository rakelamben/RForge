import { NextResponse } from "next/server";
import type { SseEventName, SseEventPayloadMap } from "./schemas";

export const SSE_HEADERS: Record<string, string> = {
  "Content-Type": "text/event-stream; charset=utf-8",
  "Cache-Control": "no-cache, no-transform",
  Connection: "keep-alive",
  "X-Accel-Buffering": "no",
};

export type SseEmitter = <K extends SseEventName>(
  event: K,
  data: SseEventPayloadMap[K]
) => void;

export function encodeSseEvent<K extends SseEventName>(
  event: K,
  data: SseEventPayloadMap[K]
): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

export function createSseResponse(
  handler: (emit: SseEmitter) => Promise<void>
): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const emit: SseEmitter = (event, data) => {
        try {
          controller.enqueue(encoder.encode(encodeSseEvent(event, data)));
        } catch {
          // Stream already closed by client
        }
      };

      try {
        await handler(emit);
      } finally {
        try {
          controller.close();
        } catch {
          // Stream already closed
        }
      }
    },
  });

  return new Response(stream, { headers: SSE_HEADERS });
}

export async function parseJsonRequestBody(
  request: Request
): Promise<
  { data: unknown; errorResponse: null } | { data: null; errorResponse: NextResponse }
> {
  try {
    return { data: await request.json(), errorResponse: null };
  } catch {
    return {
      data: null,
      errorResponse: NextResponse.json(
        { error: "Body request harus berupa JSON valid." },
        { status: 400 }
      ),
    };
  }
}

export async function parseOptionalJsonRequestBody(
  request: Request
): Promise<
  { data: unknown | undefined; errorResponse: null } | { data: null; errorResponse: NextResponse }
> {
  const raw = await request.text().catch(() => "");
  if (!raw.trim()) {
    return { data: undefined, errorResponse: null };
  }
  try {
    return { data: JSON.parse(raw), errorResponse: null };
  } catch {
    return {
      data: null,
      errorResponse: NextResponse.json(
        { error: "Body request harus berupa JSON valid." },
        { status: 400 }
      ),
    };
  }
}

export interface ParsedSseMessage {
  event: SseEventName;
  data: unknown;
}

/**
 * Stateful SSE frame parser for fetch().body.getReader() + TextDecoder.
 */
export function extractSseMessages(buffer: string): {
  messages: ParsedSseMessage[];
  remaining: string;
} {
  const normalized = buffer.replace(/\r\n/g, "\n");
  const blocks = normalized.split("\n\n");
  const remaining = blocks.pop() ?? "";
  const messages: ParsedSseMessage[] = [];

  for (const block of blocks) {
    if (!block.trim()) continue;
    let eventName = "message";
    const dataLines: string[] = [];

    for (const line of block.split("\n")) {
      if (line.startsWith("event:")) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trim());
      }
    }

    if (dataLines.length === 0) continue;
    try {
      const parsed = JSON.parse(dataLines.join("\n"));
      messages.push({
        event: eventName as SseEventName,
        data: parsed,
      });
    } catch {
      // Ignore malformed/keepalive frame
    }
  }

  return { messages, remaining };
}
