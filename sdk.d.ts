// Minimal ambient types for the parts of `@hermes/plugin-sdk` Mission Control uses (typecheck only; the host
// supplies the real module at runtime). Shapes mirror apps/desktop/src/sdk/index.ts, contrib/plugin.ts,
// app/routes.ts, i18n/plugin-i18n.ts and components/ui/* in hermes-agent v0.23.6. Members newer than the
// oldest supported Desktop are optional and feature-detected at the call site.
import type { ComponentProps, CSSProperties, ReactNode } from 'react'

export interface ReadableAtom<T> {
  get: () => T
  subscribe: (fn: (value: T) => void) => () => void
}

export interface GatewayEvent {
  type: string
  payload?: unknown
  session_id?: string
  profile?: string
  connectionId?: string
  replayed?: boolean
}

export interface PluginRestOptions {
  method?: string
  body?: unknown
  timeoutMs?: number
}

export interface PluginStorage {
  get: <T>(key: string, fallback: T) => T
  set: (key: string, value: unknown) => void
  remove: (key: string) => void
}

export type PluginMessageValue = string | ((...args: never[]) => string)
export interface PluginMessages {
  [key: string]: PluginMessages | PluginMessageValue
}
export type PluginLocaleBundles = { [locale: string]: PluginMessages | undefined }
export type PluginTranslate = (key: string, ...args: unknown[]) => string
export interface PluginI18n {
  register: (bundles: PluginLocaleBundles) => () => void
  t: PluginTranslate
  onLocaleChange: (listener: () => void) => () => void
}

export interface PluginContribution {
  id: string
  area: string
  title?: string
  order?: number
  when?: () => boolean
  data?: unknown
  render?: () => ReactNode
}

export interface PluginContext {
  readonly source: string
  register: (c: PluginContribution) => () => void
  registerMany: (cs: PluginContribution[]) => () => void
  rest: <T>(path: string, opts?: PluginRestOptions) => Promise<T>
  onEvent: (type: string, listener: (event: GatewayEvent) => void) => () => void
  onDispose: (fn: () => void) => void
  setTimeout: (fn: () => void, ms: number) => () => void
  setInterval: (fn: () => void, ms: number) => () => void
  addEventListener: (
    target: EventTarget,
    type: string,
    listener: EventListener,
    options?: AddEventListenerOptions | boolean
  ) => () => void
  storage: PluginStorage
  i18n: PluginI18n
}

export interface HermesPlugin {
  id: string
  name?: string
  description?: string
  defaultEnabled?: boolean
  register: (ctx: PluginContext) => void
}

/** A registered gateway route (`host.profileRoutes()`); raw connection fields never cross the boundary. */
export interface ProfileRoute {
  profile: string
  targetProfile?: string
  connectionId?: null | string
  mode?: string
}

export interface Viewport {
  width: number
  height: number
  narrow: boolean
}

export const ROUTES_AREA: string
export const SIDEBAR_NAV_AREA: string

export const host: {
  state: {
    gateway: ReadableAtom<string>
    profile: ReadableAtom<string>
    viewport: ReadableAtom<Viewport>
  }
  navigate: (path: string) => void
  notify: (input: { kind: 'error' | 'info' | 'success' | 'warning'; message: string; title?: string }) => string
  openSession?: (
    storedSessionId: string,
    options?: { profile?: string; intent?: 'in-place' | 'stack' | 'tab' | 'window' }
  ) => Promise<void>
  request: <T>(method: string, params?: unknown) => Promise<T>
  profileRoutes?: () => ProfileRoute[] | Promise<ProfileRoute[]>
  requestProfile: <T>(
    route: ProfileRoute | string,
    method: string,
    params?: unknown,
    timeoutMs?: number,
    options?: { spawnPriority?: 'background' | 'foreground' }
  ) => Promise<T>
}

// ── Data layer (the app's shared React Query client + nanostores) ──
export interface QueryKeyFilter {
  queryKey: readonly unknown[]
}
/** TanStack Query v5 `InvalidateQueryFilters` (the SDK exports the app's `@tanstack/react-query` QueryClient):
 * `refetchType: 'all'` also re-reads matching queries with no mounted observer. */
export interface InvalidateQueryFilter extends QueryKeyFilter {
  refetchType?: 'active' | 'inactive' | 'all' | 'none'
}
/** TanStack Query v5 `CancelOptions`: `revert` (default true) restores the query to its state from when the cancelled
 * fetch started, which can be older than data set since. */
export interface CancelOptions {
  revert?: boolean
  silent?: boolean
}
export interface QueryClient {
  invalidateQueries: (filter?: InvalidateQueryFilter) => Promise<void>
  /** TanStack Query v5 `cancelQueries`: an in-flight fetch of the matching queries is cancelled (its result never
   * lands; the query keeps its previous data). */
  cancelQueries: (filter?: QueryKeyFilter, options?: CancelOptions) => Promise<void>
  getQueryData: <T>(key: readonly unknown[]) => T | undefined
  setQueryData: <T>(key: readonly unknown[], updater: T | ((old: T | undefined) => T)) => T | undefined
}
export interface UseQueryOptions<T> {
  queryKey: readonly unknown[]
  queryFn: () => Promise<T>
  refetchInterval?: number | false
  refetchOnWindowFocus?: boolean
  staleTime?: number
  retry?: boolean | number
  enabled?: boolean
}
export interface UseQueryResult<T> {
  data: T | undefined
  error: unknown
  isLoading: boolean
  isFetching: boolean
  isError: boolean
  dataUpdatedAt: number
  refetch: () => Promise<unknown>
}
export function useQuery<T>(options: UseQueryOptions<T>): UseQueryResult<T>
export function useQueryClient(): QueryClient
export const queryClient: QueryClient
export function useValue<T>(atom: ReadableAtom<T>): T

// ── i18n ──
export function usePluginI18n(pluginId: string): PluginTranslate

// ── UI kit ──
export type ButtonVariant =
  | 'default'
  | 'destructive'
  | 'outline'
  | 'secondary'
  | 'chip'
  | 'ghost'
  | 'link'
  | 'text'
  | 'textStrong'
export type ButtonSize =
  | 'default'
  | 'xs'
  | 'sm'
  | 'lg'
  | 'touch'
  | 'inline'
  | 'micro'
  | 'icon'
  | 'icon-xs'
  | 'icon-sm'
  | 'icon-lg'
export function Button(
  props: ComponentProps<'button'> & { variant?: ButtonVariant; size?: ButtonSize; loading?: boolean }
): ReactNode
export function Badge(props: ComponentProps<'span'> & { variant?: string; size?: string }): ReactNode
export type StatusTone = 'good' | 'muted' | 'warn' | 'bad'
export function StatusDot(props: ComponentProps<'span'> & { tone: StatusTone }): ReactNode
export function Kbd(props: ComponentProps<'kbd'> & { size?: string; variant?: string }): ReactNode
export function SearchField(props: {
  placeholder: string
  value: string
  onChange: (value: string) => void
  onClear?: () => void
  containerClassName?: string
  inputClassName?: string
}): ReactNode
export function Textarea(props: ComponentProps<'textarea'> & { size?: string }): ReactNode
export function EmptyState(props: { title: string; description?: string; className?: string }): ReactNode
export function Codicon(props: { name: string; size?: number; spinning?: boolean; style?: CSSProperties }): ReactNode
export function DropdownMenu(props: {
  children?: ReactNode
  open?: boolean
  onOpenChange?: (open: boolean) => void
}): ReactNode
export function DropdownMenuTrigger(props: { asChild?: boolean; children?: ReactNode }): ReactNode
export function DropdownMenuContent(props: {
  align?: 'center' | 'end' | 'start'
  children?: ReactNode
  style?: CSSProperties
}): ReactNode
export function DropdownMenuItem(props: {
  children?: ReactNode
  disabled?: boolean
  onSelect?: (event: Event) => void
  title?: string
}): ReactNode
export function DropdownMenuSeparator(): ReactNode
