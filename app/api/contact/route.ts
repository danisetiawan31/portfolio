// app/api/contact/route.ts

import { Resend } from 'resend'
import { NextResponse } from 'next/server'
import { createRateLimiter, getClientIp } from '@/lib/ratelimit'

const resend = new Resend(process.env.RESEND_API_KEY)

const checkContactRateLimit = createRateLimiter({
  prefix: 'portfolio:ratelimit:contact',
  limit: 5,
  windowMinutes: 10,
})

const SEND_FAILED = 'Failed to send message. Please try again later.'

type ContactBody = {
  name: string
  email: string
  subject: string
  message: string
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}

export async function POST(req: Request) {
  let body: ContactBody

  try {
    body = await req.json()
  } catch {
    return NextResponse.json(
      { error: 'Invalid request body.' },
      { status: 400 },
    )
  }

  const { name, email, subject, message } = body

  // Validation
  if (!name?.trim() || !email?.trim() || !subject?.trim() || !message?.trim()) {
    return NextResponse.json(
      { error: 'All fields are required.' },
      { status: 400 },
    )
  }

  if (!isValidEmail(email)) {
    return NextResponse.json(
      { error: 'Please enter a valid email address.' },
      { status: 400 },
    )
  }

  // Only valid submissions count, so form mistakes never lock a visitor out.
  const rateLimit = await checkContactRateLimit(getClientIp(req.headers))

  if (!rateLimit.success) {
    const retryAfter = Math.max(
      1,
      Math.ceil((rateLimit.reset - Date.now()) / 1000),
    )
    return NextResponse.json(
      { error: 'Too many messages. Please try again in a few minutes.' },
      { status: 429, headers: { 'Retry-After': String(retryAfter) } },
    )
  }

  try {
    // Resend reports API failures in the result instead of throwing.
    const { error } = await resend.emails.send({
      from: 'Portfolio Contact <onboarding@resend.dev>',
      to: 'dnistwn31@gmail.com',
      subject: `[Portfolio] ${subject}`,
      text: [
        `Name: ${name}`,
        `Email: ${email}`,
        `Subject: ${subject}`,
        '',
        `Message:`,
        message,
      ].join('\n'),
      replyTo: email,
    })

    if (error) throw error

    return NextResponse.json({ success: true })
  } catch (err) {
    console.error('[/api/contact]', err)
    return NextResponse.json({ error: SEND_FAILED }, { status: 500 })
  }
}
