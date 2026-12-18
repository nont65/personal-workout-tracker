import { inject, provide, type InjectionKey } from 'vue'
import type ConfirmDialog from '../components/ConfirmDialog.vue'

type Ask = InstanceType<typeof ConfirmDialog>['ask']
export type ConfirmationOptions = Parameters<Ask>[0]
const confirmationKey: InjectionKey<Ask> = Symbol('confirmation')

function pageHeading() {
  const heading = document.querySelector<HTMLElement>('main h1')
  if (heading) heading.tabIndex = -1
  return heading ?? undefined
}

export function provideConfirmation(ask: Ask) {
  provide(confirmationKey, (options, trigger) => {
    const focused = document.activeElement
    return ask(options, trigger ?? (focused instanceof HTMLElement && focused !== document.body ? focused : pageHeading()))
  })
}

export function useConfirmation() {
  const ask = inject(confirmationKey)
  if (!ask) throw new Error('Missing confirmation dialog')
  return ask
}

export function restorePageFocus(trigger?: HTMLElement) {
  const target = trigger?.isConnected ? trigger : pageHeading()
  target?.focus({ preventScroll: true })
}
