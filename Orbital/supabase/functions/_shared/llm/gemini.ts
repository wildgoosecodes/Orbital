import { postJsonWithRetry } from './http.ts';
import type { ChatMessage, CompletionRequest, CompletionResponse, JsonSchema, ModelProvider, ToolCall, ToolDef } from './types.ts';

type GeminiPart = {
  text?: string;
  functionCall?: { name: string; args?: Record<string, unknown> };
  functionResponse?: { name: string; response: unknown };
};

type GeminiContent = { role: 'user' | 'model'; parts: GeminiPart[] };

function toGeminiSchema(schema: JsonSchema): Record<string, unknown> {
  const { minimum: _minimum, maximum: _maximum, properties, items, type, ...rest } = schema;
  const out: Record<string, unknown> = { ...rest, type: type.toUpperCase() };
  if (properties) {
    out.properties = Object.fromEntries(
      Object.entries(properties).map(([key, value]) => [key, toGeminiSchema(value)]),
    );
  }
  if (items) out.items = toGeminiSchema(items);
  return out;
}

function toGeminiTools(tools: ToolDef[]) {
  return [
    {
      functionDeclarations: tools.map((tool) => ({
        name: tool.name,
        description: tool.description,
        parameters: toGeminiSchema(tool.input_schema),
      })),
    },
  ];
}

function toGeminiContent(message: ChatMessage): GeminiContent {
  switch (message.role) {
    case 'user':
      return { role: 'user', parts: [{ text: message.content }] };
    case 'assistant': {
      if (Array.isArray(message.providerData)) return { role: 'model', parts: message.providerData as GeminiPart[] };
      const calls = (message.toolCalls ?? []).map((call) => ({ functionCall: { name: call.name, args: call.args } }));
      // Gemini rejects a turn with no parts, so a text part is always kept when there are no calls.
      return { role: 'model', parts: [...(message.content || !calls.length ? [{ text: message.content }] : []), ...calls] };
    }
    case 'tool':
      return {
        role: 'user',
        parts: message.results.map((r) => ({
          functionResponse: {
            name: r.name,
            response: r.error !== undefined ? { error: r.error } : { result: r.result },
          },
        })),
      };
  }
}

export function createGeminiProvider(apiKey: string, model: string): ModelProvider {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

  return {
    name: 'Gemini',
    async complete(req: CompletionRequest): Promise<CompletionResponse> {
      const data = await postJsonWithRetry('Gemini', url, {}, {
        systemInstruction: { parts: [{ text: req.system }] },
        contents: req.messages.map(toGeminiContent),
        tools: toGeminiTools(req.tools),
      });

      const parts: GeminiPart[] =
        (data.candidates as { content?: { parts?: GeminiPart[] } }[] | undefined)?.[0]?.content?.parts ?? [];

      // Gemini has no call ids; results are matched back by position and name.
      const toolCalls: ToolCall[] = parts
        .filter((p) => p.functionCall)
        .map((p, i) => ({ id: `call_${i}`, name: p.functionCall!.name, args: p.functionCall!.args ?? {} }));

      const text = parts
        .filter((p): p is { text: string } => typeof p.text === 'string')
        .map((p) => p.text)
        .join('\n');

      return { text, toolCalls, providerData: parts };
    },
  };
}
