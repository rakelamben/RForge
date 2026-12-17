export const DEFAULT_PRIMARY_MODEL = "gemini-3.8-flash";
export const DEFAULT_FALLBACK_MODEL = "gemini-3.5-flash-lite";
export const DEFAULT_EXTRA_FALLBACK_MODELS = ["gemini-3.1-flash-lite"] as const;

export const MODEL_COOLDOWN_MS = 60_000;
export const MODEL_NOT_FOUND_COOLDOWN_MS = 5 * 60_000;
export const DEFAULT_MICRO_RETRY_DELAY_MS = 600;

export interface ModelConfig {
  primary: string;
  fallback: string;
  /** Additional ordered fallback models tried after `fallback`. */
  fallbacks?: string[];
}

export interface FallbackOptions {
  /** Skip models that recently failed with retryable infra errors (60s TTL). Default: true. */
  useCircuitBreaker?: boolean;
  /** Delay before 1x micro-retry on transient HTTP 503 UNAVAILABLE. Set 0 in tests. */
  microRetryDelayMs?: number;
  /** Allow falling back to next model if wire JSON is truncated (SyntaxError). Default: false. */
  retryOnMalformedJson?: boolean;
}

export class LlmExecutionError extends Error {
  readonly httpStatus?: number;
  readonly attemptedModels: string[];
  readonly lastModelAttempted?: string;
  readonly isOverloaded: boolean;
  readonly isQuotaExceeded: boolean;

  constructor(params: {
    message: string;
    httpStatus?: number;
    attemptedModels: string[];
    cause?: unknown;
  }) {
    super(params.message, { cause: params.cause });
    this.name = "LlmExecutionError";
    this.httpStatus = params.httpStatus;
    this.attemptedModels = params.attemptedModels;
    this.lastModelAttempted =
      params.attemptedModels[params.attemptedModels.length - 1];
    const lower = params.message.toLowerCase();
    this.isQuotaExceeded =
      params.httpStatus === 429 ||
      lower.includes("429") ||
      lower.includes("resource_exhausted") ||
      lower.includes("quota");
    this.isOverloaded =
      params.httpStatus === 500 ||
      params.httpStatus === 502 ||
      params.httpStatus === 503 ||
      params.httpStatus === 504 ||
      lower.includes("503") ||
      lower.includes("504") ||
      lower.includes("unavailable") ||
      lower.includes("deadline_exceeded") ||
      lower.includes("high demand") ||
      lower.includes("timed out") ||
      lower.includes("timeout");
  }
}

const modelCooldownUntil = new Map<string, number>();

export function resetModelCircuitBreaker(): void {
  modelCooldownUntil.clear();
}

export function markModelUnhealthy(
  model: string,
  cooldownMs: number = MODEL_COOLDOWN_MS,
  now: number = Date.now()
): void {
  modelCooldownUntil.set(model, now + cooldownMs);
}

export function isModelInCooldown(
  model: string,
  now: number = Date.now()
): boolean {
  const until = modelCooldownUntil.get(model);
  if (until === undefined) return false;
  if (now >= until) {
    modelCooldownUntil.delete(model);
    return false;
  }
  return true;
}

function parseExtraFallbacksFromEnv(): string[] {
  const raw = process.env.GEMINI_MODEL_FALLBACK_CHAIN?.trim();
  if (!raw) {
    return [...DEFAULT_EXTRA_FALLBACK_MODELS];
  }
  return raw
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);
}

export function getGeminiModelConfig(): ModelConfig {
  return {
    primary: process.env.GEMINI_MODEL_PRIMARY?.trim() || DEFAULT_PRIMARY_MODEL,
    fallback:
      process.env.GEMINI_MODEL_FALLBACK?.trim() || DEFAULT_FALLBACK_MODEL,
    fallbacks: parseExtraFallbacksFromEnv(),
  };
}

export function resolveModelChain(config: ModelConfig): string[] {
  const seen = new Set<string>();
  const chain: string[] = [];
  for (const candidate of [
    config.primary,
    config.fallback,
    ...(config.fallbacks ?? []),
  ]) {
    const trimmed = candidate?.trim();
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
      chain.push(trimmed);
    }
  }
  return chain;
}

export function extractHttpStatus(err: unknown): number | undefined {
  if (!err || typeof err !== "object") return undefined;
  const obj = err as Record<string, unknown>;
  if (typeof obj.httpStatus === "number") return obj.httpStatus;
  if (typeof obj.status === "number") return obj.status;
  if (typeof obj.statusCode === "number") return obj.statusCode;
  if (typeof obj.code === "number") return obj.code;
  if (obj.error && typeof obj.error === "object") {
    const nested = obj.error as Record<string, unknown>;
    if (typeof nested.code === "number") return nested.code;
    if (typeof nested.status === "number") return nested.status;
  }
  const msg = err instanceof Error ? err.message : "";
  const match = msg.match(/\b(400|401|403|404|422|429|500|502|503|504)\b/);
  return match ? Number(match[1]) : undefined;
}

const NON_RETRYABLE_PATTERN =
  /\b(400|401|403|422)\b|invalid_argument|api key not valid|permission_denied|unauthenticated/i;

const RETRYABLE_INFRA_PATTERN =
  /\b(429|404|500|502|503|504)\b|resource_exhausted|quota exceeded|unavailable|deadline_exceeded|etimedout|econnreset|fetch failed|request timed out|high demand/i;

/**
 * Model Fallback Chain triggers ONLY for infrastructure errors (429, 500, 502,
 * 503, 504, 404 model unavailable, network/timeout). NEVER triggers for 400
 * Bad Request, 401/403 auth errors, or Zod/Validator domain errors.
 */
export function isRetryableInfraError(err: unknown): boolean {
  const status = extractHttpStatus(err);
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

function isTransient503Error(err: unknown): boolean {
  const status = extractHttpStatus(err);
  if (status === 503) return true;
  const msg = err instanceof Error ? err.message : "";
  return /\b503\b|unavailable|high demand/i.test(msg);
}

function isTruncatedJsonSyntaxError(err: unknown): boolean {
  return err instanceof SyntaxError;
}

function sleep(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function orderModelsWithCircuitBreaker(
  chain: string[],
  useCircuitBreaker: boolean
): string[] {
  if (!useCircuitBreaker || chain.length <= 1) return chain;
  const now = Date.now();
  const healthy = chain.filter((m) => !isModelInCooldown(m, now));
  // If every model is currently in cooldown, still try all models (soonest-expiring first)
  if (healthy.length === 0) {
    return [...chain].sort(
      (a, b) =>
        (modelCooldownUntil.get(a) ?? 0) - (modelCooldownUntil.get(b) ?? 0)
    );
  }
  return healthy;
}

export async function withModelFallback<T>(
  runner: (model: string) => Promise<T>,
  config: ModelConfig = getGeminiModelConfig(),
  options: FallbackOptions = {}
): Promise<{ result: T; modelUsed: string; fallbackTriggered: boolean }> {
  const {
    useCircuitBreaker = true,
    microRetryDelayMs = DEFAULT_MICRO_RETRY_DELAY_MS,
    retryOnMalformedJson = false,
  } = options;

  const fullChain = resolveModelChain(config);
  const candidates = orderModelsWithCircuitBreaker(
    fullChain,
    useCircuitBreaker
  );
  const attemptedModels: string[] = [];
  let lastError: unknown;

  for (let idx = 0; idx < candidates.length; idx++) {
    const model = candidates[idx];
    const hasNextModel = idx < candidates.length - 1;
    attemptedModels.push(model);

    try {
      const result = await runner(model);
      modelCooldownUntil.delete(model);
      return {
        result,
        modelUsed: model,
        fallbackTriggered: model !== config.primary,
      };
    } catch (err) {
      lastError = err;

      const isMalformedJson =
        retryOnMalformedJson && isTruncatedJsonSyntaxError(err);
      const isInfra = isRetryableInfraError(err);

      if (!isInfra && !isMalformedJson) {
        throw err;
      }

      // One brief micro-retry on transient 503 UNAVAILABLE before moving to next model
      if (isInfra && isTransient503Error(err)) {
        await sleep(microRetryDelayMs);
        try {
          const retried = await runner(model);
          modelCooldownUntil.delete(model);
          return {
            result: retried,
            modelUsed: model,
            fallbackTriggered: model !== config.primary,
          };
        } catch (retryErr) {
          lastError = retryErr;
          if (!isRetryableInfraError(retryErr)) {
            throw retryErr;
          }
        }
      }

      if (useCircuitBreaker && isInfra) {
        const status = extractHttpStatus(lastError);
        markModelUnhealthy(
          model,
          status === 404 ? MODEL_NOT_FOUND_COOLDOWN_MS : MODEL_COOLDOWN_MS
        );
      }

      if (!hasNextModel) {
        const msg =
          lastError instanceof Error ? lastError.message : String(lastError);
        throw new LlmExecutionError({
          message: msg,
          httpStatus: extractHttpStatus(lastError),
          attemptedModels,
          cause: lastError,
        });
      }
    }
  }

  const msg = lastError instanceof Error ? lastError.message : String(lastError);
  throw new LlmExecutionError({
    message: msg || "Tidak ada model Gemini yang tersedia.",
    httpStatus: extractHttpStatus(lastError),
    attemptedModels,
    cause: lastError,
  });
}
