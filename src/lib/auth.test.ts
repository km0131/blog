import { describe, test, expect } from 'bun:test'
import { hashPassword, verifyPasswordHash, createToken, verifyToken } from './auth'

const SECRET = 'test-secret-value'

describe('hashPassword / verifyPasswordHash', () => {
  test('a hash verifies against the original plaintext', async () => {
    const hash = await hashPassword('correct horse battery staple')
    expect(await verifyPasswordHash('correct horse battery staple', hash)).toBe(true)
  })

  test('a hash rejects the wrong plaintext', async () => {
    const hash = await hashPassword('correct horse battery staple')
    expect(await verifyPasswordHash('wrong password', hash)).toBe(false)
  })

  test('rejects gracefully instead of throwing when given a malformed hash', async () => {
    expect(await verifyPasswordHash('anything', 'not-a-real-hash')).toBe(false)
  })
})

describe('createToken / verifyToken', () => {
  test('a freshly issued token verifies and carries the payload', async () => {
    const token = await createToken({ sub: 1, username: 'kaito', role: 'parent' }, SECRET)
    const payload = await verifyToken(token, SECRET)
    expect(payload).not.toBeNull()
    expect(payload?.sub).toBe(1)
    expect(payload?.username).toBe('kaito')
    expect(payload?.role).toBe('parent')
  })

  test('rejects a token verified with the wrong secret', async () => {
    const token = await createToken({ sub: 1, username: 'kaito', role: 'member' }, SECRET)
    const payload = await verifyToken(token, 'a-different-secret')
    expect(payload).toBeNull()
  })

  test('rejects a tampered token', async () => {
    const token = await createToken({ sub: 1, username: 'kaito', role: 'member' }, SECRET)
    const tampered = token.slice(0, -2) + (token.slice(-2) === 'AA' ? 'BB' : 'AA')
    const payload = await verifyToken(tampered, SECRET)
    expect(payload).toBeNull()
  })

  test('rejects an expired token', async () => {
    const token = await createToken({ sub: 1, username: 'kaito', role: 'member' }, SECRET, -60)
    const payload = await verifyToken(token, SECRET)
    expect(payload).toBeNull()
  })

  test('rejects garbage input instead of throwing', async () => {
    const payload = await verifyToken('not.a.jwt', SECRET)
    expect(payload).toBeNull()
  })
})
