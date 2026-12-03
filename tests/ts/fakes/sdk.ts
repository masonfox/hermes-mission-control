// The fake `@hermes/plugin-sdk` for node tests, bundled into the plugin by tests/ts/plugin-run.ts. Everything
// stateful lives on `globalThis.__mcFake` (set by the test before it registers the plugin), so the bundled copy and
// the test share one fake host and one query client. UI kit components are host elements named after the component.
import { enT } from '../../../src/core/translate.ts'
import { useEffect, useState } from './react.ts'

export interface FakeQueryClient {
  invalidateQueries: (filter?: { queryKey: readonly unknown[]; refetchType?: 'active' | 'all' }) => Promise<void>
  cancelQueries: (filter?: { queryKey: readonly unknown[] }, options?: { revert?: boolean }) => Promise<void>
  getQueryData: <T>(key: readonly unknown[]) => T | undefined
  setQueryData: <T>(key: readonly unknown[], updater: T | ((old: T | undefined) => T)) => T | undefined
  /** Registers a mounted useQuery; returns the unsubscribe. */
  observe: (key: readonly unknown[], fn: () => Promise<unknown>, notify: () => void) => () => void
}

export interface FakeGlobal {
  host: Record<string, unknown>
  queryClient: FakeQueryClient
}

const g = (): FakeGlobal => (globalThis as unknown as { __mcFake: FakeGlobal }).__mcFake

export const ROUTES_AREA = 'routes'
export const SIDEBAR_NAV_AREA = 'sidebar.nav'

export const host = new Proxy({} as Record<string, unknown>, {
  get: (_t, k) => g().host[k as string],
  has: (_t, k) => k in g().host
})

export const queryClient = new Proxy({} as FakeQueryClient, {
  get: (_t, k) => g().queryClient[k as keyof FakeQueryClient]
})

export function useQuery<T>(o: { queryKey: readonly unknown[]; queryFn: () => Promise<T> }) {
  const [, force] = useState(0)
  const id = JSON.stringify(o.queryKey)
  useEffect(() => g().queryClient.observe(o.queryKey, o.queryFn, () => force(n => n + 1)), [id])
  const data = g().queryClient.getQueryData<T>(o.queryKey)
  return {
    data,
    error: null,
    isLoading: data === undefined,
    isFetching: false,
    isError: false,
    dataUpdatedAt: 0,
    refetch: async () => undefined
  }
}

export function useValue<T>(atom: { get: () => T }): T {
  return atom.get()
}

export function usePluginI18n(_id: string) {
  return enT
}

export const Button = 'Button'
export const Codicon = 'Codicon'
export const DropdownMenu = 'DropdownMenu'
export const DropdownMenuContent = 'DropdownMenuContent'
export const DropdownMenuItem = 'DropdownMenuItem'
export const DropdownMenuSeparator = 'DropdownMenuSeparator'
export const DropdownMenuTrigger = 'DropdownMenuTrigger'
export const Kbd = 'Kbd'
export const SearchField = 'SearchField'
export const StatusDot = 'StatusDot'
export const Textarea = 'Textarea'
