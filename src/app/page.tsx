import { Chat } from '../components/chat';
import { readConfig } from '../lib/config';

export const dynamic = 'force-dynamic';

export default function Page() {
  let mode = 'Unavailable';
  try {
    mode = readConfig().provider === 'mock' ? 'Local mock' : 'External provider';
  } catch {
    // Keep the shell available even when a provider is misconfigured.
  }
  return <Chat mode={mode} />;
}
