import { createClient } from '@supabase/supabase-js'
import type { AddKid, Household, HouseholdLedger, RecordAdjustment, RecordMoney } from '@kid-cash/ledger/types'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
const supabase = url && key ? createClient(url, key) : undefined

function auth() {
  if (!supabase) throw new Error('Supabase is not configured for this app.')
  return supabase.auth
}

async function request<T>(path = '', body?: object): Promise<T> {
  const { data: { session }, error } = await auth().getSession()
  if (error || !session) throw new Error('Your session has expired. Sign in again to continue.')
  const response = await fetch(`/api/households${path}`, {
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
  const { data: { session }, error } = await auth().getSession()
  if (error) throw new Error(error.message)
  if (!session) return { parentId: null, household: null, ledger: null }
  const household = await request<Household | null>()
  const ledger = household ? await request<HouseholdLedger>(`/${household.id}`) : null
  return { parentId: session.user.id, household, ledger }
}

export const createHousehold = (name: string) => request<Household>('', { name })
export const addKid = (householdId: string, kid: AddKid) => request<HouseholdLedger>(`/${householdId}/kids`, kid)
export const recordMoney = (householdId: string, kind: 'award' | 'spend', entry: RecordMoney) =>
  request<HouseholdLedger>(`/${householdId}/${kind}s`, entry)

export const recordAdjustment = (householdId: string, entry: RecordAdjustment) =>
  request<HouseholdLedger>(`/${householdId}/adjustments`, entry)
