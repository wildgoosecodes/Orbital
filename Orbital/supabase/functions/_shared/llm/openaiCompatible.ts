import { postJsonWithRetry } from './http.ts';
import type { ChatMessage, CompletionRequest, CompletionResponse, ModelProvider, ToolCall } from './types.ts';

// The OpenAI Chat Completions wire format, which Ollama, LM Studio, llama.cpp's
// server, vLLM, OpenRouter and many hosted APIs all speak. This is the adapter a
// self-hosted model plugs into.

type OpenAIToolCall = { id: string; type: 'function'; function: { name: string; arguments: string } };

type OpenAIMessage =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: OpenAIToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string };

function toOpenAIMessages(message: ChatMessage): OpenAIMessage[] {
  switch (message.role) {
    case 'user':
      return [{ role: 'user', content: message.content }];
    case 'assistant':
      return [
        {
          role: 'assistant',
          // null is only valid alongside tool_calls.
          content: message.content || (message.toolCalls?.length ? null : ''),
          ...(message.toolCalls?.length
            ? {
                tool_calls: message.toolCalls.map((call) => ({
                  id: call.id,
                  type: 'function' as const,
                  function: { name: call.name, arguments: JSON.stringify(call.args) },
                })),
              }
            : {}),
        },
      ];
    case 'tool':
      return message.results.map((r) => ({
        role: 'tool',
        tool_call_id: r.callId,
        content: JSON.stringify(r.error !== undefined ? { error: r.error } : { result: r.result }),
      }));
  }
}

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);

function parseArgs(raw: unknown): Record<string, unknown> {
  // Some non-compliant servers send arguments as an object rather than a JSON
  // string. Small local models sometimes emit empty or malformed JSON; treat
  // that as "no arguments" and let the tool's own validation report the problem.
  if (isPlainObject(raw)) return raw;
  try {
    const parsed = JSON.parse(typeof raw === 'string' && raw ? raw : '{}');
    return isPlainObject(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function createOpenAICompatibleProvider(baseUrl: string, model: string, apiKey?: string): ModelProvider {
  const url = `${baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const headers: Record<string, string> = apiKey ? { Authorization: `Bearer ${apiKey}` } : {};

  return {
    name: 'Model',
    async complete(req: CompletionRequest): Promise<CompletionResponse> {
      const data = await postJsonWithRetry('Model', url, headers, {
        model,
        messages: [{ role: 'system', content: req.system }, ...req.messages.flatMap(toOpenAIMessages)],
        tools: req.tools.map((tool) => ({
          type: 'function',
          function: { name: tool.name, description: tool.description, parameters: tool.input_schema },
        })),
        tool_choice: 'auto',
      });

      const message = (data.choices as { message?: { content?: string | null; tool_calls?: OpenAIToolCall[] } }[] | undefined)?.[0]
        ?.message;

      const toolCalls: ToolCall[] = (message?.tool_calls ?? []).map((call, i) => ({
        id: call.id || `call_${i}`,
        name: call.function.name,
        args: parseArgs(call.function.arguments),
      }));

      return { text: message?.content ?? '', toolCalls };
    },
  };
}
