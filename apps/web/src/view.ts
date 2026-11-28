import lightIcon from './assets/starburst-8.svg'
import darkIcon from './assets/crescent.svg'
import { shareDurations, type LedgerEntry } from '@kid-cash/ledger/types'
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
const displayDate = (date: string) => calendar.format(new Date(`${date}T00:00:00Z`))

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

  const action = (name: Parameters<typeof Message.Submitted>[0]['action'], targetId?: string) =>
    Message.Submitted({ action: name, ...(targetId ? { targetId } : {}) })
  const linkField = (id: string, label: string, link: string) => h.div([h.Class('link-field')], [
    h.label([h.For(id)], [label]),
    h.input([h.Id(id), h.Attribute('readonly', ''), h.Value(link)]),
  ])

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
          model.invitation ? h.p([], ['Sign in with the email address that received the invitation.']) : '',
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
    case 'shared': {
      const shared = model.sharedLedger
      content = shared ? h.section([h.Class('card ledger')], [
        h.h1([], [`${shared.name}’s ledger`]),
        h.p([h.Class('balance')], [formatMoney(shared.balanceCents)]),
        shared.entries.length ? h.ul([], shared.entries.map((entry) =>
          h.li([], [
            h.div([], [
              h.strong([], [entryLabels[entry.kind]]),
              entry.description ? h.p([], [entry.description]) : '',
              h.small([], [displayDate(entry.effectiveDate)]),
            ]),
            h.span([h.Class('entry-amount')], [formatMoney(entry.amountCents)]),
          ]),
        )) : h.p([], ['No entries yet.']),
      ]) : h.section([h.Class('card narrow')], [
        h.h1([], [model.pending ? 'Loading shared ledger…' : 'Shared ledger']),
        error,
        model.pending ? '' : button('Try again', action('load'), true),
      ])
      break
    }
    case 'household':
      content = model.invitation ? h.section([h.Class('card narrow')], [
        h.h1([], ['Join a household']),
        error,
        h.div([h.Class('actions')], [
          button('Accept invitation', action('acceptInvitation')),
          button('Dismiss invitation', Message.DismissedInvitation(), true),
        ]),
      ]) : h.section([h.Class('card narrow')], [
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
      const activeKids = kids.filter(({ archived }) => !archived)
      const archivedKids = kids.filter(({ archived }) => archived)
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
      content = h.div([h.Class('dashboard')], [
        h.div([h.Class('heading household-heading')], [
          h.h1([], [model.household?.name ?? 'Household']),
          h.div([h.Class('actions')], [
            button('Refresh household', action('refresh'), true),
            button('Add a kid', Message.OpenedForm({ form: 'addKid', id: '' })),
          ]),
        ]),
        notice,
        model.invitation ? h.p([], ['You already belong to a household. Sign out to use an invitation for a different email.']) : '',
        model.form === 'none' ? error : '',
        h.section([h.Class('kids'), h.AriaLabel('Kid profiles')], activeKids.map((profile) =>
          h.article([h.Class(kid?.id === profile.id ? 'card kid selected-kid' : 'card kid')], [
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
        activeKids.length === 0 && model.form === 'none'
          ? h.p([h.Class('muted')], ['Add a kid to start tracking their balance.'])
          : '',
        archivedKids.length ? h.section([h.Class('card')], [
          h.h2([], ['Archived kids']),
          h.div([h.Class('actions')], archivedKids.map((profile) =>
            button(profile.name, Message.SelectedKid({ id: profile.id }), true),
          )),
        ]) : '',
        adjustment ? '' : form,
        kid ? h.section([h.Class('card ledger')], [
          h.div([h.Class('heading ledger-heading')], [
            h.h2([], [`${kid.name}’s ledger`]),
            kid.archived
              ? button('Restore profile', action('restore'), true)
              : h.div([h.Class('actions')], [
                adjustment ? '' : button('Adjust balance', Message.OpenedForm({ form: 'adjustment', id: kid.id }), true),
                button('Archive profile', action('archive'), true),
              ]),
          ]),
          kid.archived ? h.p([h.Class('balance')], [formatMoney(kid.balanceCents)]) : '',
          adjustment ? form : '',
          entries.length === 0 ? h.p([h.Class('muted')], ['No entries yet.']) : h.ul([], entries.map((entry) =>
            h.li([h.Id(`entry-${entry.id}`)], [
              h.div([], [
                h.strong([], [entryLabels[entry.kind]]),
                entryNote(entry) ? h.p([], [entryNote(entry)]) : '',
                h.small([], [
                  displayDate(entry.effectiveDate),
                  entry.parentId === model.parentId ? ' · Recorded by you'
                    : ` · Recorded by ${model.parents.find(({ id }) => id === entry.parentId)?.email ?? entry.parentId}`,
                ]),
                entry.kind === 'adjustment' && entry.referenceId ? h.a([h.Href(`#entry-${entry.referenceId}`)], ['View linked entry']) : '',
              ]),
              h.span([h.Class('entry-amount')], [formatMoney(entry.amountCents)]),
            ]),
          )),
        ]) : '',
        kid && !kid.archived ? h.section([h.Class('card')], [
          h.h2([], ['Share ledger']),
          kid.shareExpiresAt === null ? h.p([], ['Link active with no expiration.']) :
            kid.shareExpiresAt ? h.p([], [`Link expires ${new Date(kid.shareExpiresAt).toLocaleString()}.`]) : '',
          h.form([h.OnSubmit(action('createShare'))], [
            h.label([h.For('share-duration')], ['Link validity']),
            h.select([h.Id('share-duration'), h.Disabled(model.pending), edit('shareDuration')], [
              ...shareDurations.map(({ value, label }) =>
                h.option([h.Value(value), h.Selected(value === model.shareDuration)], [label]),
              ),
            ]),
            h.div([h.Class('actions')], [
              submit(kid.shareExpiresAt === undefined ? 'Create share link' : 'Replace share link'),
              kid.shareExpiresAt === undefined ? '' : button('Revoke share link', action('revokeShare'), true),
            ]),
          ]),
          model.shareLink ? linkField('share-link', 'Copy this share link', model.shareLink) : '',
        ]) : '',
        model.household?.owner ? h.section([h.Class('card')], [
          h.h2([], ['Household parents']),
          ...model.parents.filter(({ active, owner }) => active && !owner).map(({ id, email }) =>
            h.div([h.Class('heading')], [h.span([], [email]), button('Remove access', action('removeParent', id), true)]),
          ),
          h.form([h.OnSubmit(action('inviteParent'))], [
            h.label([h.For('invite-email')], ['Parent’s email']),
            h.input([
              h.Id('invite-email'), h.Type('email'), h.Required(true), h.Disabled(model.pending),
              h.Value(model.inviteEmail), edit('inviteEmail'),
            ]),
            submit('Create invitation'),
          ]),
          model.inviteLink ? linkField('invite-link', 'Send this seven-day invitation link to the parent', model.inviteLink) : '',
        ]) : '',
      ])
    }
  }

  return {
    title: 'Kid Cash',
    body: h.div([], [
      h.header([h.Class('masthead')], [
        h.span([h.Class('brand')], ['Kid Cash']),
        h.div([h.Class('masthead-actions')], [
          h.div([h.Class('theme-toggle'), h.Role('group'), h.AriaLabel('Color theme')], [
            h.button([
              h.Type('button'), h.AriaLabel('Light theme'), h.AriaPressed(String(model.theme === 'light')),
              h.OnClick(Message.SelectedTheme({ theme: 'light' })),
            ], [h.img([h.Src(lightIcon), h.Alt(''), h.Width('22'), h.Height('22')])]),
            h.button([
              h.Type('button'), h.AriaLabel('Dark theme'), h.AriaPressed(String(model.theme === 'dark')),
              h.OnClick(Message.SelectedTheme({ theme: 'dark' })),
            ], [h.img([h.Src(darkIcon), h.Alt(''), h.Width('22'), h.Height('22')])]),
          ]),
          model.parentId ? signOut : '',
        ]),
      ]),
      h.main([h.Class('page')], [content]),
    ]),
  }
}
