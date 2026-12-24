import { describe, it, expect, vi, beforeEach } from 'vitest'
import { POST } from './route'

vi.mock('@/lib/ai/ratelimit', () => ({
  checkAIRateLimit: vi.fn(),
}))

vi.mock('@/lib/ai/openrouter', () => ({
  getOpenRouterModel: vi.fn(),
}))

vi.mock('@/lib/ai/context', () => ({
  buildSystemPrompt: vi.fn(),
}))

vi.mock('ai', () => ({
  streamText: vi.fn(),
}))

import { checkAIRateLimit } from '@/lib/ai/ratelimit'
import { getOpenRouterModel } from '@/lib/ai/openrouter'
import { buildSystemPrompt } from '@/lib/ai/context'
import { streamText } from 'ai'

function mockTextStream(chunks: string[]) {
  return {
    textStream: new ReadableStream<string>({
      start(controller) {
        chunks.forEach((chunk) => controller.enqueue(chunk))
        controller.close()
      },
    }),
  } as unknown as ReturnType<typeof streamText>
}

function chatRequest(body?: string) {
  return new Request('http://localhost:3000/api/ai', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body:
      body ?? JSON.stringify({ messages: [{ role: 'user', content: 'Halo' }] }),
  })
}

function allowRequest() {
  vi.mocked(checkAIRateLimit).mockResolvedValueOnce({
    success: true,
    limit: 10,
    remaining: 9,
    reset: Date.now() + 60000,
  })
}

function withModel() {
  vi.mocked(getOpenRouterModel).mockResolvedValueOnce({
    model: {} as Awaited<ReturnType<typeof getOpenRouterModel>>['model'],
    apiKey: 'sk-test',
    modelId: 'test-model',
  })
  vi.mocked(buildSystemPrompt).mockResolvedValueOnce('System prompt')
}

describe('AI Route Handler: POST /api/ai', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns 429 when rate limit is exceeded', async () => {
    vi.mocked(checkAIRateLimit).mockResolvedValueOnce({
      success: false,
      limit: 10,
      remaining: 0,
      reset: Date.now() + 60000,
    })

    const req = new Request('http://localhost:3000/api/ai', {
      method: 'POST',
      body: JSON.stringify({ messages: [{ role: 'user', content: 'Halo' }] }),
      headers: { 'Content-Type': 'application/json' },
    })

    const res = await POST(req)
    expect(res.status).toBe(429)

    const data = await res.json()
    expect(data.error).toContain('maximum message limit')
  })

  it('returns 400 when messages array is missing or empty', async () => {
    vi.mocked(checkAIRateLimit).mockResolvedValueOnce({
      success: true,
      limit: 10,
      remaining: 9,
      reset: Date.now() + 60000,
    })

    const req = new Request('http://localhost:3000/api/ai', {
      method: 'POST',
      body: JSON.stringify({ messages: [] }),
      headers: { 'Content-Type': 'application/json' },
    })

    const res = await POST(req)
    expect(res.status).toBe(400)

    const data = await res.json()
    expect(data.error).toContain('Invalid or missing messages')
  })

  it('returns 503 when OpenRouter API key is not configured', async () => {
    vi.mocked(checkAIRateLimit).mockResolvedValueOnce({
      success: true,
      limit: 10,
      remaining: 9,
      reset: Date.now() + 60000,
    })

    vi.mocked(getOpenRouterModel).mockResolvedValueOnce({
      model: null,
      apiKey: null,
      modelId: 'nvidia/nemotron-3.5-lightning:free',
    })

    const req = new Request('http://localhost:3000/api/ai', {
      method: 'POST',
      body: JSON.stringify({ messages: [{ role: 'user', content: 'Halo' }] }),
      headers: { 'Content-Type': 'application/json' },
    })

    const res = await POST(req)
    expect(res.status).toBe(503)

    const data = await res.json()
    expect(data.error).toContain('currently offline')
    expect(data.error).not.toMatch(/API key|\.env|Admin/i)
  })

  it('streams response when request is valid and API key is present', async () => {
    vi.mocked(checkAIRateLimit).mockResolvedValueOnce({
      success: true,
      limit: 10,
      remaining: 9,
      reset: Date.now() + 60000,
    })

    vi.mocked(getOpenRouterModel).mockResolvedValueOnce({
      model: {} as Awaited<ReturnType<typeof getOpenRouterModel>>['model'],
      apiKey: 'sk-test',
      modelId: 'nvidia/nemotron-3.5-lightning:free',
    })

    vi.mocked(buildSystemPrompt).mockResolvedValueOnce('System prompt')

    vi.mocked(streamText).mockReturnValue(
      mockTextStream(['streamed ', 'text chunk']),
    )

    const req = new Request('http://localhost:3000/api/ai', {
      method: 'POST',
      body: JSON.stringify({
        messages: [{ role: 'user', content: 'Ceritakan tentang Dhani' }],
      }),
      headers: { 'Content-Type': 'application/json' },
    })

    const res = await POST(req)
    expect(res.status).toBe(200)
    const text = await res.text()
    expect(text).toBe('streamed text chunk')
  })

  it('returns 502 with a friendly message when the provider yields nothing', async () => {
    allowRequest()
    withModel()
    vi.mocked(streamText).mockReturnValue(mockTextStream([]))

    const res = await POST(chatRequest())

    expect(res.status).toBe(502)
    expect((await res.json()).error).toContain('temporarily unavailable')
  })

  it('never exposes internal error details', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    allowRequest()
    vi.mocked(getOpenRouterModel).mockRejectedValueOnce(
      new Error('PROVIDER_SECRET_DETAIL'),
    )

    const res = await POST(chatRequest())
    const text = await res.text()

    expect(res.status).toBe(500)
    expect(text).not.toContain('PROVIDER_SECRET_DETAIL')
    expect(text).toContain('temporarily unavailable')
  })

  it('returns 400 for a body that is not valid JSON', async () => {
    allowRequest()

    const res = await POST(chatRequest('{not json'))

    expect(res.status).toBe(400)
    expect((await res.json()).error).toContain('Invalid or missing messages')
  })
})
