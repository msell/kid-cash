import { Effect, Schema } from 'effect'
import { Command, Runtime, Update } from 'foldkit'
import { defineMessageUnion } from 'foldkit/message'
import { ledgerEntryKinds, moneyEntryKinds, maxEntryCents, shareDurations } from '@kid-cash/ledger/types'
import * as api from './api'

const Text = Schema.String
const Theme = Schema.Literals(['light', 'dark'])
type Theme = typeof Theme.Type

function setThemeColor(theme: Theme) {
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#241F18' : '#F6F1E8')
}
const Household = Schema.Struct({ id: Text, name: Text, owner: Schema.Boolean })
const EntryFields = {
  id: Text, kidId: Text, amountCents: Schema.Int, effectiveDate: Text, recordedAt: Text, parentId: Text,
}
const Ledger = Schema.Struct({
  kids: Schema.Array(Schema.Struct({ id: Text, name: Text, balanceCents: Schema.Int, archived: Schema.Boolean,
    shareExpiresAt: Schema.optionalKey(Schema.NullOr(Text)), })),
  entries: Schema.Array(Schema.Union([
    Schema.Struct({ ...EntryFields, kind: Schema.Literals(moneyEntryKinds), description: Text }),
    Schema.Struct({
      ...EntryFields, kind: Schema.Literal('adjustment'), reason: Text, referenceId: Schema.optionalKey(Text),
    }),
  ])),
})
const SharedLedger = Schema.Struct({
  name: Text,
  balanceCents: Schema.Int,
  entries: Schema.Array(Schema.Struct({
    kind: Schema.Literals(ledgerEntryKinds), amountCents: Schema.Int, effectiveDate: Text,
    description: Schema.optionalKey(Text),
  })),
})
const Parents = Schema.Array(Schema.Struct({ id: Text, email: Text, active: Schema.Boolean, owner: Schema.Boolean }))
const ShareDuration = Schema.Literals(shareDurations.map(({ value }) => value))
const Dashboard = Schema.Struct({
  parentId: Schema.NullOr(Text),
  household: Schema.NullOr(Household),
  ledger: Schema.NullOr(Ledger),
  parents: Parents,
})
const Field = Schema.Literals(['email', 'code', 'householdName', 'kidName', 'amount', 'description', 'effectiveDate', 'referenceId', 'inviteEmail', 'shareDuration'])
const forms = ['addKid', 'award', 'spend', 'adjustment'] as const
const Action = Schema.Literals(['load', 'sendCode', 'verifyCode', 'signOut', 'createHousehold', 'refresh', 'inviteParent', 'acceptInvitation', 'removeParent',
  'createShare', 'revokeShare', 'archive', 'restore', ...forms])

export const Model = Schema.Struct({
  theme: Theme,
  stage: Schema.Literals(['loading', 'email', 'code', 'household', 'dashboard', 'shared']),
  ...Dashboard.fields,
  invitation: Text,
  inviteEmail: Text,
  inviteLink: Text,
  shareLink: Text,
  shareDuration: ShareDuration,
  sharedToken: Text,
  sharedLedger: Schema.NullOr(SharedLedger),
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
  SelectedTheme: { theme: Theme },
  Edited: { field: Field, value: Text },
  Submitted: { action: Action, targetId: Schema.optionalKey(Text) },
  DismissedInvitation: {},
  ChangedEmail: {},
  SelectedKid: { id: Text },
  OpenedForm: { form: Schema.Literals(forms), id: Text },
  ClosedForm: {},
  Loaded: Dashboard.fields,
  SentCode: {},
  SignedOut: {},
  CreatedHousehold: { household: Household },
  LoadedShare: { ledger: SharedLedger },
  InvitedParent: { link: Text },
  AcceptedInvitation: {},
  RemovedParent: { parents: Parents },
  SavedLedger: { ledger: Ledger, shareLink: Schema.optionalKey(Text) },
  Failed: { error: Text },
})
export type Message = typeof Message.Type

const blank: Omit<Model, 'theme'> = {
  stage: 'loading', parentId: null, household: null, ledger: null, parents: [],
  invitation: '', inviteEmail: '', inviteLink: '', shareLink: '', shareDuration: '7', sharedToken: '', sharedLedger: null,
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
  args: { action: Action, model: Model, targetId: Schema.optionalKey(Text) },
  messages: [
    Message.Loaded, Message.SentCode, Message.SignedOut, Message.CreatedHousehold,
    Message.SavedLedger, Message.LoadedShare, Message.InvitedParent, Message.AcceptedInvitation,
    Message.RemovedParent, Message.Failed,
  ],
  execute: ({ action, model, targetId }) => Effect.match(
    Effect.tryPromise({
      try: async () => {
        switch (action) {
          case 'load':
            if (model.sharedToken) return Message.LoadedShare({ ledger: await api.loadSharedLedger(model.sharedToken) })
            return Message.Loaded(await api.loadDashboard())
          case 'refresh':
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
          case 'acceptInvitation':
            await api.acceptInvitation(model.invitation)
            return Message.AcceptedInvitation()
          case 'inviteParent': {
            if (!model.household) throw new Error('Choose a household.')
            const { token } = await api.inviteParent(model.household.id, model.inviteEmail.trim())
            return Message.InvitedParent({ link: linkTo('invite', token) })
          }
          case 'removeParent':
            if (!model.household || !targetId) throw new Error('Choose a parent to remove.')
            await api.removeParent(model.household.id, targetId)
            return Message.RemovedParent({ parents: await api.loadParents(model.household.id) })
          case 'createShare': {
            if (!model.household) throw new Error('Choose a household.')
            const { ledger, token } = await api.shareKid(model.household.id, model.selectedId, model.shareDuration)
            return Message.SavedLedger({ ledger, shareLink: linkTo('share', token) })
          }
          case 'revokeShare':
            if (!model.household) throw new Error('Choose a household.')
            return Message.SavedLedger({ ledger: await api.revokeShare(model.household.id, model.selectedId) })
          case 'archive':
          case 'restore':
            if (!model.household) throw new Error('Choose a household.')
            return Message.SavedLedger({ ledger: await api.setArchived(model.household.id, model.selectedId, action) })
          case 'addKid': {
            if (!model.household) throw new Error('Choose a household.')
            const ledger = await api.addKid(model.household.id, {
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

const tokenFromLocation = (kind: 'invite' | 'share') => new URLSearchParams(location.hash.slice(1)).get(kind) ?? ''
const linkTo = (kind: 'invite' | 'share', token: string) =>
  `${location.origin}${location.pathname}#${new URLSearchParams({ [kind]: token })}`
const clearInvitation = () => {
  if (tokenFromLocation('invite')) history.replaceState(history.state, '', location.pathname + location.search)
}

export const init: Runtime.ApplicationInit<Model, Message> = () => {
  const sharedToken = tokenFromLocation('share')
  const theme = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'
  const model: Model = {
    ...blank, theme, invitation: tokenFromLocation('invite'), sharedToken,
    stage: sharedToken ? 'shared' : 'loading', pending: true,
  }
  return { model, commands: [Run({ action: 'load', model })] }
}

export const update = (model: Model, message: Message) =>
  Message.match<Update.Return<Model, Message>>(message, {
    SelectedTheme: ({ theme }) => {
      document.documentElement.dataset.theme = theme
      setThemeColor(theme)
      try {
        localStorage.setItem('kid-cash-theme', theme)
      } catch {
        // Keep the current tab themed if the browser blocks persistence.
      }
      return { model: { ...model, theme } }
    },
    Edited: ({ field, value }) => {
      if (field === 'shareDuration' && !Schema.is(ShareDuration)(value)) return { model }
      return { model: { ...model, [field]: value, error: '', status: '', writeId: '' } }
    },
    Submitted: ({ action, targetId }) => {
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
        shareLink: action === 'addKid' || action === 'archive' || action === 'revokeShare' ? '' : model.shareLink,
        ...(write ? {
          writeId: model.writeId || crypto.randomUUID(),
          effectiveDate: model.effectiveDate || localDate(),
        } : {}),
      }
      return { model: next, commands: [Run({ action, model: next, targetId })] }
    },
    ChangedEmail: () => ({ model: { ...model, stage: 'email', code: '', error: '' } }),
    DismissedInvitation: () => {
      clearInvitation()
      return { model: { ...model, invitation: '', error: '' } }
    },
    SelectedKid: ({ id }) => ({ model: { ...model, selectedId: id, shareLink: '', form: 'none', error: '', status: '' } }),
    OpenedForm: ({ form, id }) => ({
      model: {
        ...model, form, shareLink: id && id !== model.selectedId ? '' : model.shareLink, selectedId: id || model.selectedId, kidName: '', amount: '', description: '', referenceId: '',
        error: '', status: '', writeId: '', effectiveDate: form === 'addKid' ? '' : localDate(),
      },
    }),
    ClosedForm: () => ({ model: { ...model, form: 'none', error: '' } }),
    Loaded: ({ parentId, household, ledger, parents }) => ({
      model: {
        ...blank, theme: model.theme, parentId, household, ledger, parents, invitation: tokenFromLocation('invite'),
        selectedId: ledger?.kids.some(({ id }) => id === model.selectedId) ? model.selectedId : '',
        stage: household ? 'dashboard' : parentId ? 'household' : 'email',
      },
    }),
    SentCode: () => ({ model: { ...model, stage: 'code', code: '', pending: false } }),
    SignedOut: () => ({ model: { ...blank, theme: model.theme, stage: 'email', invitation: model.invitation } }),
    CreatedHousehold: ({ household }) => ({
      model: { ...model, household, ledger: { kids: [], entries: [] }, stage: 'dashboard', pending: false },
    }),
    LoadedShare: ({ ledger }) => ({ model: { ...model, sharedLedger: ledger, pending: false } }),
    AcceptedInvitation: () => {
      clearInvitation()
      const next: Model = { ...blank, theme: model.theme, pending: true }
      return { model: next, commands: [Run({ action: 'load', model: next })] }
    },
    InvitedParent: ({ link }) => ({
      model: { ...model, inviteLink: link, inviteEmail: '', pending: false, status: 'Invitation created' },
    }),
    RemovedParent: ({ parents }) => ({ model: { ...model, parents, pending: false, status: 'Parent removed' } }),
    SavedLedger: ({ ledger, shareLink }) => ({
      model: {
        ...model, ledger, selectedId: model.form === 'addKid' ? model.writeId : model.selectedId,
        form: 'none', shareLink: shareLink ?? model.shareLink, pending: false, status: 'Saved',
      },
    }),
    Failed: ({ error }) => ({ model: { ...model, error, pending: false, status: '' } }),
  })
