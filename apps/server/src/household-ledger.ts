/// <reference types="@cloudflare/workers-types" />
import { DurableObject } from 'cloudflare:workers'
import { type ClientDoWithRpcCallback, createStoreDoPromise } from '@livestore/adapter-cloudflare'
import { EventSequenceNumber, type Store } from '@livestore/livestore'
import { makeDurableObject } from '@livestore/sync-cf/cf-worker'
import { handleSyncUpdateRpc } from '@livestore/sync-cf/client'
import { Effect, Option, Stream } from 'effect'
import { events, schema, tables } from '@kid-cash/ledger/schema'
import type { HouseholdLedger } from '@kid-cash/ledger/types'
import { errorResponse, type Env, type LedgerRequest } from './contracts'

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

  run(householdId: string, operation: LedgerRequest): Promise<Response> {
    // Serialize admission and snapshots. Sync callbacks run independently so the
    // sync backend can acknowledge the write while its request is waiting.
    const response = this.work.then(() => this.execute(householdId, operation))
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

  private async execute(householdId: string, operation: LedgerRequest): Promise<Response> {
    const store = await this.getStore(householdId)
    await this.confirm(store)

    if (operation.type !== 'read') {
      const { actor } = operation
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
    const kids = store.query(tables.kids.orderBy('name', 'asc').orderBy('id', 'asc')).map(({ id, name }) => ({
      id, name, balanceCents: Number(balances.get(id) ?? 0n),
    }))
    return Response.json({ kids, entries } satisfies HouseholdLedger)
  }
}
