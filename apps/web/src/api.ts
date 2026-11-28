import { createClient } from '@supabase/supabase-js'
import type { AddKid, Household, HouseholdLedger, Parent, RecordAdjustment, RecordMoney, ShareDuration, SharedLedger } from '@kid-cash/ledger/types'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
let supabase: ReturnType<typeof createClient> | undefined

class SignInRequired extends Error {}

function auth() {
  if (!url || !key) throw new Error('Supabase is not configured for this app.')
  supabase ??= createClient(url, key)
  return supabase.auth
}

async function request<T>(path = '', body?: object, base = '/api/households'): Promise<T> {
  const { data: { session }, error } = await auth().getSession()
  if (error || !session) throw new Error('Your session has expired. Sign in again to continue.')
  const response = await fetch(base + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      Authorization: `Bearer ${session.access_token}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  }).catch(() => {
    throw new Error('Could not reach Kid Cash. Check your connection and try again.')
  })
  if (response.status === 401) throw new SignInRequired('Sign in to continue.')
  if (!response.ok) {
    const body = await response.json().catch(() => null)
    throw new Error(body?.error ?? 'Could not complete this request. Try again.')
  }
  return response.json()
}

export async function signInCode(email: string) {
  const { error } = await auth().signInWithOtp({ email })
  if (error) throw new Error(error.message)
}

export async function verifyCode(email: string, token: string) {
  const { error } = await auth().verifyOtp({ email, token, type: 'email' })
  if (error) throw new Error(error.message)
}

export async function signOut() {
  const { error } = await auth().signOut({ scope: 'local' })
  if (error) throw new Error(error.message)
}

export async function loadDashboard() {
  const signedOut = { parentId: null, household: null, ledger: null, parents: [] }
  const { data: { session }, error } = await auth().getSession()
  if (error) throw new Error(error.message)
  if (!session) return signedOut
  try {
    const household = await request<Household | null>()
    const [ledger, parents] = household
      ? await Promise.all([request<HouseholdLedger>(`/${household.id}`), loadParents(household.id)])
      : [null, []]
    return { parentId: session.user.id, household, ledger, parents }
  } catch (error) {
    if (!(error instanceof SignInRequired)) throw error
    await signOut()
    return signedOut
  }
}

export const createHousehold = (name: string) => request<Household>('', { name })
export const addKid = (householdId: string, kid: AddKid) => request<HouseholdLedger>(`/${householdId}/kids`, kid)
export const recordMoney = (householdId: string, kind: 'award' | 'spend', entry: RecordMoney) =>
  request<HouseholdLedger>(`/${householdId}/${kind}s`, entry)

export const recordAdjustment = (householdId: string, entry: RecordAdjustment) =>
  request<HouseholdLedger>(`/${householdId}/adjustments`, entry)

export const loadParents = (householdId: string) => request<Parent[]>(`/${householdId}/parents`)
export const inviteParent = (householdId: string, email: string) =>
  request<{ token: string }>(`/${householdId}/invitations`, { email })
export const acceptInvitation = (invitation: string) => request<null>('', { invitation }, '/api/parent-invitation')
export const removeParent = (householdId: string, parentId: string) =>
  request<null>(`/${householdId}/remove-parent`, { parentId })

export const shareKid = (householdId: string, kidId: string, duration: ShareDuration) =>
  request<{ token: string; ledger: HouseholdLedger }>(`/${householdId}/share`, { kidId, duration })
export const revokeShare = (householdId: string, kidId: string) =>
  request<HouseholdLedger>(`/${householdId}/revoke-share`, { kidId })
export const setArchived = (householdId: string, kidId: string, action: 'archive' | 'restore') =>
  request<HouseholdLedger>(`/${householdId}/${action}`, { kidId })

export async function loadSharedLedger(token: string): Promise<SharedLedger> {
  const response = await fetch('/api/shared-ledger', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }),
    cache: 'no-store',
  })
  if (!response.ok) {
    throw new Error(response.status === 404 ? 'This share link is unavailable.' : 'Could not load the shared ledger. Try again.')
  }
  return response.json()
}
