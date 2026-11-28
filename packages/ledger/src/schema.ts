import { Events, makeSchema, Schema, State } from '@livestore/livestore'
import { ledgerEntryKinds } from './types'

export const tables = {
  kids: State.SQLite.table({
    name: 'kids',
    columns: {
      id: State.SQLite.text({ primaryKey: true }),
      name: State.SQLite.text(),
      parentId: State.SQLite.text(),
      initialCents: State.SQLite.integer(),
      effectiveDate: State.SQLite.text(),
    },
  }),
  archivedKids: State.SQLite.table({
    name: 'archived_kids',
    columns: { kidId: State.SQLite.text({ primaryKey: true }) },
  }),
  kidShares: State.SQLite.table({
    name: 'kid_shares',
    columns: {
      kidId: State.SQLite.text({ primaryKey: true }),
      tokenHash: State.SQLite.text(),
      expiresAt: State.SQLite.text({ nullable: true }),
    },
    indexes: [{ name: 'kid_shares_by_token', columns: ['tokenHash'] }],
  }),
  entries: State.SQLite.table({
    name: 'entries',
    columns: {
      id: State.SQLite.text({ primaryKey: true }),
      kidId: State.SQLite.text(),
      kind: State.SQLite.text({ schema: Schema.Literals(ledgerEntryKinds) }),
      amountCents: State.SQLite.integer(),
      description: State.SQLite.text(),
      referenceId: State.SQLite.text({ nullable: true, default: null }),
      effectiveDate: State.SQLite.text(),
      recordedAt: State.SQLite.text(),
      parentId: State.SQLite.text(),
    },
    indexes: [{ name: 'entries_by_kid', columns: ['kidId'] }],
  }),
}

const attribution = {
  effectiveDate: Schema.String,
  recordedAt: Schema.String,
  parentId: Schema.String,
}

const moneyEntry = Schema.Struct({
  id: Schema.String,
  kidId: Schema.String,
  amountCents: Schema.Int,
  description: Schema.String,
  ...attribution,
})

export const events = {
  kidAdded: Events.synced({
    name: 'v1.KidAdded',
    schema: Schema.Struct({
      id: Schema.String,
      name: Schema.String,
      initialCents: Schema.Int,
      ...attribution,
    }),
  }),
  kidArchived: Events.synced({
    name: 'v1.KidArchived',
    schema: Schema.Struct({ kidId: Schema.String }),
  }),
  kidRestored: Events.synced({
    name: 'v1.KidRestored',
    schema: Schema.Struct({ kidId: Schema.String }),
  }),
  kidShareCreated: Events.synced({
    name: 'v1.KidShareCreated',
    schema: Schema.Struct({
      kidId: Schema.String, tokenHash: Schema.String, expiresAt: Schema.NullOr(Schema.String),
    }),
  }),
  kidShareRevoked: Events.synced({
    name: 'v1.KidShareRevoked',
    schema: Schema.Struct({ kidId: Schema.String }),
  }),
  awardRecorded: Events.synced({
    name: 'v1.AwardRecorded',
    schema: moneyEntry,
  }),
  adjustmentRecorded: Events.synced({
    name: 'v1.AdjustmentRecorded',
    schema: Schema.Struct({ ...moneyEntry.fields, referenceId: Schema.NullOr(Schema.String) }),
  }),
  spendRecorded: Events.synced({
    name: 'v1.SpendRecorded',
    schema: moneyEntry,
  }),
}

const materializers = State.SQLite.materializers(events, {
  'v1.KidAdded': ({ id, name, initialCents, parentId, effectiveDate, recordedAt }) => {
    const kid = tables.kids.insert({ id, name, initialCents, parentId, effectiveDate })
    if (initialCents === 0) return kid
    return [
      kid,
      tables.entries.insert({
        id: `opening:${id}`,
        kidId: id,
        kind: 'opening',
        amountCents: initialCents,
        description: '',
        effectiveDate,
        recordedAt,
        parentId,
      }),
    ]
  },
  'v1.KidArchived': ({ kidId }) => [
    tables.archivedKids.insert({ kidId }),
    tables.kidShares.delete().where({ kidId }),
  ],
  'v1.KidRestored': ({ kidId }) => tables.archivedKids.delete().where({ kidId }),
  'v1.KidShareCreated': (share) => [
    tables.kidShares.delete().where({ kidId: share.kidId }),
    tables.kidShares.insert(share),
  ],
  'v1.KidShareRevoked': ({ kidId }) => tables.kidShares.delete().where({ kidId }),
  'v1.AwardRecorded': (award) => tables.entries.insert({ ...award, kind: 'award' }),
  'v1.AdjustmentRecorded': (adjustment) => tables.entries.insert({ ...adjustment, kind: 'adjustment' }),
  'v1.SpendRecorded': (spend) => tables.entries.insert({ ...spend, kind: 'spend' }),
})

export const schema = makeSchema({
  events,
  state: State.SQLite.makeState({ tables, materializers }),
})
