import { shareDurations } from '@kid-cash/ledger/types'
import { cleanName, errorResponse, hashShareToken, isId, parentClient, parseAdjustment, parseMoneyEntry, parseKid, type Env, type LedgerRequest } from './contracts'

export { HouseholdLedgerDO, SyncBackendDO } from './household-ledger'

async function readBody(request: Request): Promise<Record<string, unknown>> {
  const body: unknown = await request.json().catch(() => null)
  return typeof body === 'object' && body !== null && !Array.isArray(body)
    ? body as Record<string, unknown>
    : {}
}

async function handle(request: Request, env: Env): Promise<Response> {
  const path = new URL(request.url).pathname
  const scope = path.match(/^\/api\/households\/([^/]+)(?:\/(kids|awards|spends|adjustments|parents|invitations|remove-parent|share|revoke-share|archive|restore))?$/)
  const getLedger = (id: string) => env.HOUSEHOLD_LEDGER.get(env.HOUSEHOLD_LEDGER.idFromName(id))

  if (path === '/api/shared-ledger' && request.method === 'POST') {
    const { token } = await readBody(request)
    const [householdId, secret, extra] = typeof token === 'string' ? token.split('.') : []
    if (!isId(householdId) || !isId(secret) || extra !== undefined) {
      return errorResponse('This share link is unavailable.', 404)
    }
    return getLedger(householdId).run(householdId, { type: 'readShare', tokenHash: await hashShareToken(secret) })
  }

  const redeeming = path === '/api/parent-invitation'
  if (path !== '/api/households' && !scope && !redeeming) return errorResponse('Page not found.', 404)
  const token = request.headers.get('Authorization')?.match(/^Bearer (\S+)$/i)?.[1]
  if (!token) return errorResponse('Sign in to continue.', 401)

  const supabase = parentClient(env, token)
  const { data: { user }, error: authError } = await supabase.auth.getUser(token)
  if (!user) {
    return authError?.status && authError.status >= 500
      ? errorResponse('Sign-in is temporarily unavailable.', 503)
      : errorResponse('Sign in to continue.', 401)
  }

  if (redeeming) {
    if (request.method !== 'POST') return errorResponse('Method not allowed.', 405)
    const { invitation } = await readBody(request)
    if (!isId(invitation)) return errorResponse('This invitation is unavailable.', 400)
    const { error } = await supabase.rpc('redeem_parent_invitation', { invitation })
    if (error?.code === '23505') return errorResponse('You already belong to a household.', 409)
    if (error?.code === '42501') return errorResponse('Use an available invitation for your signed-in email.', 403)
    if (error) return errorResponse('Could not accept the invitation. Try again.', 503)
    return Response.json(null)
  }

  if (!scope && request.method === 'POST') {
    const name = cleanName((await readBody(request)).name)
    if (!name) return errorResponse('Enter a household name of up to 80 characters.', 400)
    const { data, error } = await supabase.rpc('create_household', { household_name: name })
    if (error?.code === '23505') return errorResponse('You already belong to a household.', 409)
    if (error) return errorResponse('Could not create the household. Try again.', 503)
    return Response.json({ ...data, owner: true }, { status: 201 })
  }

  const { data: membership, error: membershipError } = await supabase
    .from('household_members')
    .select('household_id, role, household:households!inner(id, name)')
    .eq('parent_id', user.id)
    .maybeSingle()
  if (membershipError) return errorResponse('Could not check household access. Try again.', 503)

  if (!scope) {
    return request.method === 'GET'
      ? Response.json(membership ? { ...membership.household, owner: membership.role === 'owner' } : null)
      : errorResponse('Method not allowed.', 405)
  }

  const [, householdId, resource] = scope
  if (!isId(householdId) || membership?.household_id !== householdId) {
    return errorResponse('You do not have access to this household.', 403)
  }
  const runLedger = (operation: LedgerRequest) =>
    getLedger(householdId).run(householdId, operation, { token, parentId: user.id })
  if (resource === 'parents' && request.method === 'GET') {
    const { data, error } = await supabase.rpc('household_parents', { household: householdId })
    return error ? errorResponse('Could not load parents. Try again.', 503) : Response.json(data)
  }
  if ((resource === 'invitations' || resource === 'remove-parent') && request.method === 'POST') {
    if (membership.role !== 'owner') return errorResponse('Only the household owner can manage parents.', 403)
    const body = await readBody(request)
    if (resource === 'remove-parent') {
      if (!isId(body.parentId)) return errorResponse('Choose a parent to remove.', 400)
      return runLedger({ type: 'removeParent', parentId: body.parentId })
    }
    if (typeof body.email !== 'string') return errorResponse('Enter an email address.', 400)
    const { data, error } = await supabase.rpc('invite_parent', { household: householdId, invited_email: body.email })
    if (error?.code === '22023') return errorResponse('Enter a valid email address.', 400)
    if (error?.code === '42501') return errorResponse('Only the household owner can manage parents.', 403)
    return error ? errorResponse('Could not create the invitation. Try again.', 503) : Response.json({ token: data })
  }

  if ((resource === 'archive' || resource === 'restore' || resource === 'share' || resource === 'revoke-share') && request.method === 'POST') {
    const { kidId, duration } = await readBody(request)
    if (!isId(kidId)) return errorResponse('Choose a kid profile.', 400)
    if (resource === 'revoke-share') return runLedger({ type: 'revokeShare', kidId })
    if (resource !== 'share') return runLedger({ type: resource, kidId })
    if (!shareDurations.some(({ value }) => value === duration)) {
      return errorResponse('Choose a share duration.', 400)
    }
    const secret = crypto.randomUUID()
    const expiresAt = duration === 'never' ? null : new Date(Date.now() + Number(duration) * 86_400_000).toISOString()
    const response = await runLedger({
      type: 'createShare', kidId, expiresAt, tokenHash: await hashShareToken(secret),
    })
    if (!response.ok) return response
    return Response.json({ ledger: await response.json(), token: `${householdId}.${secret}` })
  }
  if (!resource && request.method === 'GET') return runLedger({ type: 'read' })

  if (resource === 'kids' && request.method === 'POST') {
    const data = parseKid(await readBody(request))
    if (!data) return errorResponse('Check the kid’s name and initial balance.', 400)
    return runLedger({ type: 'addKid', data })
  }
  if (resource === 'adjustments' && request.method === 'POST') {
    const data = parseAdjustment(await readBody(request))
    if (!data) return errorResponse('Check the adjustment amount, reason, effective date, and reference.', 400)
    return runLedger({ type: 'adjustment', data })
  }
  if ((resource === 'awards' || resource === 'spends') && request.method === 'POST') {
    const data = parseMoneyEntry(await readBody(request))
    const type = resource === 'awards' ? 'award' : 'spend'
    if (!data) return errorResponse(`Check the ${type} amount, effective date, and description.`, 400)
    return runLedger({ type, data })
  }
  return errorResponse('Method not allowed.', 405)
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      const response = await handle(request, env)
      return new Response(response.body, {
        status: response.status,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      })
    } catch (cause) {
      console.error('Kid Cash request failed', cause)
      return errorResponse('Could not complete this request. Try again.', 503)
    }
  },
}
