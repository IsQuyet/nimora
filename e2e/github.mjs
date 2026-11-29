import assert from 'node:assert/strict'

const fetch = globalThis.fetch

globalThis.fetch = async (input, init) => {
  const request = new Request(input, init)
  if (request.url === 'https://github.com/login/oauth/access_token') {
    const body = new URLSearchParams(await request.text())
    assert.equal(body.get('client_id'), 'local-e2e-client')
    assert.equal(body.get('redirect_uri'), `${process.env.SITE_URL}/api/auth/callback/github`)
    assert.ok(body.get('code_verifier'))
    const isMember = body.get('code') === 'member'
    return Response.json({
      access_token: isMember ? 'local-e2e-member-token' : 'local-e2e-provider-token',
      token_type: 'bearer',
      scope: 'read:user,user:email',
    })
  }
  if (request.url === 'https://api.github.com/user') {
    const authHeader = request.headers.get('authorization') ?? ''
    if (authHeader.includes('local-e2e-member-token')) {
      return Response.json({ id: 5678, login: 'local-e2e-member', name: 'Member visitor', email: null, avatar_url: null })
    }
    return Response.json({ id: 1234, login: 'local-e2e-admin', name: 'Local administrator', email: null, avatar_url: null })
  }
  if (request.url === 'https://api.github.com/user/emails') {
    const authHeader = request.headers.get('authorization') ?? ''
    const email = authHeader.includes('local-e2e-member-token') ? 'member@example.test' : 'admin@example.test'
    return Response.json([{ email, primary: true, verified: true, visibility: 'private' }])
  }
  if (/^https:\/\/(?:api\.)?github\.com\//.test(request.url)) {
    throw new Error(`Unexpected GitHub fixture request: ${request.url}`)
  }
  return fetch(input, init)
}
