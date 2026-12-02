import { onMounted, onUnmounted, ref } from 'vue'

export function usePwa(checkUpdateBlock: () => Promise<string>) {
  const enabled = import.meta.env.PROD
  const offline = ref<'preparing' | 'ready' | 'unavailable'>('preparing')
  const update = ref<'waiting' | 'reload'>()
  const postponed = ref(false)
  const applying = ref(false)
  const updateError = ref('')
  const installHelp = ref('')

  let registration: ServiceWorkerRegistration | undefined
  let container: ServiceWorkerContainer | undefined
  let controller: ServiceWorker | null = null
  let observedWorker: ServiceWorker | null = null
  let scriptUrl = ''
  let requestedUpdate = false
  let updateTimeout: number | undefined
  let disposed = false
  let registering = false

  function markInstalled() {
    installHelp.value = 'ติดตั้งแอปแล้ว'
  }

  function showInstallHelp() {
    if (window.matchMedia('(display-mode: standalone)').matches ||
        (navigator as Navigator & { standalone?: boolean }).standalone) {
      markInstalled()
      return
    }
    const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
    installHelp.value = ios
      ? 'ใน Safari แตะ แชร์ → เพิ่มไปยังหน้าจอโฮม'
      : 'เปิดเมนูเบราว์เซอร์แล้วเลือก ติดตั้งแอป หรือ เพิ่มไปยังหน้าจอหลัก'
  }

  function syncStatus() {
    if (container?.controller?.scriptURL === scriptUrl) offline.value = 'ready'
    if (registration?.waiting && registration.active && update.value === undefined) {
      update.value = 'waiting'
      postponed.value = false
      updateError.value = ''
    }
  }

  function observeInstall() {
    observedWorker?.removeEventListener('statechange', syncStatus)
    observedWorker = registration?.installing ?? null
    observedWorker?.addEventListener('statechange', syncStatus)
    syncStatus()
  }

  function checkForUpdate() {
    if (!registration) void registerWorker()
    else if (!registration.waiting) void registration.update().catch(() => {})
  }

  function stopUpdateTimeout() {
    if (updateTimeout === undefined) return
    window.clearTimeout(updateTimeout)
    updateTimeout = undefined
  }

  async function reloadIfSafe() {
    const reason = await checkUpdateBlock()
    if (disposed) return
    if (reason) {
      updateError.value = reason
      applying.value = false
      return
    }
    window.location.reload()
  }

  function onControllerChange() {
    const next = container?.controller
    if (!next || next.scriptURL !== scriptUrl || next === controller) return
    const isUpdate = controller?.scriptURL === scriptUrl
    controller = next
    offline.value = 'ready'
    if (!isUpdate) return

    update.value = 'reload'
    postponed.value = false
    updateError.value = ''
    if (requestedUpdate) {
      requestedUpdate = false
      stopUpdateTimeout()
      void reloadIfSafe()
    }
  }

  async function applyUpdate() {
    if (!update.value || applying.value) return
    applying.value = true
    updateError.value = ''
    const reason = await checkUpdateBlock()
    if (disposed) return
    if (reason) {
      updateError.value = reason
      applying.value = false
      return
    }
    if (update.value === 'reload') {
      window.location.reload()
      return
    }
    const waiting = registration?.waiting
    if (!waiting) {
      update.value = undefined
      applying.value = false
      updateError.value = 'ยังเปิดเวอร์ชันใหม่ไม่ได้ กรุณาลองอีกครั้ง'
      checkForUpdate()
      return
    }

    requestedUpdate = true
    try {
      waiting.postMessage({ type: 'SKIP_WAITING' })
      updateTimeout = window.setTimeout(() => {
        requestedUpdate = false
        applying.value = false
        updateError.value = 'อัปเดตยังไม่พร้อม กรุณาลองอีกครั้ง'
      }, 12_000)
    } catch {
      requestedUpdate = false
      applying.value = false
      updateError.value = 'เริ่มอัปเดตไม่สำเร็จ กรุณาลองอีกครั้ง'
    }
  }

  async function registerWorker() {
    if (!container || registering || disposed) return
    registering = true
    try {
      const scope = new URL('./', scriptUrl).href
      const found = await container.register(scriptUrl, { scope }).catch(async (cause: unknown) => {
        const existing = await container?.getRegistration(scope)
        if (existing?.scope === scope && existing.active?.scriptURL === scriptUrl) return existing
        throw cause
      })
      if (disposed) return
      registration = found
      registration.addEventListener('updatefound', observeInstall)
      observeInstall()
    } catch {
      if (!disposed && offline.value !== 'ready') offline.value = 'unavailable'
    } finally {
      registering = false
    }
  }

  onMounted(() => {
    if (!enabled) return
    showInstallHelp()
    window.addEventListener('appinstalled', markInstalled)

    if (!('serviceWorker' in navigator)) {
      offline.value = 'unavailable'
      return
    }
    container = navigator.serviceWorker
    scriptUrl = new URL(import.meta.env.BASE_URL + 'sw.js', window.location.href).href
    controller = container.controller
    syncStatus()
    container.addEventListener('controllerchange', onControllerChange)
    window.addEventListener('focus', checkForUpdate)
    window.addEventListener('online', checkForUpdate)
    void registerWorker()
  })

  onUnmounted(() => {
    disposed = true
    stopUpdateTimeout()
    observedWorker?.removeEventListener('statechange', syncStatus)
    registration?.removeEventListener('updatefound', observeInstall)
    container?.removeEventListener('controllerchange', onControllerChange)
    window.removeEventListener('focus', checkForUpdate)
    window.removeEventListener('online', checkForUpdate)
    window.removeEventListener('appinstalled', markInstalled)
  })

  return { enabled, offline, update, postponed, applying, updateError, installHelp, applyUpdate }
}
