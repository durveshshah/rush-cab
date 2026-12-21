import { gamePointer } from './orientation'

export class Input {
  steer = 0
  throttle = false
  brake = false
  camYaw = 0
  camPitch = 0
  camZoom = 1
  camDragging = false

  private keys = new Set<string>()
  private gasHeld = false
  private brakeHeld = false
  private stickId: number | null = null
  private camId: number | null = null
  private camLast = { x: 0, y: 0 }
  private stickOrigin = { x: 0, y: 0 }
  private knob: HTMLElement
  private zone: HTMLElement

  constructor(root: HTMLElement, canvas: HTMLCanvasElement) {
    this.zone = root.querySelector('.stick-zone') as HTMLElement
    this.knob = root.querySelector('.stick-knob') as HTMLElement

    window.addEventListener('keydown', (e) => {
      this.keys.add(e.code)
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
        e.preventDefault()
      }
    })
    window.addEventListener('keyup', (e) => this.keys.delete(e.code))

    this.bindHold(root.querySelector('.btn.gas') as HTMLElement, (v) => (this.gasHeld = v))
    this.bindHold(root.querySelector('.btn.brake') as HTMLElement, (v) => (this.brakeHeld = v))
    root.querySelector('#recenter-btn')?.addEventListener('click', (e) => {
      e.preventDefault()
      e.stopPropagation()
      this.resetCamera()
    })

    this.zone.addEventListener('pointerdown', (e) => this.onStickDown(e))
    window.addEventListener('pointermove', (e) => this.onStickMove(e))
    window.addEventListener('pointerup', (e) => this.onStickUp(e))
    window.addEventListener('pointercancel', (e) => this.onStickUp(e))

    canvas.addEventListener('pointerdown', (e) => this.onCamDown(e))
    window.addEventListener('pointermove', (e) => this.onCamMove(e))
    window.addEventListener('pointerup', (e) => this.onCamUp(e))
    window.addEventListener('pointercancel', (e) => this.onCamUp(e))
    canvas.addEventListener('wheel', (e) => this.onWheel(e), { passive: false })
    canvas.addEventListener('dblclick', () => this.resetCamera())
    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyC') this.resetCamera()
    })
  }

  resetCamera(): void {
    this.camYaw = 0
    this.camPitch = 0
    this.camZoom = 1
  }

  update(): void {
    if (this.stickId === null) {
      const left = this.keys.has('KeyA') || this.keys.has('ArrowLeft')
      const right = this.keys.has('KeyD') || this.keys.has('ArrowRight')
      this.steer = (right ? 1 : 0) - (left ? 1 : 0)
      this.knob.style.transform = `translate(${this.steer * 28}px, 0px)`
    }
    this.throttle = this.gasHeld || this.throttleFromKeys()
    this.brake = this.brakeHeld || this.brakeFromKeys()
    if (this.keys.has('KeyQ')) this.camYaw += 0.035
    if (this.keys.has('KeyE')) this.camYaw -= 0.035
    if (this.keys.has('KeyR')) this.camPitch = Math.min(0.7, this.camPitch + 0.025)
    if (this.keys.has('KeyF')) this.camPitch = Math.max(-0.35, this.camPitch - 0.025)
  }

  private onCamDown(e: PointerEvent): void {
    if (this.camId !== null) return
    this.camId = e.pointerId
    this.camLast = gamePointer(e.clientX, e.clientY)
    this.camDragging = true
  }

  private onCamMove(e: PointerEvent): void {
    if (this.camId !== e.pointerId) return
    const point = gamePointer(e.clientX, e.clientY)
    const dx = point.x - this.camLast.x
    const dy = point.y - this.camLast.y
    this.camLast = point
    this.camYaw -= dx * 0.005
    this.camPitch = Math.max(-0.35, Math.min(0.7, this.camPitch + dy * 0.004))
  }

  private onCamUp(e: PointerEvent): void {
    if (this.camId !== e.pointerId) return
    this.camId = null
    this.camDragging = false
  }

  private onWheel(e: WheelEvent): void {
    e.preventDefault()
    this.camZoom = Math.max(0.55, Math.min(1.8, this.camZoom + e.deltaY * 0.0012))
  }

  private throttleFromKeys(): boolean {
    return this.keys.has('KeyW') || this.keys.has('ArrowUp')
  }

  private brakeFromKeys(): boolean {
    return this.keys.has('KeyS') || this.keys.has('ArrowDown')
  }

  private bindHold(el: HTMLElement, set: (v: boolean) => void): void {
    const on = (e: PointerEvent) => {
      e.preventDefault()
      el.setPointerCapture(e.pointerId)
      set(true)
    }
    const off = () => set(false)
    el.addEventListener('pointerdown', on)
    el.addEventListener('pointerup', off)
    el.addEventListener('pointercancel', off)
    el.addEventListener('pointerleave', off)
  }

  private onStickDown(e: PointerEvent): void {
    e.preventDefault()
    this.stickId = e.pointerId
    this.zone.setPointerCapture(e.pointerId)
    const r = this.zone.getBoundingClientRect()
    this.stickOrigin = gamePointer(r.left + r.width / 2, r.top + r.height / 2)
    this.onStickMove(e)
  }

  private onStickMove(e: PointerEvent): void {
    if (this.stickId !== e.pointerId) return
    const point = gamePointer(e.clientX, e.clientY)
    const dx = point.x - this.stickOrigin.x
    const dy = point.y - this.stickOrigin.y
    const max = 46
    const len = Math.hypot(dx, dy) || 1
    const scale = Math.min(1, max / len)
    const x = dx * scale
    const y = dy * scale
    this.knob.style.transform = `translate(${x}px, ${y}px)`
    this.steer = Math.max(-1, Math.min(1, x / max))
  }

  private onStickUp(e: PointerEvent): void {
    if (this.stickId !== e.pointerId) return
    this.stickId = null
    this.steer = 0
    this.knob.style.transform = 'translate(0px, 0px)'
  }
}
