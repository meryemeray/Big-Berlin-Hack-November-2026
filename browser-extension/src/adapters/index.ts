import { instagramAdapter } from './instagram';
import { linkedinAdapter } from './linkedin';
import type { FeedAdapter } from './types';

export const ADAPTERS: readonly FeedAdapter[] = [instagramAdapter, linkedinAdapter];

export function resolveAdapter(hostname: string): FeedAdapter | undefined {
  return ADAPTERS.find((adapter) => adapter.matchesHost(hostname));
}

export type { FeedAdapter } from './types';
