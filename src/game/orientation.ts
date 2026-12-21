export function isMobileDevice(): boolean {
  return (
    matchMedia('(pointer: coarse)').matches ||
    matchMedia('(hover: none)').matches ||
    navigator.maxTouchPoints > 0 ||
    Math.min(window.innerWidth, window.innerHeight) < 900
  )
}

export function isMobileClient(): boolean {
  const ua = navigator.userAgent
  const mobileUa = /Android|iPhone|iPad|iPod|Mobile|webOS|BlackBerry|IEMobile|Opera Mini/i.test(ua)
  const iPadOs = navigator.maxTouchPoints > 1 && /Macintosh/i.test(ua)
  const touchPhone = matchMedia('(pointer: coarse)').matches && matchMedia('(hover: none)').matches
  return mobileUa || iPadOs || touchPhone
}

export function isPortraitMobile(): boolean {
  return isMobileDevice() && window.innerHeight > window.innerWidth
}

export function viewSize(): { width: number; height: number } {
  return { width: window.innerWidth, height: window.innerHeight }
}

export function gamePointer(clientX: number, clientY: number): { x: number; y: number } {
  return { x: clientX, y: clientY }
}

function rotateGate(): HTMLElement {
  let gate = document.querySelector('.rotate-gate') as HTMLElement | null
  if (gate) return gate
  gate = document.createElement('div')
  gate.className = 'rotate-gate hidden'
  gate.innerHTML = '<div><strong>Rotate your phone</strong><p>Rush Cab plays in landscape.</p></div>'
  document.body.appendChild(gate)
  return gate
}

export function syncMobileLandscape(): void {
  if (!isMobileDevice()) return
  rotateGate().classList.toggle('hidden', !isPortraitMobile())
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
