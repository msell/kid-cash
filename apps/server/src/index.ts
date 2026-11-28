import { createClient } from '@supabase/supabase-js'
import { cleanName, errorResponse, isId, parseAdjustment, parseMoneyEntry, parseKid, type Env } from './contracts'

export { HouseholdLedgerDO, SyncBackendDO } from './household-ledger'

async function readBody(request: Request): Promise<Record<string, unknown>> {
  const body: unknown = await request.json().catch(() => null)
  return typeof body === 'object' && body !== null && !Array.isArray(body)
    ? body as Record<string, unknown>
    : {}
}

async function handle(request: Request, env: Env): Promise<Response> {
  const path = new URL(request.url).pathname
  const scope = path.match(/^\/api\/households\/([^/]+)(?:\/(kids|awards|spends|adjustments))?$/)
  if (path !== '/api/households' && !scope) return errorResponse('Page not found.', 404)
  const token = request.headers.get('Authorization')?.match(/^Bearer (\S+)$/i)?.[1]
  if (!token) return errorResponse('Sign in to continue.', 401)

  const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  })
  const { data: { user }, error: authError } = await supabase.auth.getUser(token)
  if (!user) {
    return authError?.status && authError.status >= 500
      ? errorResponse('Sign-in is temporarily unavailable.', 503)
      : errorResponse('Sign in to continue.', 401)
  }

  if (!scope && request.method === 'POST') {
    const name = cleanName((await readBody(request)).name)
    if (!name) return errorResponse('Enter a household name of up to 80 characters.', 400)
    const { data, error } = await supabase.rpc('create_household', { household_name: name })
    if (error?.code === '23505') return errorResponse('You already belong to a household.', 409)
    if (error) return errorResponse('Could not create the household. Try again.', 503)
    return Response.json(data, { status: 201 })
  }

  const { data: membership, error: membershipError } = await supabase
    .from('household_members')
    .select('household_id, household:households!inner(id, name)')
    .eq('parent_id', user.id)
    .maybeSingle()
  if (membershipError) return errorResponse('Could not check household access. Try again.', 503)

  if (!scope) {
    return request.method === 'GET'
      ? Response.json(membership?.household ?? null)
      : errorResponse('Method not allowed.', 405)
  }

  const [, householdId, resource] = scope
  if (!isId(householdId) || membership?.household_id !== householdId) {
    return errorResponse('You do not have access to this household.', 403)
  }
  const ledger = env.HOUSEHOLD_LEDGER.get(env.HOUSEHOLD_LEDGER.idFromName(householdId))
  if (!resource && request.method === 'GET') return ledger.run(householdId, { type: 'read' })

  if (resource === 'kids' && request.method === 'POST') {
    const data = parseKid(await readBody(request))
    if (!data) return errorResponse('Check the kid’s name and initial balance.', 400)
    return ledger.run(householdId, { type: 'addKid', actor: user.id, data })
  }
  if (resource === 'adjustments' && request.method === 'POST') {
    const data = parseAdjustment(await readBody(request))
    if (!data) return errorResponse('Check the adjustment amount, reason, effective date, and reference.', 400)
    return ledger.run(householdId, { type: 'adjustment', actor: user.id, data })
  }
  if ((resource === 'awards' || resource === 'spends') && request.method === 'POST') {
    const data = parseMoneyEntry(await readBody(request))
    const type = resource === 'awards' ? 'award' : 'spend'
    if (!data) return errorResponse(`Check the ${type} amount, effective date, and description.`, 400)
    return ledger.run(householdId, { type, actor: user.id, data })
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
