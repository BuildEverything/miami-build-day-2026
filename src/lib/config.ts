export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';
export type Config = { provider: 'mock' } |
  { provider: 'anthropic'; model: string; effort: Effort; webSearch: boolean; locale: string } |
  { provider: 'openai-compatible'; url: string; model: string; key?: string };

const EFFORTS: readonly Effort[] = ['low', 'medium', 'high', 'xhigh', 'max'];

export function readConfig(env: NodeJS.ProcessEnv = process.env): Config {
  // Default: Claude when an Anthropic key is present, otherwise the deterministic mock.
  const provider = env.ASSISTANT_PROVIDER?.trim() || (env.ANTHROPIC_API_KEY?.trim() ? 'anthropic' : 'mock');
  if (provider === 'mock') return { provider };
  if (provider === 'anthropic') {
    if (!env.ANTHROPIC_API_KEY?.trim()) throw new Error('ANTHROPIC_API_KEY is not set');
    const effort = (env.ANTHROPIC_EFFORT?.trim() || 'medium') as Effort;
    if (!EFFORTS.includes(effort)) throw new Error('Invalid ANTHROPIC_EFFORT');
    return {
      provider,
      model: env.ANTHROPIC_MODEL?.trim() || 'claude-opus-5-5',
      effort,
      webSearch: Boolean(env.TAVILY_API_KEY?.trim()),
      locale: env.APP_LOCALE?.trim() || 'Miami-Dade County, Florida (Miami, Miami Beach, Hialeah and nearby)',
    };
  }
  if (provider !== 'openai-compatible' || env.ASSISTANT_ALLOW_NETWORK !== '1') {
    throw new Error('Assistant provider is disabled or unsupported');
  }
  const model = env.ASSISTANT_MODEL?.trim();
  const url = new URL(env.ASSISTANT_API_URL?.trim() ?? '');
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (!model || url.username || url.password || url.search || url.hash ||
      (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback))) {
    throw new Error('Invalid assistant provider configuration');
  }
  return { provider, url: url.href, model, key: env.ASSISTANT_API_KEY?.trim() || undefined };
}
