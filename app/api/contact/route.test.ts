import { describe, it, expect, vi, beforeEach } from 'vitest'

const { send } = vi.hoisted(() => ({ send: vi.fn() }))

vi.mock('resend', () => ({
  Resend: class {
    emails = { send }
  },
}))

import { POST } from './route'

const validBody = {
  name: 'Recruiter',
  email: 'recruiter@example.com',
  subject: 'Halo',
  message: 'Kami tertarik dengan profilmu.',
}

function request(ip: string, body: string = JSON.stringify(validBody)) {
  return new Request('http://localhost:3000/api/contact', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-forwarded-for': ip },
    body,
  })
}

describe('Contact Route Handler: POST /api/contact', () => {
  beforeEach(() => {
    send.mockReset()
    send.mockResolvedValue({ data: { id: 'email-id' }, error: null })
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  it('sends the message when the sender is within the limit', async () => {
    const res = await POST(request('10.0.0.1'))

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ success: true })
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('blocks the 6th message from the same IP and sends nothing', async () => {
    for (let i = 0; i < 5; i++) {
      expect((await POST(request('10.0.0.2'))).status).toBe(200)
    }

    const res = await POST(request('10.0.0.2'))

    expect(res.status).toBe(429)
    expect(Number(res.headers.get('Retry-After'))).toBeGreaterThan(0)
    expect((await res.json()).error).toContain('Too many messages')
    expect(send).toHaveBeenCalledTimes(5)
  })

  it('does not count invalid submissions against the limit', async () => {
    const incomplete = JSON.stringify({ ...validBody, message: '' })
    for (let i = 0; i < 5; i++) {
      expect((await POST(request('10.0.0.4', incomplete))).status).toBe(400)
    }

    expect((await POST(request('10.0.0.4'))).status).toBe(200)
  })

  it('reports failure when the email provider rejects the message', async () => {
    send.mockResolvedValue({
      data: null,
      error: { name: 'validation_error', message: 'PROVIDER_SECRET_DETAIL' },
    })

    const res = await POST(request('10.0.0.3'))
    const data = await res.json()

    expect(res.status).toBe(500)
    expect(data.error).toBe('Failed to send message. Please try again later.')
    expect(data.success).toBeUndefined()
  })
})
