import { computed, inject, onMounted, onUnmounted, provide, reactive, ref, type InjectionKey, type Ref } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate } from 'vue-router'
import { useConfirmation, type ConfirmationOptions } from './confirmation'

const formDraftsKey: InjectionKey<Set<Readonly<Ref<boolean>>>> = Symbol('form drafts')

export function provideFormDrafts() {
  const drafts = reactive(new Set<Readonly<Ref<boolean>>>())
  provide(formDraftsKey, drafts)
  return computed(() => Array.from(drafts).some((draft) => draft.value))
}

export function trackFormDraft(dirty: Readonly<Ref<boolean>>) {
  const drafts = inject(formDraftsKey, undefined)
  if (!drafts) return
  drafts.add(dirty)
  onUnmounted(() => drafts.delete(dirty))
}

export function useFormDraft<T>(readLatest: () => T | undefined, create: () => T,
  options?: { warning: ConfirmationOptions; pending: Readonly<Ref<boolean>> }) {
  const ask = useConfirmation()
  const clone = (value: T): T => JSON.parse(JSON.stringify(value))
  const serialize = (value: T | undefined) => JSON.stringify(value)
  const original = ref(serialize(readLatest()))
  const draft = ref(clone(readLatest() ?? create()))
  const clean = ref(serialize(draft.value))
  const dirty = computed(() => serialize(draft.value) !== clean.value)
  const unsaved = computed(() => dirty.value || !!options?.pending.value)
  trackFormDraft(unsaved)
  const conflict = computed(() => original.value !== serialize(readLatest()))

  function confirmLeave(trigger?: HTMLElement) {
    return !unsaved.value || ask(options?.warning ?? {
      title: 'ทิ้งการแก้ไขหรือไม่',
      description: 'การแก้ไขที่ยังไม่ได้บันทึกในฟอร์มนี้จะหายไป',
      cancelLabel: 'แก้ไขต่อ',
      confirmLabel: 'ทิ้งการแก้ไข',
      destructive: true,
    }, trigger)
  }

  function beforeUnload(event: BeforeUnloadEvent) {
    if (!unsaved.value) return
    event.preventDefault()
    event.returnValue = ''
  }

  onBeforeRouteLeave(() => confirmLeave())
  onBeforeRouteUpdate(() => confirmLeave())
  onMounted(() => window.addEventListener('beforeunload', beforeUnload))
  onUnmounted(() => window.removeEventListener('beforeunload', beforeUnload))

  function markSaved() {
    clean.value = serialize(draft.value)
  }

  async function useLatest(event?: MouseEvent) {
    const trigger = event?.currentTarget
    if (dirty.value && !await confirmLeave(trigger instanceof HTMLElement ? trigger : undefined)) return
    const latest = readLatest()
    if (!latest) return
    original.value = serialize(latest)
    draft.value = clone(latest) as typeof draft.value
    markSaved()
  }

  return { draft, dirty, conflict, useLatest, markSaved, payload: () => clone(draft.value) }
}

export function revealInvalidField(event: Event) {
  if (!(event.target instanceof HTMLElement)) return
  for (let section = event.target.closest('details'); section; section = section.parentElement?.closest('details') ?? null) {
    section.open = true
  }
}
