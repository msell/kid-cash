import type { LedgerEntry } from '@kid-cash/ledger/types'
import type { Document, HtmlBuilder } from 'foldkit/html'
import { localDate, Message, type Model } from './model'

const dollars = new Intl.NumberFormat('en-US')
function formatMoney(cents: number) {
  const amount = BigInt(Math.abs(cents))
  const remainder = String(amount % 100n).padStart(2, '0')
  return `${cents < 0 ? '-' : ''}$${dollars.format(amount / 100n)}.${remainder}`
}
const entryLabels = { opening: 'Opening balance', award: 'Award', spend: 'Spend', adjustment: 'Adjustment' }
const entryNote = (entry: LedgerEntry) => entry.kind === 'adjustment' ? entry.reason : entry.description
const calendar = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' })

export function view(model: Model, h: HtmlBuilder<Message>): Document {
  const edit = (field: Parameters<typeof Message.Edited>[0]['field']) =>
    h.OnInput((value) => Message.Edited({ field, value }))
  const button = (label: string, message: Message, secondary = false) => h.button([
    h.Type('button'), h.Class(secondary ? 'secondary' : 'primary'), h.Disabled(model.pending), h.OnClick(message),
  ], [label])
  const submit = (label: string) => h.button([
    h.Type('submit'), h.Class('primary'), h.Disabled(model.pending),
  ], [model.pending ? 'Working…' : label])
  const error = model.error ? h.p([h.Class('error'), h.Role('alert')], [model.error]) : ''
  const notice = h.p([h.Class('notice'), h.Role('status')], [model.status])
  const signOut = button('Sign out', Message.Submitted({ action: 'signOut' }), true)

  let content
  switch (model.stage) {
    case 'loading':
      content = h.section([h.Class('card narrow')], [
        h.h1([], [model.pending ? 'Loading Kid Cash…' : 'Could not load Kid Cash']),
        error,
        !model.pending ? button('Try again', Message.Submitted({ action: 'load' })) : '',
        !model.pending ? signOut : '',
      ])
      break
    case 'email':
      content = h.section([h.Class('card narrow')], [
        h.h1([], ['Parent sign-in']),
        h.p([h.Class('muted')], ['Enter your email to receive a six-digit sign-in code.']),
        h.form([h.OnSubmit(Message.Submitted({ action: 'sendCode' }))], [
          h.label([h.For('email')], ['Email address']),
          h.input([
            h.Id('email'), h.Type('email'), h.Attribute('autocomplete', 'email'),
            h.Required(true), h.Disabled(model.pending), h.Value(model.email), edit('email'),
          ]),
          error,
          submit('Send sign-in code'),
        ]),
      ])
      break
    case 'code':
      content = h.section([h.Class('card narrow')], [
        h.h1([], ['Check your email']),
        h.p([h.Class('muted')], [`Enter the six-digit code sent to ${model.email.trim()}.`]),
        h.form([h.OnSubmit(Message.Submitted({ action: 'verifyCode' }))], [
          h.label([h.For('code')], ['Sign-in code']),
          h.input([
            h.Id('code'), h.Type('text'), h.InputMode('numeric'), h.Attribute('autocomplete', 'one-time-code'),
            h.Attribute('pattern', '[0-9]{6}'), h.Attribute('maxlength', '6'),
            h.Required(true), h.Disabled(model.pending), h.Value(model.code), edit('code'),
          ]),
          error,
          h.div([h.Class('actions')], [submit('Verify code'), button('Use another email', Message.ChangedEmail(), true)]),
        ]),
      ])
      break
    case 'household':
      content = h.section([h.Class('card narrow')], [
        h.h1([], ['Create your household']),
        h.form([h.OnSubmit(Message.Submitted({ action: 'createHousehold' }))], [
          h.label([h.For('household-name')], ['Household name']),
          h.input([
            h.Id('household-name'), h.Required(true), h.Disabled(model.pending),
            h.Attribute('maxlength', '80'), h.Value(model.householdName), edit('householdName'),
          ]),
          error,
          submit('Create household'),
        ]),
      ])
      break
    case 'dashboard': {
      const kids = model.ledger?.kids ?? []
      const kid = kids.find(({ id }) => id === model.selectedId)
      const entries = model.ledger?.entries.filter(({ kidId }) => kidId === kid?.id) ?? []
      const moneyInput = h.input([
        h.Id('amount'), h.InputMode('decimal'), h.Disabled(model.pending), h.Value(model.amount),
        h.Placeholder('0.00'), h.Required(model.form !== 'addKid'), edit('amount'),
      ])
      const entryForms = {
        award: { heading: `Award ${kid?.name ?? ''}`, amount: 'Award amount in USD', save: 'Save award' },
        spend: { heading: `Record spending for ${kid?.name ?? ''}`, amount: 'Spend amount in USD', save: 'Save spend' },
        adjustment: { heading: 'Adjust balance', amount: 'Adjustment amount in USD', save: 'Save adjustment' },
      }
      const adjustment = model.form === 'adjustment'
      const entryForm = model.form === 'none' || model.form === 'addKid' ? entryForms.award : entryForms[model.form]
      const displayDate = (date: string) => calendar.format(new Date(`${date}T00:00:00Z`))
      const form = model.form === 'none' ? '' : h.section([h.Class('card')], [
        h.h2([], [model.form === 'addKid' ? 'Add a kid' : entryForm.heading]),
        h.form([h.OnSubmit(Message.Submitted({ action: model.form }))], model.form === 'addKid' ? [
          h.label([h.For('kid-name')], ['Kid’s name']),
          h.input([
            h.Id('kid-name'), h.Required(true), h.Disabled(model.pending), h.Value(model.kidName),
            h.Attribute('maxlength', '80'), edit('kidName'),
          ]),
          h.label([h.For('amount')], ['Initial balance in USD (optional)']),
          moneyInput,
          error,
          h.div([h.Class('actions')], [submit('Add kid'), button('Cancel', Message.ClosedForm(), true)]),
        ] : [
          h.label([h.For('amount')], [entryForm.amount]),
          moneyInput,
          adjustment ? h.small([], ['Use a positive amount to add money or a negative amount to subtract it.']) : '',
          h.label([h.For('description')], [adjustment ? 'Reason' : 'Description (optional)']),
          h.input([
            h.Id('description'), h.Required(adjustment), h.Disabled(model.pending), h.Value(model.description),
            h.Attribute('maxlength', '200'), edit('description'),
          ]),
          adjustment ? h.label([h.For('reference')], ['Earlier entry (optional)']) : '',
          adjustment ? h.select([h.Id('reference'), h.Disabled(model.pending), edit('referenceId')], [
            h.option([h.Value(''), h.Selected(model.referenceId === '')], ['No linked entry']),
            ...entries.map((entry) => h.option([h.Value(entry.id), h.Selected(model.referenceId === entry.id)], [
              `${displayDate(entry.effectiveDate)} · ${entryLabels[entry.kind]} · ${formatMoney(entry.amountCents)}`,
              entryNote(entry) ? ` · ${entryNote(entry)}` : '',
            ])),
          ]) : '',
          h.label([h.For('effective-date')], ['Effective date']),
          h.input([
            h.Id('effective-date'), h.Type('date'), h.Required(true), h.Disabled(model.pending),
            h.Value(model.effectiveDate), h.Attribute('max', localDate()), edit('effectiveDate'),
          ]),
          error,
          h.div([h.Class('actions')], [submit(entryForm.save), button('Cancel', Message.ClosedForm(), true)]),
        ]),
      ])
      content = h.div([], [
        h.div([h.Class('heading')], [
          h.h1([], [model.household?.name ?? 'Household']),
          button('Add a kid', Message.OpenedForm({ form: 'addKid', id: '' })),
        ]),
        notice,
        model.form === 'none' ? error : '',
        h.section([h.Class('kids'), h.AriaLabel('Kid profiles')], kids.map((profile) =>
          h.article([h.Class('card kid')], [
            h.button([
              h.Type('button'), h.Class('kid-name'), h.Disabled(model.pending),
              h.OnClick(Message.SelectedKid({ id: profile.id })),
              h.AriaExpanded(kid?.id === profile.id),
            ], [profile.name]),
            h.p([h.Class('balance')], [formatMoney(profile.balanceCents)]),
            h.div([h.Class('actions')], [
              button('Award', Message.OpenedForm({ form: 'award', id: profile.id }), true),
              button('Spend', Message.OpenedForm({ form: 'spend', id: profile.id }), true),
            ]),
          ]),
        )),
        kids.length === 0 && model.form === 'none'
          ? h.p([h.Class('muted')], ['Add a kid to start tracking their balance.'])
          : '',
        adjustment ? '' : form,
        kid ? h.section([h.Class('card ledger')], [
          h.div([h.Class('heading')], [
            h.h2([], [`${kid.name}’s ledger`]),
            adjustment ? '' : button('Adjust balance', Message.OpenedForm({ form: 'adjustment', id: kid.id }), true),
          ]),
          adjustment ? form : '',
          entries.length === 0 ? h.p([h.Class('muted')], ['No entries yet.']) : h.ul([], entries.map((entry) =>
            h.li([h.Id(`entry-${entry.id}`)], [
              h.div([], [
                h.strong([], [entryLabels[entry.kind]]),
                entryNote(entry) ? h.p([], [entryNote(entry)]) : '',
                h.small([], [
                  displayDate(entry.effectiveDate),
                  entry.parentId === model.parentId ? ' · Recorded by you' : ` · Parent ${entry.parentId}`,
                ]),
                entry.kind === 'adjustment' && entry.referenceId ? h.a([h.Href(`#entry-${entry.referenceId}`)], ['View linked entry']) : '',
              ]),
              h.span([h.Class('entry-amount')], [formatMoney(entry.amountCents)]),
            ]),
          )),
        ]) : '',
      ])
    }
  }

  return {
    title: 'Kid Cash',
    body: h.div([], [
      h.header([h.Class('masthead')], [
        h.span([h.Class('brand')], ['Kid Cash']),
        model.parentId ? signOut : '',
      ]),
      h.main([h.Class('page')], [content]),
    ]),
  }
}
