import { afterAll, expect, mock, test } from 'bun:test'

const sends = []
class MockEmailAPIError extends Error {}
mock.module('@lovable.dev/email-js', () => ({
  EmailAPIError: MockEmailAPIError,
  sendLovableEmail: async (message) => { sends.push(message) },
}))
const { enviarLembreteEmail } = await import('./reunioes-lembrete-email.server')
const originalKey = process.env['LOVABLE_API_KEY']
process.env['LOVABLE_API_KEY'] = 'test-only-key'
afterAll(() => {
  if (originalKey === undefined) delete process.env['LOVABLE_API_KEY']
  else process.env['LOVABLE_API_KEY'] = originalKey
})
const inicio = new Date('2026-12-14T18:00:00.000Z')

test('lembrete vai para o e-mail guardado na reunião, uma única vez por reunião', async () => {
  expect(await enviarLembreteEmail({ id: 'r1', nome: 'Maria', email: ' Maria@Empresa.com ', agente: 'Clara' }, inicio)).toBe(true)
  expect(sends.at(-1)).toMatchObject({ to: 'Maria@Empresa.com', idempotency_key: 'lembrete-reuniao-r1', label: 'lembrete-reuniao' })
  expect(sends.at(-1).subject).toContain('14/12')
  expect(sends.at(-1).text).toContain('14/12 às 15:00')
})

test('reunião sem e-mail válido não gera envio', async () => {
  const antes = sends.length
  expect(await enviarLembreteEmail({ id: 'r2', nome: 'João', email: null, agente: null }, inicio)).toBe(false)
  expect(await enviarLembreteEmail({ id: 'r3', nome: 'João', email: 'sem-arroba', agente: null }, inicio)).toBe(false)
  expect(sends.length).toBe(antes)
})

test('lembrete inclui o link guardado na reunião', async () => {
  expect(await enviarLembreteEmail({ id: 'r4', nome: 'Maria', email: 'maria@example.com', agente: 'Clara', link: 'https://meet.google.com/abc-defg-hij' }, inicio)).toBe(true)
  expect(sends.at(-1).text).toContain('https://meet.google.com/abc-defg-hij')
})
