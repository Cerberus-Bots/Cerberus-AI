const ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions';
const MAX_RESPONSE_BYTES = 256 * 1024;
const SYSTEM_PROMPT =
  'You are Cerberus AI, a helpful Discord assistant. Be concise, honest, respectful, and safe. ' +
  'Do not claim to control Discord, access external files, use tools, or know private server data. ' +
  'Explain significant uncertainty and do not disclose or request secrets.';

export class ProviderError extends Error {
  constructor(kind) {
    super(kind);
    this.name = 'ProviderError';
    this.kind = kind;
  }
}

function requireContentType(response) {
  const type = response.headers.get('content-type') ?? '';
  if (!/^application\/json(?:\s*;|$)/i.test(type)) throw new ProviderError('invalid_response');
}

async function readBoundedJson(response) {
  if (!response.body) throw new ProviderError('invalid_response');
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_RESPONSE_BYTES) throw new ProviderError('invalid_response');
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    try {
      return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    } catch {
      throw new ProviderError('invalid_response');
    }
  } finally {
    // Cancel a partially read response on oversized/invalid streams.
    try { await reader.cancel(); } catch { /* no provider data is logged */ }
    reader.releaseLock();
  }
}

export function createGroqProvider(config, limits, fetchImpl = fetch) {
  return Object.freeze({
    enabled: config.enabled,
    async answer(prompt) {
      if (!config.enabled) throw new ProviderError('disabled');
      if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > limits.inputChars) {
        throw new ProviderError('invalid_prompt');
      }
      const signal = AbortSignal.timeout(limits.timeoutMs);
      try {
        const response = await fetchImpl(ENDPOINT, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${config.apiKey}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          redirect: 'error',
          signal,
          body: JSON.stringify({
            model: config.model,
            messages: [
              { role: 'system', content: SYSTEM_PROMPT },
              { role: 'user', content: prompt },
            ],
            max_completion_tokens: limits.outputTokens,
            stream: false,
          }),
        });
        if (!response.ok) {
          try { await response.body?.cancel(); } catch { /* ignore */ }
          throw new ProviderError(response.status === 429 ? 'rate_limited' : 'upstream_error');
        }
        try {
          requireContentType(response);
        } catch (error) {
          try { await response.body?.cancel(); } catch { /* ignore */ }
          throw error;
        }
        const payload = await readBoundedJson(response);
        const answer = payload?.choices?.[0]?.message?.content;
        if (typeof answer !== 'string' || !answer.trim()) throw new ProviderError('invalid_response');
        return answer.trim();
      } catch (error) {
        if (signal.aborted) throw new ProviderError('timeout');
        if (error instanceof ProviderError) throw error;
        throw new ProviderError('upstream_error');
      }
    },
  });
}
