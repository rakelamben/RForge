export const DEFAULT_PRIMARY_MODEL = "gemini-3.8-flash";
export const DEFAULT_FALLBACK_MODEL = "gemini-3.5-flash-lite";

export interface ModelConfig {
  primary: string;
  fallback: string;
}

export function getGeminiModelConfig(): ModelConfig {
  return {
    primary: process.env.GEMINI_MODEL_PRIMARY?.trim() || DEFAULT_PRIMARY_MODEL,
    fallback:
      process.env.GEMINI_MODEL_FALLBACK?.trim() || DEFAULT_FALLBACK_MODEL,
  };
}

function extractStatusCode(err: unknown): number | undefined {
  if (!err || typeof err !== "object") return undefined;
  const obj = err as Record<string, unknown>;
  if (typeof obj.status === "number") return obj.status;
  if (typeof obj.statusCode === "number") return obj.statusCode;
  if (typeof obj.code === "number") return obj.code;
  if (obj.error && typeof obj.error === "object") {
    const nested = obj.error as Record<string, unknown>;
    if (typeof nested.code === "number") return nested.code;
    if (typeof nested.status === "number") return nested.status;
  }
  return undefined;
}

const NON_RETRYABLE_PATTERN =
  /\b(400|401|403|422)\b|invalid_argument|api key not valid|permission_denied|unauthenticated/i;

const RETRYABLE_INFRA_PATTERN =
  /\b(429|404|500|502|503|504)\b|resource_exhausted|quota exceeded|unavailable|deadline_exceeded|etimedout|econnreset|fetch failed|request timed out/i;

/**
 * Model Fallback Chain triggers ONLY for infrastructure errors (429, 500, 502,
 * 503, 504, 404 model unavailable, network/timeout). NEVER triggers for 400
 * Bad Request, 401/403 auth errors, or Zod/Validator domain errors.
 */
export function isRetryableInfraError(err: unknown): boolean {
  const status = extractStatusCode(err);
  if (status !== undefined) {
    if (status === 400 || status === 401 || status === 403 || status === 422) {
      return false;
    }
    if (
      status === 429 ||
      status === 404 ||
      status === 500 ||
      status === 502 ||
      status === 503 ||
      status === 504
    ) {
      return true;
    }
  }

  const message =
    err instanceof Error ? err.message : typeof err === "string" ? err : "";

  if (NON_RETRYABLE_PATTERN.test(message)) {
    return false;
  }

  return RETRYABLE_INFRA_PATTERN.test(message);
}

export async function withModelFallback<T>(
  runner: (model: string) => Promise<T>,
  config: ModelConfig = getGeminiModelConfig()
): Promise<{ result: T; modelUsed: string; fallbackTriggered: boolean }> {
  try {
    const result = await runner(config.primary);
    return {
      result,
      modelUsed: config.primary,
      fallbackTriggered: false,
    };
  } catch (err) {
    const canFallback =
      Boolean(config.fallback) &&
      config.fallback !== config.primary &&
      isRetryableInfraError(err);

    if (!canFallback) {
      throw err;
    }

    const result = await runner(config.fallback);
    return {
      result,
      modelUsed: config.fallback,
      fallbackTriggered: true,
    };
  }
}
