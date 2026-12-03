// Post-write reconciliation of the cached summary. A decision/review stays in flight (controls disabled, also across
// page remounts) until a summary read that *started after its write settled* has been published. Waiting on
// `invalidateQueries` is not enough: React Query cancels a running refetch when another invalidation arrives, and the
// first caller's promise then settles while the replacement read is still out, so its gate opened early on the
// pre-write summary.
//
// Here every call cancels the query client's in-flight summary fetch (which may have started before the write and
// must not land later), then reads the summary itself. Only the newest-started read publishes; when it does, every
// waiter registered up to then resolves (each of their writes settled before that read started). An older read that
// finishes first publishes nothing and keeps its waiters until the newest one lands.

export interface ReconcileDeps<T> {
  /** Cancels the query client's in-flight fetch of the summary (its result must not land). */
  cancel: () => Promise<void>
  /** Reads the summary (never throws: a failed read is an ok:false source, shown as a gap). */
  load: () => Promise<T>
  /** Publishes the summary to the shared cache. */
  publish: (value: T) => void
}

export type Reconcile = () => Promise<void>

export function createReconciler<T>(deps: ReconcileDeps<T>): Reconcile {
  let started = 0
  const waiters: (() => void)[] = []
  return () => {
    const mine = ++started
    const done = new Promise<void>(resolve => waiters.push(resolve))
    void (async () => {
      let value: { v: T } | null = null
      try {
        await deps.cancel()
        value = { v: await deps.load() }
      } catch {
        value = null // never expected (loaders do not throw); release the waiters rather than hold controls forever
      }
      if (mine !== started) return // a newer read is out: it publishes and releases everyone
      if (value !== null) deps.publish(value.v)
      for (const resolve of waiters.splice(0)) resolve()
    })()
    return done
  }
}
