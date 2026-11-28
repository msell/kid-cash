export type Household = { id: string; name: string }

export type Kid = { id: string; name: string; balanceCents: number }

export type LedgerEntry = {
  id: string
  kidId: string
  kind: 'opening' | 'award'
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

export type Award = {
  id: string
  kidId: string
  amountCents: number
  description: string
  effectiveDate: string
}

export const maxEntryCents = 99_999_999_999
