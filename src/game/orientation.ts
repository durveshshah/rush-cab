const FORCE_CLASS = 'force-landscape'

export function isMobileDevice(): boolean {
  return matchMedia('(pointer: coarse)').matches || Math.min(window.innerWidth, window.innerHeight) < 900
}

export function isForcedLandscape(): boolean {
  return document.documentElement.classList.contains(FORCE_CLASS)
}

export function viewSize(): { width: number; height: number } {
  if (isForcedLandscape()) return { width: window.innerHeight, height: window.innerWidth }
  return { width: window.innerWidth, height: window.innerHeight }
}

export function gamePointer(clientX: number, clientY: number): { x: number; y: number } {
  if (!isForcedLandscape()) return { x: clientX, y: clientY }
  return { x: clientY, y: window.innerWidth - clientX }
}

function portraitMobile(): boolean {
  return isMobileDevice() && window.innerHeight > window.innerWidth
}

export function syncMobileLandscape(): void {
  document.documentElement.classList.toggle(FORCE_CLASS, portraitMobile())
}

async function lockLandscape(): Promise<void> {
  if (!isMobileDevice()) return
  try {
    await screen.orientation.lock('landscape')
  } catch {
    // Chrome often needs fullscreen or a tap before it will rotate the phone.
  }
  syncMobileLandscape()
}

async function enterLandscape(): Promise<void> {
  if (!isMobileDevice()) return
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen()
  } catch {
    // Fullscreen can be blocked; CSS landscape still fills the screen.
  }
  await lockLandscape()
}

export function setupMobileLandscape(): void {
  if (!isMobileDevice()) return
  syncMobileLandscape()
  void lockLandscape()

  const refresh = () => {
    syncMobileLandscape()
  }
  window.addEventListener('resize', refresh)
  window.addEventListener('orientationchange', () => {
    window.setTimeout(refresh, 50)
  })
  window.visualViewport?.addEventListener('resize', refresh)

  const unlock = () => {
    void enterLandscape()
  }
  window.addEventListener('pointerdown', unlock, { once: true })
  window.addEventListener('keydown', unlock, { once: true })
}
