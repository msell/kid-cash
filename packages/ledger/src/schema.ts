import { Events, makeSchema, Schema, State } from '@livestore/livestore'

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
  entries: State.SQLite.table({
    name: 'entries',
    columns: {
      id: State.SQLite.text({ primaryKey: true }),
      kidId: State.SQLite.text(),
      kind: State.SQLite.text({ schema: Schema.Literals(['opening', 'award']) }),
      amountCents: State.SQLite.integer(),
      description: State.SQLite.text(),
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
  awardRecorded: Events.synced({
    name: 'v1.AwardRecorded',
    schema: Schema.Struct({
      id: Schema.String,
      kidId: Schema.String,
      amountCents: Schema.Int,
      description: Schema.String,
      ...attribution,
    }),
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
  'v1.AwardRecorded': (award) => tables.entries.insert({ ...award, kind: 'award' }),
})

export const schema = makeSchema({
  events,
  state: State.SQLite.makeState({ tables, materializers }),
})
