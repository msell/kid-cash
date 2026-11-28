export type Household = { id: string; name: string; owner: boolean }

export type Kid = { id: string; name: string; balanceCents: number; archived: boolean; shareExpiresAt?: string | null }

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

export const shareDurations = [
  { value: '1', label: '1 day' },
  { value: '7', label: '7 days' },
  { value: '30', label: '30 days' },
  { value: 'never', label: 'No expiration' },
] as const

export type ShareDuration = typeof shareDurations[number]['value']

export type Parent = { id: string; email: string; active: boolean; owner: boolean }
export type SharedLedger = {
  name: string
  balanceCents: number
  entries: {
    kind: typeof ledgerEntryKinds[number]
    amountCents: number
    effectiveDate: string
    description?: string
  }[]
}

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
