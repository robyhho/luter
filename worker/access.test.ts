import { describe, expect, it } from 'vitest'
import { clearedCookie, cookieName, readCookie, sessionCookie, sha256 } from './access'

describe('session cookie', () => {
  const https = new URL('https://luter.example.workers.dev/api/me')
  const local = new URL('http://localhost:5173/api/me')

  it('is host-only and secure off localhost', () => {
    expect(sessionCookie(https, 'tok')).toBe('__Host-luter_session=tok; Path=/; HttpOnly; SameSite=Lax; Max-Age=5184000; Secure')
  })

  it('drops the prefix and Secure on plain-http localhost', () => {
    expect(sessionCookie(local, 'tok')).toBe('luter_session=tok; Path=/; HttpOnly; SameSite=Lax; Max-Age=5184000')
  })

  it('clears with an empty value and no lifetime', () => {
    expect(clearedCookie(https)).toBe('__Host-luter_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Secure')
  })

  it('reads its own cookie among others', () => {
    const name = cookieName(https)
    expect(readCookie(`a=1; ${name}=tok-en_1; b=2`, name)).toBe('tok-en_1')
    expect(readCookie('a=1', name)).toBeNull()
    expect(readCookie(`${name}=`, name)).toBeNull()
    expect(readCookie(null, name)).toBeNull()
  })
})

describe('sha256', () => {
  it('gives the hex digest', async () => {
    expect(await sha256('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  })
})
