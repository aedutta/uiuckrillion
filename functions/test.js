// Locks the prompt tester (test.html, which Cloudflare Pages serves at /test; /test.html redirects there) behind
// a login, so players can't browse every answer list in one table. The answers themselves are still in
// prompts/*.json, which the game has to download to play; this only hides the tester.
// The repo is public, so only a salted PBKDF2 hash of "user:password" is here; the team has the password.
// Local dev (scripts/serve.py) has no functions, so 127.0.0.1:8000/test.html stays open.
const SALT = '8cea78ca1806222596a35ecccd354a48'
const HASH = '6da155ae8569af4eaea730cd7eb9c093ca64326cd5ab660fd9bbe5ae2ad9ff78'
const ITERATIONS = 100000   // the most Workers allow

const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('')
const bytes = h => new Uint8Array(h.match(/../g).map(b => parseInt(b, 16)))

async function allowed(request) {
  const [scheme, encoded] = (request.headers.get('Authorization') || '').split(' ')
  if (scheme !== 'Basic' || !encoded) return false
  let login
  try { login = atob(encoded) } catch { return false }
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(login), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(SALT), iterations: ITERATIONS }, key, 256)
  return hex(bits) === HASH
}

export async function onRequest(context) {
  if (await allowed(context.request)) {
    const res = await context.next()
    const out = new Response(res.body, res)
    out.headers.set('Cache-Control', 'no-store')   // never cached where someone without the login could get it
    return out
  }
  return new Response('Login required.', {
    status: 401,
    headers: { 'WWW-Authenticate': 'Basic realm="Cornillion prompt tester", charset="UTF-8"', 'Cache-Control': 'no-store' },
  })
}
