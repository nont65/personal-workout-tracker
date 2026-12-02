import { onMounted, onUnmounted, ref, watch, type Ref } from 'vue'

export function useScreenAwake(enabled: Readonly<Ref<boolean>>) {
  const message = ref('')
  let lock: WakeLockSentinel | undefined
  let requestPending = false
  let releasing = false
  let mounted = false

  function eligible() {
    return mounted && enabled.value && document.visibilityState === 'visible'
  }

  async function release() {
    const previous = lock
    if (!previous) return
    lock = undefined
    releasing = true
    try {
      await previous.release()
    } catch {
      // The system may already have released the sentinel.
    } finally {
      releasing = false
    }
    if (eligible()) void sync()
  }

  async function sync() {
    if (!eligible()) {
      message.value = ''
      await release()
      return
    }
    if (!navigator.wakeLock) {
      message.value = 'เบราว์เซอร์นี้ไม่รองรับการค้างหน้าจอ'
      return
    }
    if (lock || requestPending || releasing) return

    requestPending = true
    message.value = 'กำลังขอค้างหน้าจอ'
    let acquired: WakeLockSentinel
    try {
      acquired = await navigator.wakeLock.request('screen')
    } catch {
      if (eligible()) message.value = 'ค้างหน้าจอไม่สำเร็จ ยังออกกำลังกายต่อได้'
      return
    } finally {
      requestPending = false
    }
    lock = acquired
    if (!eligible()) {
      await release()
      return
    }
    if (acquired.released) {
      lock = undefined
      message.value = 'ระบบปล่อยการค้างหน้าจอแล้ว'
      return
    }
    acquired.addEventListener('release', () => {
      if (lock !== acquired) return
      lock = undefined
      message.value = eligible() ? 'ระบบปล่อยการค้างหน้าจอแล้ว' : ''
    }, { once: true })
    message.value = 'กำลังค้างหน้าจอ'
  }

  watch(enabled, sync)
  onMounted(() => {
    mounted = true
    document.addEventListener('visibilitychange', sync)
    void sync()
  })
  onUnmounted(() => {
    mounted = false
    document.removeEventListener('visibilitychange', sync)
    void release()
  })
  return message
}
