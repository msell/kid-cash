import { createClient } from '@supabase/supabase-js'
import type { AddKid, RecordAdjustment, RecordMoney } from '@kid-cash/ledger/types'
import { maxEntryCents } from '@kid-cash/ledger/types'
import type { CfTypes, SyncBackendRpcInterface } from '@livestore/sync-cf/cf-worker'

export type LedgerRequest =
  | { type: 'read' }
  | { type: 'removeParent'; parentId: string }
  | { type: 'readShare'; tokenHash: string }
  | { type: 'createShare'; kidId: string; tokenHash: string; expiresAt: string | null }
  | { type: 'revokeShare'; kidId: string }
  | { type: 'archive'; kidId: string }
  | { type: 'restore'; kidId: string }
  | { type: 'addKid'; data: AddKid }
  | { type: 'award' | 'spend'; data: RecordMoney }
  | { type: 'adjustment'; data: RecordAdjustment }

export type ParentSession = { token: string; parentId: string }

interface HouseholdLedgerBinding {
  __DURABLE_OBJECT_BRAND: never
  run(householdId: string, operation: LedgerRequest, session?: ParentSession): Promise<Response>
}

export type Env = {
  SUPABASE_URL: string
  SUPABASE_PUBLISHABLE_KEY: string
  HOUSEHOLD_LEDGER: CfTypes.DurableObjectNamespace<HouseholdLedgerBinding>
  SYNC_BACKEND_DO: CfTypes.DurableObjectNamespace<SyncBackendRpcInterface>
}

export const errorResponse = (message: string, status: number) => Response.json({ error: message }, { status })
export const isId = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)

const isDate = (value: unknown): value is string => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(value)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

const isMoney = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && Math.abs(value) <= maxEntryCents

export const cleanName = (value: unknown): string =>
  typeof value === 'string' && value.trim().length <= 80 ? value.trim() : ''

export function parseKid(input: Record<string, unknown>): AddKid | undefined {
  const { id, initialCents, effectiveDate } = input
  const name = cleanName(input.name)
  if (name && isId(id) && isMoney(initialCents) && isDate(effectiveDate)) {
    return { id, name, initialCents, effectiveDate }
  }
}

function parseEntryFields({ id, kidId, amountCents, effectiveDate }: Record<string, unknown>) {
  if (isId(id) && isId(kidId) && isMoney(amountCents) && isDate(effectiveDate)) {
    return { id, kidId, amountCents, effectiveDate }
  }
}

export function parseMoneyEntry(input: Record<string, unknown>): RecordMoney | undefined {
  const entry = parseEntryFields(input)
  const { description = '' } = input
  if (entry && entry.amountCents > 0 && typeof description === 'string' && description.trim().length <= 200) {
    return { ...entry, description: description.trim() }
  }
}

export function parseAdjustment(input: Record<string, unknown>): RecordAdjustment | undefined {
  const entry = parseEntryFields(input)
  const { reason, referenceId } = input
  if (
    entry && entry.amountCents !== 0 && typeof reason === 'string' &&
    reason.trim().length > 0 && reason.trim().length <= 200 &&
    (referenceId === undefined ||
      (typeof referenceId === 'string' && referenceId.length > 0 && referenceId.length <= 80))
  ) {
    return { ...entry, reason: reason.trim(), referenceId }
  }
}

export async function hashShareToken(token: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)))
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export function parentClient(env: Env, token: string) {
  return createClient(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  })
}
