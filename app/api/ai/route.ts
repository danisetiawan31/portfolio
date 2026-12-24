// app/api/ai/route.ts

import { streamText } from 'ai'
import { getOpenRouterModel } from '@/lib/ai/openrouter'
import { buildSystemPrompt } from '@/lib/ai/context'
import { checkAIRateLimit } from '@/lib/ai/ratelimit'
import { getClientIp } from '@/lib/ratelimit'

export const maxDuration = 30

const OFFLINE =
  'AI Assistant is currently offline. Please contact Dhani directly via the Contact section.'
const UNAVAILABLE =
  'AI Assistant is temporarily unavailable. Please try again in a moment or use the Contact section.'
const INVALID_MESSAGES = 'Invalid or missing messages in request body.'

function errorResponse(
  error: string,
  status: number,
  headers?: Record<string, string>,
) {
  return Response.json({ error }, { status, headers })
}

export async function POST(req: Request) {
  try {
    // 1. Extract IP for rate limiting
    const ip = getClientIp(req.headers)

    // 2. Enforce rate limiting
    const rateLimit = await checkAIRateLimit(ip)
    if (!rateLimit.success) {
      return errorResponse(
        'You have reached the maximum message limit for now. Please wait a few minutes before trying again.',
        429,
        {
          'X-RateLimit-Limit': String(rateLimit.limit),
          'X-RateLimit-Remaining': String(rateLimit.remaining),
          'X-RateLimit-Reset': String(rateLimit.reset),
        },
      )
    }

    // 3. Parse chat messages
    const body = await req.json().catch(() => null)
    const messages = body?.messages

    if (!Array.isArray(messages) || messages.length === 0) {
      return errorResponse(INVALID_MESSAGES, 400)
    }

    // 4. Resolve OpenRouter Model & API Key
    const { model, apiKey, modelId } = await getOpenRouterModel()

    if (!model || !apiKey) {
      return errorResponse(OFFLINE, 503)
    }

    // 5. Build dynamic system context
    const systemPrompt = await buildSystemPrompt()

    // 6. Stream AI response
    const result = streamText({
      model,
      system: systemPrompt,
      messages,
      temperature: 0.7,
    })

    // A provider failure ends the text stream without any text, so wait for the
    // first chunk before committing to a 200 response.
    const reader = result.textStream.getReader()
    const first = await reader.read()

    if (first.done) {
      return errorResponse(UNAVAILABLE, 502)
    }

    const encoder = new TextEncoder()
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode(first.value))
      },
      async pull(controller) {
        const { done, value } = await reader.read()
        if (done) controller.close()
        else controller.enqueue(encoder.encode(value))
      },
      cancel(reason) {
        return reader.cancel(reason)
      },
    })

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'X-AI-Model': modelId,
        'X-RateLimit-Remaining': String(rateLimit.remaining),
      },
    })
  } catch (error) {
    console.error('[AI Route Error]:', error)
    return errorResponse(UNAVAILABLE, 500)
  }
}
