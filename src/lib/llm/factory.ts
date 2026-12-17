import { GeminiLlmGateway } from "./gemini-gateway";
import type { LlmGateway } from "./types";

export function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

export function createLlmGateway(): LlmGateway {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY belum diatur di environment server (.env.local)."
    );
  }
  return new GeminiLlmGateway(apiKey);
}
