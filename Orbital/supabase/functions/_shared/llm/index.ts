import { createGeminiProvider } from './gemini.ts';
import { createOpenAICompatibleProvider } from './openaiCompatible.ts';
import type { ModelProvider } from './types.ts';

export * from './types.ts';

/** An env var, treating blank (e.g. `LLM_MODEL=` copied from .env.example) as unset. */
function env(key: string): string | undefined {
  return Deno.env.get(key)?.trim() || undefined;
}

/**
 * Picks the chat model from env, so switching providers is a secrets change,
 * not a code change:
 *
 *   LLM_PROVIDER  gemini (default) | openai-compatible
 *   LLM_MODEL     model id; defaults to gemini-flash-latest for gemini
 *   LLM_API_KEY   provider key; for gemini falls back to GEMINI_API_KEY,
 *                 optional for openai-compatible (local servers usually need none)
 *   LLM_BASE_URL  openai-compatible only, e.g. https://my-tunnel.example.com/v1
 */
export function createModelProvider(): ModelProvider {
  const provider = (env('LLM_PROVIDER') ?? 'gemini').toLowerCase();
  const model = env('LLM_MODEL');
  const apiKey = env('LLM_API_KEY');

  switch (provider) {
    case 'gemini': {
      const key = apiKey ?? env('GEMINI_API_KEY');
      if (!key) throw new Error('LLM_API_KEY (or GEMINI_API_KEY) is not set');
      return createGeminiProvider(key, model ?? 'gemini-flash-latest');
    }
    case 'openai-compatible': {
      const baseUrl = env('LLM_BASE_URL');
      if (!baseUrl) throw new Error('LLM_BASE_URL is required for LLM_PROVIDER=openai-compatible');
      if (!model) throw new Error('LLM_MODEL is required for LLM_PROVIDER=openai-compatible');
      return createOpenAICompatibleProvider(baseUrl, model, apiKey);
    }
    default:
      throw new Error(`Unknown LLM_PROVIDER "${provider}" (expected gemini or openai-compatible)`);
  }
}
