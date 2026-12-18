// Provider-neutral shapes for a tool-calling chat model. Each adapter translates
// these to and from its own wire format, so the agent loop never sees one.

export type JsonSchema = {
  type: string;
  properties?: Record<string, JsonSchema>;
  required?: string[];
  enum?: string[];
  description?: string;
  minimum?: number;
  maximum?: number;
  items?: JsonSchema;
};

export type ToolDef = {
  name: string;
  description: string;
  input_schema: JsonSchema;
};

export type ToolCall = {
  id: string;
  name: string;
  args: Record<string, unknown>;
};

export type ToolResult = {
  callId: string;
  name: string;
  result?: unknown;
  error?: string;
};

export type ChatMessage =
  | { role: 'user'; content: string }
  | {
      role: 'assistant';
      content: string;
      toolCalls?: ToolCall[];
      // The adapter's raw reply, echoed back verbatim on the next round. Gemini
      // needs this: its function-call parts carry thought signatures that must
      // be returned unchanged or multi-step tool calling breaks.
      providerData?: unknown;
    }
  | { role: 'tool'; results: ToolResult[] };

export type CompletionRequest = {
  system: string;
  messages: ChatMessage[];
  tools: ToolDef[];
};

export type CompletionResponse = {
  text: string;
  toolCalls: ToolCall[];
  providerData?: unknown;
};

export interface ModelProvider {
  readonly name: string;
  complete(req: CompletionRequest): Promise<CompletionResponse>;
}

export class ModelError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }

  /** Rate-limited or temporarily overloaded — worth telling the user to retry. */
  get isTransient() {
    return this.status === 429 || this.status === 503;
  }
}
