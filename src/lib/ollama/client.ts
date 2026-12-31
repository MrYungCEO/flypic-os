/**
 * Ollama API Client
 *
 * Integrates with Ollama API for running Gemma 4 and other
 * models. Supports chat completions and streaming.
 *
 * Ollama API docs: https://github.com/ollama/ollama/blob/main/docs/api.md
 */

// ==================== Types ====================

export interface OllamaMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
  images?: string[]; // base64-encoded images for multimodal
}

export interface OllamaChatRequest {
  model: string;
  messages: OllamaMessage[];
  stream?: boolean;
  options?: {
    temperature?: number;
    top_p?: number;
    num_predict?: number; // max tokens
    stop?: string[];
  };
  keep_alive?: string; // e.g. "5m", "0" to unload immediately
}

export interface OllamaChatResponse {
  model: string;
  created_at: string;
  message: OllamaMessage;
  done: boolean;
  total_duration?: number;
  load_duration?: number;
  prompt_eval_count?: number;
  eval_count?: number;
  eval_duration?: number;
}

export interface OllamaGenerateRequest {
  model: string;
  prompt: string;
  system?: string;
  images?: string[]; // base64-encoded images
  stream?: boolean;
  options?: {
    temperature?: number;
    top_p?: number;
    num_predict?: number;
  };
}

export interface OllamaGenerateResponse {
  model: string;
  created_at: string;
  response: string;
  done: boolean;
  total_duration?: number;
  prompt_eval_count?: number;
  eval_count?: number;
}

export interface OllamaModelInfo {
  name: string;
  modified_at: string;
  size: number;
}

export interface OllamaClientOptions {
  baseUrl?: string;
  apiKey?: string;
  timeoutMs?: number;
}

// ==================== Client ====================

const DEFAULT_BASE_URL = 'http://localhost:11434';
const DEFAULT_TIMEOUT = 120_000; // 2 minutes

function getConfig(): { baseUrl: string; apiKey: string | undefined; timeout: number } {
  return {
    baseUrl: (process.env.OLLAMA_BASE_URL || DEFAULT_BASE_URL).replace(/\/$/, ''),
    apiKey: process.env.OLLAMA_API_KEY || undefined,
    timeout: DEFAULT_TIMEOUT,
  };
}

function buildHeaders(apiKey?: string): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (apiKey) {
    headers['Authorization'] = `Bearer ${apiKey}`;
  }
  return headers;
}

/**
 * Check if Ollama is available and responding
 */
export async function isOllamaAvailable(options?: OllamaClientOptions): Promise<boolean> {
  const config = getConfig();
  const baseUrl = options?.baseUrl || config.baseUrl;

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);

    const response = await fetch(`${baseUrl}/api/tags`, {
      headers: buildHeaders(options?.apiKey || config.apiKey),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);
    return response.ok;
  } catch {
    return false;
  }
}

/**
 * List models available on the Ollama instance
 */
export async function listOllamaModels(options?: OllamaClientOptions): Promise<OllamaModelInfo[]> {
  const config = getConfig();
  const baseUrl = options?.baseUrl || config.baseUrl;

  const response = await fetch(`${baseUrl}/api/tags`, {
    headers: buildHeaders(options?.apiKey || config.apiKey),
  });

  if (!response.ok) {
    throw new Error(`Ollama API error: ${response.status} ${response.statusText}`);
  }

  const data = await response.json();
  return data.models || [];
}

/**
 * Send a chat completion request to Ollama (non-streaming)
 */
export async function ollamaChat(
  request: OllamaChatRequest,
  options?: OllamaClientOptions
): Promise<OllamaChatResponse> {
  const config = getConfig();
  const baseUrl = options?.baseUrl || config.baseUrl;
  const timeout = options?.timeoutMs || config.timeout;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeout);

  try {
    const response = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: buildHeaders(options?.apiKey || config.apiKey),
      body: JSON.stringify({ ...request, stream: false }),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      const errorText = await response.text().catch(() => 'Unknown error');
      throw new Error(`Ollama chat failed (${response.status}): ${errorText}`);
    }

    return await response.json();
  } catch (error) {
    clearTimeout(timeoutId);
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error(`Ollama chat timed out after ${timeout}ms`);
    }
    throw error;
  }
}

/**
 * Send a chat completion request with streaming response
 * Returns an async generator of partial responses
 */
export async function* ollamaChatStream(
  request: OllamaChatRequest,
  options?: OllamaClientOptions
): AsyncGenerator<OllamaChatResponse> {
  const config = getConfig();
  const baseUrl = options?.baseUrl || config.baseUrl;
  const timeout = options?.timeoutMs || config.timeout;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeout);

  try {
    const response = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: buildHeaders(options?.apiKey || config.apiKey),
      body: JSON.stringify({ ...request, stream: true }),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      const errorText = await response.text().catch(() => 'Unknown error');
      throw new Error(`Ollama chat stream failed (${response.status}): ${errorText}`);
    }

    if (!response.body) {
      throw new Error('No response body from Ollama');
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });

      // Ollama streams newline-delimited JSON
      const lines = buffer.split('\n');
      buffer = lines.pop() || ''; // Keep incomplete line in buffer

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;

        try {
          const chunk: OllamaChatResponse = JSON.parse(trimmed);
          yield chunk;

          if (chunk.done) return;
        } catch {
          console.warn('[Ollama] Failed to parse stream chunk:', trimmed);
        }
      }
    }

    // Process remaining buffer
    if (buffer.trim()) {
      try {
        yield JSON.parse(buffer.trim());
      } catch {
        // ignore trailing incomplete data
      }
    }
  } catch (error) {
    clearTimeout(timeoutId);
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error(`Ollama chat stream timed out after ${timeout}ms`);
    }
    throw error;
  }
}

/**
 * Simple generate endpoint (non-chat, for single prompts)
 */
export async function ollamaGenerate(
  request: OllamaGenerateRequest,
  options?: OllamaClientOptions
): Promise<OllamaGenerateResponse> {
  const config = getConfig();
  const baseUrl = options?.baseUrl || config.baseUrl;
  const timeout = options?.timeoutMs || config.timeout;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeout);

  try {
    const response = await fetch(`${baseUrl}/api/generate`, {
      method: 'POST',
      headers: buildHeaders(options?.apiKey || config.apiKey),
      body: JSON.stringify({ ...request, stream: false }),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      const errorText = await response.text().catch(() => 'Unknown error');
      throw new Error(`Ollama generate failed (${response.status}): ${errorText}`);
    }

    return await response.json();
  } catch (error) {
    clearTimeout(timeoutId);
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error(`Ollama generate timed out after ${timeout}ms`);
    }
    throw error;
  }
}

/**
 * High-level helper: Get a text response from Gemma 4 via Ollama
 */
export async function askGemma4(
  prompt: string,
  options?: {
    systemPrompt?: string;
    images?: string[]; // base64 images for multimodal
    temperature?: number;
    maxTokens?: number;
  } & OllamaClientOptions
): Promise<{ response: string; tokensIn: number; tokensOut: number }> {
  const messages: OllamaMessage[] = [];

  if (options?.systemPrompt) {
    messages.push({ role: 'system', content: options.systemPrompt });
  }

  const userMessage: OllamaMessage = { role: 'user', content: prompt };
  if (options?.images && options.images.length > 0) {
    userMessage.images = options.images;
  }
  messages.push(userMessage);

  const result = await ollamaChat({
    model: 'gemma4:31b',
    messages,
    options: {
      temperature: options?.temperature ?? 0.7,
      num_predict: options?.maxTokens ?? 4096,
    },
  }, options);

  return {
    response: result.message.content,
    tokensIn: result.prompt_eval_count || 0,
    tokensOut: result.eval_count || 0,
  };
}
