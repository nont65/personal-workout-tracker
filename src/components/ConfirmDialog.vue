<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue'
import UModal, { type ModalProps } from '@nuxt/ui/components/Modal.vue'
import { onBeforeUnmount, ref, shallowRef } from 'vue'

interface Confirmation {
  title: string
  description: string
  confirmLabel: string
  cancelLabel?: string
  destructive?: boolean
}

const open = ref(false)
const cancelButton = ref<{ $el: HTMLElement }>()
const pending = shallowRef<{
  confirmation: Confirmation
  trigger?: HTMLElement
  resolve: (accepted: boolean) => void
  accepted: boolean
}>()

function ask(confirmation: Confirmation, trigger?: HTMLElement) {
  if (pending.value) return Promise.resolve(false)
  return new Promise<boolean>((resolve) => {
    pending.value = { confirmation, trigger, resolve, accepted: false }
    open.value = true
  })
}

function close(accepted: boolean) {
  if (!pending.value || !open.value) return
  pending.value.accepted = accepted
  open.value = false
}

const content: ModalProps['content'] = {
  onInteractOutside: event => event.preventDefault(),
  onOpenAutoFocus: (event) => {
    if (!cancelButton.value) return
    event.preventDefault()
    cancelButton.value.$el.focus()
  },
  onCloseAutoFocus: (event) => {
    event.preventDefault()
    const request = pending.value
    pending.value = undefined
    if (request?.trigger?.isConnected) request.trigger.focus({ preventScroll: true })
    request?.resolve(request.accepted)
  },
}

onBeforeUnmount(() => {
  pending.value?.resolve(false)
  pending.value = undefined
})

defineExpose({ ask })
</script>

<template>
  <UModal :open="open" :title="pending?.confirmation.title" :description="pending?.confirmation.description"
    :content="content" :close="false" :transition="false" scrollable
    :ui="{ overlay: 'confirm-overlay', content: 'confirm-content', footer: 'flex-wrap justify-end' }"
    @update:open="!$event && close(false)">
    <template #footer>
      <UButton ref="cancelButton" type="button" color="neutral" variant="outline" @click="close(false)">
        {{ pending?.confirmation.cancelLabel ?? 'กลับ' }}
      </UButton>
      <UButton type="button" :color="pending?.confirmation.destructive ? 'error' : 'primary'" @click="close(true)">
        {{ pending?.confirmation.confirmLabel }}
      </UButton>
    </template>
  </UModal>
</template>
