import type { AddKid, RecordMoney } from '@kid-cash/ledger/types'
import { maxEntryCents } from '@kid-cash/ledger/types'
import type { CfTypes, SyncBackendRpcInterface } from '@livestore/sync-cf/cf-worker'

export type LedgerRequest =
  | { type: 'read' }
  | { type: 'addKid'; actor: string; data: AddKid }
  | { type: 'award' | 'spend'; actor: string; data: RecordMoney }

interface HouseholdLedgerBinding {
  __DURABLE_OBJECT_BRAND: never
  run(householdId: string, operation: LedgerRequest): Promise<Response>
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

export function parseMoneyEntry(input: Record<string, unknown>): RecordMoney | undefined {
  const { id, kidId, amountCents, effectiveDate, description = '' } = input
  if (
    isId(id) && isId(kidId) && isMoney(amountCents) && amountCents > 0 && isDate(effectiveDate) &&
    typeof description === 'string' && description.trim().length <= 200
  ) {
    return { id, kidId, amountCents, effectiveDate, description: description.trim() }
  }
}
