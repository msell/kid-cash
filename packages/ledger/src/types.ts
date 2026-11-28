export type Household = { id: string; name: string }

export type Kid = { id: string; name: string; balanceCents: number }

export const ledgerEntryKinds = ['opening', 'award', 'spend'] as const

export type LedgerEntry = {
  id: string
  kidId: string
  kind: typeof ledgerEntryKinds[number]
  amountCents: number
  description: string
  effectiveDate: string
  recordedAt: string
  parentId: string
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

export const maxEntryCents = 99_999_999_999
