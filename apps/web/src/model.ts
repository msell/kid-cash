import { Effect, Schema } from 'effect'
import { Command, Runtime, Update } from 'foldkit'
import { defineMessageUnion } from 'foldkit/message'
import { moneyEntryKinds, maxEntryCents } from '@kid-cash/ledger/types'
import * as api from './api'

const Text = Schema.String
const Household = Schema.Struct({ id: Text, name: Text })
const EntryFields = {
  id: Text, kidId: Text, amountCents: Schema.Int, effectiveDate: Text, recordedAt: Text, parentId: Text,
}
const Ledger = Schema.Struct({
  kids: Schema.Array(Schema.Struct({ id: Text, name: Text, balanceCents: Schema.Int })),
  entries: Schema.Array(Schema.Union([
    Schema.Struct({ ...EntryFields, kind: Schema.Literals(moneyEntryKinds), description: Text }),
    Schema.Struct({
      ...EntryFields, kind: Schema.Literal('adjustment'), reason: Text, referenceId: Schema.optionalKey(Text),
    }),
  ])),
})
const Dashboard = Schema.Struct({
  parentId: Schema.NullOr(Text),
  household: Schema.NullOr(Household),
  ledger: Schema.NullOr(Ledger),
})
const Field = Schema.Literals(['email', 'code', 'householdName', 'kidName', 'amount', 'description', 'effectiveDate', 'referenceId'])
const forms = ['addKid', 'award', 'spend', 'adjustment'] as const
const Action = Schema.Literals(['load', 'sendCode', 'verifyCode', 'signOut', 'createHousehold', ...forms])

export const Model = Schema.Struct({
  stage: Schema.Literals(['loading', 'email', 'code', 'household', 'dashboard']),
  ...Dashboard.fields,
  email: Text,
  code: Text,
  householdName: Text,
  kidName: Text,
  amount: Text,
  description: Text,
  referenceId: Text,
  selectedId: Text,
  form: Schema.Literals(['none', ...forms]),
  writeId: Text,
  effectiveDate: Text,
  pending: Schema.Boolean,
  error: Text,
  status: Text,
})
export type Model = typeof Model.Type

export const Message = defineMessageUnion({
  Edited: { field: Field, value: Text },
  Submitted: { action: Action },
  ChangedEmail: {},
  SelectedKid: { id: Text },
  OpenedForm: { form: Schema.Literals(forms), id: Text },
  ClosedForm: {},
  Loaded: Dashboard.fields,
  SentCode: {},
  SignedOut: {},
  CreatedHousehold: { household: Household },
  SavedLedger: { ledger: Ledger },
  Failed: { error: Text },
})
export type Message = typeof Message.Type

const blank: Model = {
  stage: 'loading', parentId: null, household: null, ledger: null,
  email: '', code: '', householdName: '', kidName: '', amount: '', description: '',
  referenceId: '', selectedId: '', form: 'none', writeId: '', effectiveDate: '', pending: false, error: '', status: '',
}

export function parseCents(input: string): number | undefined {
  const parts = input.trim().match(/^([+-]?)(\d{0,9})(?:\.(\d{1,2}))?$/)
  if (!parts) return undefined
  const [, sign, dollars, cents = ''] = parts
  if (!dollars && !cents) return undefined
  const value = Number(dollars) * 100 + Number(cents.padEnd(2, '0'))
  if (value > maxEntryCents) return undefined
  return sign === '-' && value !== 0 ? -value : value
}

export function localDate() {
  const today = new Date()
  return [
    today.getFullYear(),
    String(today.getMonth() + 1).padStart(2, '0'),
    String(today.getDate()).padStart(2, '0'),
  ].join('-')
}

const Run = Command.define('Run', {
  args: { action: Action, model: Model },
  messages: [
    Message.Loaded, Message.SentCode, Message.SignedOut, Message.CreatedHousehold,
    Message.SavedLedger, Message.Failed,
  ],
  execute: ({ action, model }) => Effect.match(
    Effect.tryPromise({
      try: async () => {
        switch (action) {
          case 'load':
            return Message.Loaded(await api.loadDashboard())
          case 'sendCode':
            await api.signInCode(model.email.trim())
            return Message.SentCode()
          case 'verifyCode':
            await api.verifyCode(model.email.trim(), model.code.trim())
            return Message.Loaded(await api.loadDashboard())
          case 'signOut':
            await api.signOut()
            return Message.SignedOut()
          case 'createHousehold':
            return Message.CreatedHousehold({ household: await api.createHousehold(model.householdName.trim()) })
          case 'addKid': {
            const ledger = await api.addKid(model.household!.id, {
              id: model.writeId,
              effectiveDate: model.effectiveDate,
              name: model.kidName.trim(),
              initialCents: parseCents(model.amount) ?? 0,
            })
            return Message.SavedLedger({ ledger })
          }
          case 'award':
          case 'spend':
          case 'adjustment': {
            const amountCents = parseCents(model.amount)
            if (!model.household || amountCents === undefined) throw new Error('Could not record this entry.')
            const entry = {
              id: model.writeId,
              effectiveDate: model.effectiveDate,
              kidId: model.selectedId,
              amountCents,
            }
            const ledger = action === 'adjustment'
              ? await api.recordAdjustment(model.household.id, {
                ...entry, reason: model.description.trim(), referenceId: model.referenceId || undefined,
              })
              : await api.recordMoney(model.household.id, action, { ...entry, description: model.description.trim() })
            return Message.SavedLedger({ ledger })
          }
        }
      },
      catch: (error) => error instanceof Error ? error.message : 'Something went wrong. Try again.',
    }),
    { onSuccess: (message) => message, onFailure: (error) => Message.Failed({ error }) },
  ),
})

export const init: Runtime.ApplicationInit<Model, Message> = () => ({
  model: { ...blank, pending: true },
  commands: [Run({ action: 'load', model: blank })],
})

export const update = (model: Model, message: Message) =>
  Message.match<Update.Return<Model, Message>>(message, {
    Edited: ({ field, value }) => ({
      model: { ...model, [field]: value, error: '', status: '', writeId: '' },
    }),
    Submitted: ({ action }) => {
      if (model.pending) return { model }
      const amount = parseCents(model.amount)
      if (
        (action === 'addKid' && model.amount.trim() !== '' && amount === undefined) ||
        ((action === 'award' || action === 'spend') && (amount === undefined || amount <= 0))
      ) {
        return { model: { ...model, error: 'Enter a valid USD amount with up to two decimal places.' } }
      }
      if (action === 'adjustment' && (!amount || !model.description.trim())) {
        return { model: { ...model, error: 'Enter a nonzero USD amount and a reason for the adjustment.' } }
      }
      const write = action === 'award' || action === 'spend' || action === 'addKid' || action === 'adjustment'
      const next = {
        ...model, pending: true, error: '', status: '',
        ...(write ? {
          writeId: model.writeId || crypto.randomUUID(),
          effectiveDate: model.effectiveDate || localDate(),
        } : {}),
      }
      return { model: next, commands: [Run({ action, model: next })] }
    },
    ChangedEmail: () => ({ model: { ...model, stage: 'email', code: '', error: '' } }),
    SelectedKid: ({ id }) => ({ model: { ...model, selectedId: id, form: 'none', error: '', status: '' } }),
    OpenedForm: ({ form, id }) => ({
      model: {
        ...model, form, selectedId: id || model.selectedId, kidName: '', amount: '', description: '', referenceId: '',
        error: '', status: '', writeId: '', effectiveDate: form === 'addKid' ? '' : localDate(),
      },
    }),
    ClosedForm: () => ({ model: { ...model, form: 'none', error: '' } }),
    Loaded: ({ parentId, household, ledger }) => ({
      model: {
        ...blank, parentId, household, ledger,
        stage: household ? 'dashboard' : parentId ? 'household' : 'email',
      },
    }),
    SentCode: () => ({ model: { ...model, stage: 'code', code: '', pending: false } }),
    SignedOut: () => ({ model: { ...blank, stage: 'email' } }),
    CreatedHousehold: ({ household }) => ({
      model: { ...model, household, ledger: { kids: [], entries: [] }, stage: 'dashboard', pending: false },
    }),
    SavedLedger: ({ ledger }) => ({
      model: {
        ...model, ledger, selectedId: model.form === 'addKid' ? model.writeId : model.selectedId,
        form: 'none', pending: false, status: 'Saved',
      },
    }),
    Failed: ({ error }) => ({ model: { ...model, error, pending: false, status: '' } }),
  })
