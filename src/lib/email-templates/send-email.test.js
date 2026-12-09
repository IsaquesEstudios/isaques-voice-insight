import { afterAll, expect, mock, test } from 'bun:test'
import * as React from 'react'

const sends = []
let suppressed = false
class MockEmailAPIError extends Error {
  code = 'recipient_suppressed'
}
mock.module('@lovable.dev/email-js', () => ({
  EmailAPIError: MockEmailAPIError,
  sendLovableEmail: async (message) => {
    sends.push(message)
    if (suppressed) throw new MockEmailAPIError()
  },
}))

const { TEMPLATES } = await import('./registry')
const { sendTemplateEmail } = await import('./send-email')
const originalKey = process.env['LOVABLE_API_KEY']
process.env['LOVABLE_API_KEY'] = 'test-only-key'
TEMPLATES['infra-check'] = {
  component: () => React.createElement('p', null, 'Infrastructure check'),
  subject: 'Infrastructure check',
}
afterAll(() => {
  delete TEMPLATES['infra-check']
  if (originalKey === undefined) delete process.env['LOVABLE_API_KEY']
  else process.env['LOVABLE_API_KEY'] = originalKey
})

test('managed sends use the configured domain and preserve event idempotency', async () => {
  expect(await sendTemplateEmail('infra-check', 'recipient@example.com', {
    idempotencyKey: 'infra-check-event-1',
  })).toEqual({ sent: true })
  expect(sends.at(-1)).toMatchObject({
    to: 'recipient@example.com',
    from: { name: 'Omniasyn', address: 'noreply@omniasyn.com' },
    sender_domain: 'mail.omniasyn.com',
    purpose: 'transactional',
    idempotency_key: 'infra-check-event-1',
  })
})

test('suppressed recipients are not retried', async () => {
  const count = sends.length
  suppressed = true
  try {
    expect(await sendTemplateEmail('infra-check', 'recipient@example.com')).toEqual({
      sent: false, reason: 'recipient_suppressed',
    })
    expect(sends.length).toBe(count + 1)
  } finally {
    suppressed = false
  }
})

test('an unknown template cannot dispatch an email', async () => {
  const count = sends.length
  await expect(sendTemplateEmail('not-registered', 'recipient@example.com')).rejects.toThrow('not found')
  expect(sends.length).toBe(count)
})