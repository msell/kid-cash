/// <reference types="@cloudflare/workers-types" />
import { DurableObject } from 'cloudflare:workers'
import { type ClientDoWithRpcCallback, createStoreDoPromise } from '@livestore/adapter-cloudflare'
import { EventSequenceNumber, type Store } from '@livestore/livestore'
import { makeDurableObject } from '@livestore/sync-cf/cf-worker'
import { handleSyncUpdateRpc } from '@livestore/sync-cf/client'
import { Effect, Option, Stream } from 'effect'
import { events, schema, tables } from '@kid-cash/ledger/schema'
import type { HouseholdLedger, SharedLedger } from '@kid-cash/ledger/types'
import { errorResponse, parentClient, type Env, type LedgerRequest, type ParentSession } from './contracts'

const shareIsActive = ({ expiresAt }: { expiresAt: string | null }) =>
  expiresAt === null || Date.parse(expiresAt) > Date.now()

export class SyncBackendDO extends makeDurableObject({ enabledTransports: new Set(['do-rpc']) }) {}

export class HouseholdLedgerDO extends DurableObject<Env> implements ClientDoWithRpcCallback {
  private store?: Promise<Store<typeof schema>>
  private work: Promise<unknown> = Promise.resolve()
  private confirmedHead = 0

  private getStore(householdId: string) {
    return this.store ??= createStoreDoPromise({
      schema,
      storeId: householdId,
      clientId: this.ctx.id.toString(),
      sessionId: crypto.randomUUID(),
      durableObject: { ctx: this.ctx, env: this.env, bindingName: 'HOUSEHOLD_LEDGER' },
      getSyncBackendStub: () => this.env.SYNC_BACKEND_DO.get(this.env.SYNC_BACKEND_DO.idFromName(householdId)),
      livePull: true,
      initialSyncOptions: { _tag: 'Blocking', timeout: 5000 },
    }).catch((error: unknown) => {
      this.store = undefined
      throw error
    })
  }

  async syncUpdateRpc(payload: Uint8Array<ArrayBuffer>, householdId: string) {
    await this.getStore(householdId)
    await handleSyncUpdateRpc(this.ctx, payload)
  }

  run(householdId: string, operation: LedgerRequest, session?: ParentSession): Promise<Response> {
    // Serialize admission and snapshots. Sync callbacks run independently so the
    // sync backend can acknowledge the write while its request is waiting.
    const response = this.work.then(() => this.execute(householdId, operation, session))
    this.work = response.catch(() => undefined)
    return response
  }

  private async confirm(store: Store<typeof schema>) {
    const head = EventSequenceNumber.Client.fromString(store.syncStatus().localHead)
    if (head.global === this.confirmedHead) return

    // The event stream only emits events confirmed by the sync backend. Wait
    // for the current head so snapshots after a cold start are checked too.
    const since = EventSequenceNumber.Client.Composite.make({ global: head.global - 1, client: 0 })
    const event = await store.eventsStream({ since, until: head }).pipe(
      Stream.runHead,
      Effect.timeout('8 seconds'),
      Effect.runPromise,
    )
    if (Option.isNone(event)) throw new Error('LiveStore did not confirm the ledger head')
    await this.ctx.storage.sync()
    this.confirmedHead = head.global
  }

  private async execute(householdId: string, operation: LedgerRequest, session?: ParentSession): Promise<Response> {
    if (operation.type === 'removeParent') {
      if (!session) return errorResponse('Sign in to continue.', 401)
      const { error } = await parentClient(this.env, session.token)
        .rpc('remove_parent', { household: householdId, member: operation.parentId })
      if (error?.code === '42501') return errorResponse('Only the household owner can manage parents.', 403)
      return error ? errorResponse('Could not remove the parent. Try again.', 503) : Response.json(null)
    }

    const store = await this.getStore(householdId)
    await this.confirm(store)

    if (operation.type === 'readShare') {
      const share = store.query(tables.kidShares.where({ tokenHash: operation.tokenHash }).first())
      if (!share || !shareIsActive(share)) {
        return errorResponse('This share link is unavailable.', 404)
      }
      const kid = store.query(tables.kids.where({ id: share.kidId }).first())
      if (!kid || store.query(tables.archivedKids.where({ kidId: kid.id }).first())) {
        return errorResponse('This share link is unavailable.', 404)
      }
      const entries = store.query(tables.entries.where({ kidId: kid.id })
        .orderBy('effectiveDate', 'desc').orderBy('recordedAt', 'desc').orderBy('id', 'desc'))
      return Response.json({
        name: kid.name,
        balanceCents: Number(entries.reduce((sum, entry) => sum + BigInt(entry.amountCents), 0n)),
        entries: entries.map(({ kind, amountCents, effectiveDate, description }) => ({
          kind, amountCents, effectiveDate,
          ...((kind === 'award' || kind === 'spend') && description ? { description } : {}),
        })),
      } satisfies SharedLedger)
    }

    if (!session) return errorResponse('Sign in to continue.', 401)
    // The Worker checks access before routing. Recheck after waiting for
    // earlier ledger operations, including any queued membership removal.
    const { data, error } = await parentClient(this.env, session.token)
      .from('household_members').select('parent_id')
      .eq('parent_id', session.parentId).eq('household_id', householdId).maybeSingle()
    if (error) return errorResponse('Could not check household access. Try again.', 503)
    if (!data) return errorResponse('You do not have access to this household.', 403)

    if ('kidId' in operation) {
      const { kidId } = operation
      if (!store.query(tables.kids.where({ id: kidId }).first())) {
        return errorResponse('Kid profile not found.', 404)
      }
      const archived = store.query(tables.archivedKids.where({ kidId }).first())
      switch (operation.type) {
        case 'archive':
          if (!archived) store.commit(events.kidArchived({ kidId }))
          break
        case 'restore':
          if (archived) store.commit(events.kidRestored({ kidId }))
          break
        case 'revokeShare':
          if (store.query(tables.kidShares.where({ kidId }).first())) {
            store.commit(events.kidShareRevoked({ kidId }))
          }
          break
        case 'createShare':
          if (archived) return errorResponse('Restore this kid profile before sharing it.', 409)
          store.commit(events.kidShareCreated({ kidId, tokenHash: operation.tokenHash, expiresAt: operation.expiresAt }))
          break
      }
      await this.confirm(store)
    } else if (operation.type !== 'read') {
      const actor = session.parentId
      const attribution = { parentId: actor, recordedAt: new Date().toISOString() }

      if (operation.type === 'addKid') {
        const kid = operation.data
        const existing = store.query(tables.kids.where({ id: kid.id }).first())
        if (existing && (
          existing.parentId !== actor || existing.name !== kid.name ||
          existing.initialCents !== kid.initialCents || existing.effectiveDate !== kid.effectiveDate
        )) return errorResponse('This request ID was already used.', 409)

        if (!existing) store.commit(events.kidAdded({ ...kid, ...attribution }))
      } else {
        const entry = operation.data
        const kind = operation.type
        const description = operation.type === 'adjustment' ? operation.data.reason : operation.data.description
        const referenceId = operation.type === 'adjustment' ? operation.data.referenceId ?? null : null
        const amountCents = kind === 'spend' ? -entry.amountCents : entry.amountCents
        if (!store.query(tables.kids.where({ id: entry.kidId }).first())) {
          return errorResponse('Kid profile not found.', 404)
        }
        const existing = store.query(tables.entries.where({ id: entry.id }).first())
        if (existing && (
          existing.parentId !== actor || existing.kind !== kind || existing.kidId !== entry.kidId ||
          existing.amountCents !== amountCents ||
          existing.description !== description || existing.effectiveDate !== entry.effectiveDate ||
          existing.referenceId !== referenceId
        )) return errorResponse('This request ID was already used.', 409)

        if (!existing) {
          if (store.query(tables.archivedKids.where({ kidId: entry.kidId }).first())) {
            return errorResponse('Restore this kid profile before recording an entry.', 409)
          }
          if (referenceId && !store.query(tables.entries.where({ id: referenceId, kidId: entry.kidId }).first())) {
            return errorResponse('Choose an earlier entry from this kid’s ledger.', 400)
          }
          const balance = store.query(tables.entries.where({ kidId: entry.kidId }))
            .reduce((sum, entry) => sum + BigInt(entry.amountCents), 0n)
          const nextBalance = balance + BigInt(amountCents)
          const limit = BigInt(Number.MAX_SAFE_INTEGER)
          if (nextBalance < -limit || nextBalance > limit) {
            return errorResponse(`This ${kind} would take the balance outside the supported range.`, 400)
          }
          const data = {
            id: entry.id, kidId: entry.kidId, effectiveDate: entry.effectiveDate,
            ...attribution, amountCents, description,
          }
          if (kind === 'adjustment') {
            store.commit(events.adjustmentRecorded({ ...data, referenceId }))
          } else {
            const record = kind === 'award' ? events.awardRecorded : events.spendRecorded
            store.commit(record(data))
          }
        }
      }

      await this.confirm(store)
    }

    const entries = store.query(tables.entries.orderBy('effectiveDate', 'desc').orderBy('recordedAt', 'desc').orderBy('id', 'desc'))
      .map(({ kind, description, referenceId, ...entry }) => kind === 'adjustment'
        ? { ...entry, kind, reason: description, ...(referenceId ? { referenceId } : {}) }
        : { ...entry, kind, description })
    const balances = new Map<string, bigint>()
    for (const entry of entries) {
      balances.set(entry.kidId, (balances.get(entry.kidId) ?? 0n) + BigInt(entry.amountCents))
    }
    const archivedKids = new Set(store.query(tables.archivedKids).map(({ kidId }) => kidId))
    const shares = new Map(store.query(tables.kidShares)
      .filter(shareIsActive)
      .map(({ kidId, expiresAt }) => [kidId, expiresAt]))
    const kids = store.query(tables.kids.orderBy('name', 'asc').orderBy('id', 'asc')).map(({ id, name }) => ({
      id, name, balanceCents: Number(balances.get(id) ?? 0n),
      archived: archivedKids.has(id), shareExpiresAt: shares.get(id),
    }))
    return Response.json({ kids, entries } satisfies HouseholdLedger)
  }
}
