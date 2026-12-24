// lib/ratelimit.ts

import { Ratelimit } from '@upstash/ratelimit'
import { Redis } from '@upstash/redis'

export type RateLimitResult = {
  success: boolean
  limit: number
  remaining: number
  reset: number
}

type RateLimiterOptions = {
  prefix: string
  limit: number
  windowMinutes: number
}

export function getClientIp(headers: Headers): string {
  return (
    headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    headers.get('x-real-ip') ||
    headers.get('cf-connecting-ip') ||
    'anonymous-ip'
  )
}

/**
 * Sliding window rate limiter backed by Upstash Redis, with an in-memory
 * fallback for environments without Upstash credentials.
 */
export function createRateLimiter({
  prefix,
  limit,
  windowMinutes,
}: RateLimiterOptions) {
  const windowMs = windowMinutes * 60 * 1000
  const memoryStore = new Map<string, number[]>()
  let upstash: Ratelimit | null = null

  function checkMemory(identifier: string): RateLimitResult {
    const now = Date.now()
    const timestamps = (memoryStore.get(identifier) || []).filter(
      (t) => t > now - windowMs,
    )

    if (timestamps.length >= limit) {
      memoryStore.set(identifier, timestamps)
      return {
        success: false,
        limit,
        remaining: 0,
        reset: timestamps[0] + windowMs,
      }
    }

    timestamps.push(now)
    memoryStore.set(identifier, timestamps)

    return {
      success: true,
      limit,
      remaining: limit - timestamps.length,
      reset: now + windowMs,
    }
  }

  function getUpstash(): Ratelimit | null {
    if (upstash) return upstash

    const url = process.env.UPSTASH_REDIS_REST_URL
    const token = process.env.UPSTASH_REDIS_REST_TOKEN

    if (url && token) {
      try {
        upstash = new Ratelimit({
          redis: new Redis({ url, token }),
          limiter: Ratelimit.slidingWindow(limit, `${windowMinutes} m`),
          analytics: true,
          prefix,
        })
      } catch (e) {
        console.warn(
          '[ratelimit] Failed to initialize Upstash Redis, using in-memory fallback:',
          e,
        )
      }
    }

    return upstash
  }

  return async function check(identifier: string): Promise<RateLimitResult> {
    const ratelimiter = getUpstash()

    if (ratelimiter) {
      try {
        const result = await ratelimiter.limit(identifier)
        return {
          success: result.success,
          limit: result.limit,
          remaining: result.remaining,
          reset: result.reset,
        }
      } catch (err) {
        console.warn(
          '[ratelimit] Upstash error, falling back to in-memory limit:',
          err,
        )
      }
    }

    return checkMemory(identifier)
  }
}
