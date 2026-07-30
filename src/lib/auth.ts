import { sign, verify } from 'hono/jwt'
import { getCookie, setCookie, deleteCookie } from 'hono/cookie'
import type { Context, MiddlewareHandler } from 'hono'

export const SESSION_COOKIE_NAME = 'token'
export const TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60 // 30 days

export type UserRole = 'parent' | 'member'

export interface AuthPayload {
  sub: number
  username: string
  role: UserRole
  exp: number
}

export async function hashPassword(plain: string) {
  return Bun.password.hash(plain)
}

export async function verifyPasswordHash(plain: string, hash: string) {
  try {
    return await Bun.password.verify(plain, hash)
  } catch {
    return false
  }
}

export async function createToken(
  payload: { sub: number; username: string; role: UserRole },
  secret: string,
  ttlSeconds: number = TOKEN_TTL_SECONDS
) {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds
  return sign({ ...payload, exp }, secret)
}

export async function verifyToken(token: string, secret: string): Promise<AuthPayload | null> {
  try {
    const payload = await verify(token, secret, 'HS256')
    return payload as unknown as AuthPayload
  } catch {
    return null
  }
}

function getJwtSecret() {
  const secret = process.env.JWT_SECRET
  if (!secret) throw new Error('JWT_SECRET is not set')
  return secret
}

export function setAuthCookie(c: Context, token: string) {
  setCookie(c, SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'Lax',
    path: '/',
    maxAge: TOKEN_TTL_SECONDS,
    secure: process.env.COOKIE_SECURE === 'true',
  })
}

export function clearAuthCookie(c: Context) {
  deleteCookie(c, SESSION_COOKIE_NAME, { path: '/' })
}

// Non-enforcing lookup: returns the logged-in user (or null) without redirecting/blocking.
// Used on public pages that adjust their UI (nav, edit links) based on login state.
export async function getCurrentUser(c: Context): Promise<AuthPayload | null> {
  const token = getCookie(c, SESSION_COOKIE_NAME)
  if (!token) return null
  return verifyToken(token, getJwtSecret())
}

// Guards a page route: redirects anonymous visitors to /login instead of rendering.
export const requireAuthPage: MiddlewareHandler = async (c, next) => {
  const user = await getCurrentUser(c)
  if (!user) {
    const next_ = encodeURIComponent(c.req.path)
    return c.redirect(`/login?next=${next_}`)
  }
  c.set('user', user)
  await next()
}

// Guards a fetch()-based API route: returns 401 JSON instead of redirecting.
export const requireAuthApi: MiddlewareHandler = async (c, next) => {
  const user = await getCurrentUser(c)
  if (!user) {
    return c.json({ ok: false, error: 'unauthorized' }, 401)
  }
  c.set('user', user)
  await next()
}

// Chain after requireAuthPage/requireAuthApi to further restrict to the 'parent' role.
export const requireParentRole: MiddlewareHandler = async (c, next) => {
  const user = c.get('user') as AuthPayload | undefined
  if (!user || user.role !== 'parent') {
    return c.text('この操作には親アカウントでのログインが必要です', 403)
  }
  await next()
}
