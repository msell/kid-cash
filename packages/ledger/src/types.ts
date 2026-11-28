export type Household = { id: string; name: string }

export type Kid = { id: string; name: string; balanceCents: number }

export const moneyEntryKinds = ['opening', 'award', 'spend'] as const
export const ledgerEntryKinds = [...moneyEntryKinds, 'adjustment'] as const

export type LedgerEntry = {
  id: string
  kidId: string
  amountCents: number
  effectiveDate: string
  recordedAt: string
  parentId: string
} & (
  | { kind: typeof moneyEntryKinds[number]; description: string }
  | { kind: 'adjustment'; reason: string; referenceId?: string }
)

export type HouseholdLedger = { kids: Kid[]; entries: LedgerEntry[] }

export type AddKid = {
  id: string
  name: string
  initialCents: number
  effectiveDate: string
}

export type RecordMoney = {
  id: string
  kidId: string
  amountCents: number
  description: string
  effectiveDate: string
}

export type RecordAdjustment = Omit<RecordMoney, 'description'> & {
  reason: string
  referenceId?: string
}

export const maxEntryCents = 99_999_999_999
