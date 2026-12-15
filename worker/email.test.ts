import { afterEach, describe, expect, it, vi } from 'vitest'
import { sendEmail } from './email'
import type { Env } from './env'

const env = (key?: string) => ({ RESEND_API_KEY: key, EMAIL_FROM: 'Luter <codes@luter.test>' }) as unknown as Env
const email = { to: 'wei@example.ac.uk', subject: '123456 is your Luter code', text: 'Your code is 123456' }

const resendAnswers = (status: number, body: unknown) =>
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('sendEmail', () => {
  it('posts the email to Resend with the sender and key', async () => {
    resendAnswers(200, { id: 'abc' })
    await sendEmail(env('test-key'), false, email)
    const [url, init] = vi.mocked(fetch).mock.calls[0] as [string, RequestInit]
    expect(url).toBe('https://api.resend.com/emails')
    expect(new Headers(init.headers).get('authorization')).toBe('Bearer test-key')
    expect(JSON.parse(init.body as string)).toEqual({ from: 'Luter <codes@luter.test>', to: [email.to], subject: email.subject, text: email.text })
  })

  it('says when the daily cap is reached', async () => {
    resendAnswers(429, { name: 'daily_quota_exceeded' })
    await expect(sendEmail(env('test-key'), false, email)).rejects.toMatchObject({
      status: 503,
      message: 'Luter has sent all the emails it can for today. Try again tomorrow.',
    })
  })

  it('says when the monthly cap is reached', async () => {
    resendAnswers(429, { name: 'monthly_quota_exceeded' })
    await expect(sendEmail(env('test-key'), false, email)).rejects.toMatchObject({
      status: 503,
      message: 'Luter has sent all the emails it can this month. Try again later.',
    })
  })

  it("doesn't ask to retry an error that retrying won't fix", async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    resendAnswers(403, { name: 'validation_error' })
    await expect(sendEmail(env('test-key'), false, email)).rejects.toMatchObject({ status: 503, message: "Sign-in emails aren't working right now." })
  })

  it('asks to check the address when Resend refuses it', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    resendAnswers(422, { name: 'validation_error' })
    await expect(sendEmail(env('test-key'), false, email)).rejects.toMatchObject({ status: 400, message: 'Check the email address and try again.' })
  })

  it('asks to retry any other failure', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    resendAnswers(429, { name: 'rate_limit_exceeded' })
    await expect(sendEmail(env('test-key'), false, email)).rejects.toMatchObject({ status: 502 })
  })

  it('asks to retry when Resend is unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('fetch failed'))))
    await expect(sendEmail(env('test-key'), false, email)).rejects.toMatchObject({
      status: 502,
      message: "Couldn't send the email. Try again in a minute.",
    })
  })

  it('refuses without a key outside localhost', async () => {
    vi.stubGlobal('fetch', vi.fn())
    await expect(sendEmail(env(), false, email)).rejects.toMatchObject({ status: 503 })
    expect(fetch).not.toHaveBeenCalled()
  })

  it('prints the email on localhost without a key', async () => {
    vi.stubGlobal('fetch', vi.fn())
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    await sendEmail(env(), true, email)
    expect(fetch).not.toHaveBeenCalled()
    expect(log).toHaveBeenCalledWith(expect.stringContaining('123456'))
  })
})
