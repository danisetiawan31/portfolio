// lib/ai/ratelimit.ts

import { createRateLimiter } from '@/lib/ratelimit'

export type { RateLimitResult } from '@/lib/ratelimit'

/**
 * Enforces rate limiting on the AI assistant endpoint (10 requests per 10 minutes per IP).
 */
export const checkAIRateLimit = createRateLimiter({
  prefix: 'portfolio:ratelimit:ai',
  limit: 10,
  windowMinutes: 10,
})
