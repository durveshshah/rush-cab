import * as CANNON from 'cannon-es'
import * as THREE from 'three'
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js'
import { GameAudio } from './audio'
import { City } from './city'
import { CITY_HALF_X, CITY_HALF_Z, GRAVITY } from './constants'
import { FareSystem } from './fares'
import { Input } from './input'
import { loadSettings, saveSettings, TIME_LIMITS, type GameSettings } from './settings'
import { createSkyDome } from './models'
import { isMobileDevice, isPortraitMobile, viewSize } from './orientation'
import { Taxi } from './taxi'

type Mode = 'menu' | 'settings' | 'playing' | 'over'

export class Game {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera: THREE.PerspectiveCamera
  private world: CANNON.World
  private city: City
  private sun: THREE.DirectionalLight
  private taxi: Taxi
  private fares: FareSystem
  private input: Input
  private audio = new GameAudio()
  private clock = new THREE.Clock()
  private mode: Mode = 'menu'
  private timeLeft = 60
  private settings: GameSettings = loadSettings()
  private lastCrash = 0
  private shake = 0
  private beacon: THREE.Mesh
  private dropMarker: THREE.Mesh
  private hud: HTMLElement
  private overlay: HTMLElement
  private camPos = new THREE.Vector3(0, 6, -10)
  private look = new THREE.Vector3()
  private desired = new THREE.Vector3()
  private offset = new THREE.Vector3()
  private back = new THREE.Vector3()
  private sky: THREE.Group
  private mobile: boolean
  private hudTimer = 0
  private hudCash: HTMLElement | null = null
  private hudTime: HTMLElement | null = null
  private hudSpeed: HTMLElement | null = null
  private hudKicker: HTMLElement | null = null
  private hudDest: HTMLElement | null = null
  private hudArrow: HTMLElement | null = null
  private hudMinimap: HTMLCanvasElement | null = null

  constructor(root: HTMLElement) {
    this.mobile = isMobileDevice()
    root.innerHTML = layoutHtml()
    this.hud = root.querySelector('#hud') as HTMLElement
    this.overlay = root.querySelector('#overlay') as HTMLElement
    this.hud.classList.add('hidden')
    this.audio.setEnabled(this.settings.sound)
    this.audio.setPlaying(false)
    this.syncSettingsUi()

    const canvas = document.createElement('canvas')
    root.prepend(canvas)

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !this.mobile,
      alpha: false,
      powerPreference: 'high-performance',
      stencil: false,
    })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.mobile ? 1 : 2))
    const view = viewSize()
    this.renderer.setSize(view.width, view.height, false)
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = this.mobile ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.05
    this.renderer.shadowMap.enabled = !this.mobile
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap

    this.camera = new THREE.PerspectiveCamera(62, view.width / view.height, 0.1, this.mobile ? 420 : 900)

    const hemi = new THREE.HemisphereLight(0xdde7f2, 0x6b5a45, 0.55)
    this.sun = new THREE.DirectionalLight(0xfff1d6, 2.1)
    this.sun.position.set(40, 70, 20)
    this.sun.castShadow = !this.mobile
    this.sun.shadow.mapSize.set(2048, 2048)
    this.sun.shadow.camera.left = -50
    this.sun.shadow.camera.right = 50
    this.sun.shadow.camera.top = 50
    this.sun.shadow.camera.bottom = -50
    this.scene.add(hemi, this.sun, this.sun.target)
    this.scene.fog = new THREE.Fog(0xb3a6b8, this.mobile ? 70 : 95, this.mobile ? 240 : 340)
    if (this.mobile) {
      this.sky = new THREE.Group()
      this.scene.background = new THREE.Color(0x8fb7d6)
    } else {
      this.sky = createSkyDome()
      this.scene.add(this.sky)
    }

    if (!this.mobile) {
      new HDRLoader().load('/hdri/sky.hdr', (texture) => {
        texture.mapping = THREE.EquirectangularReflectionMapping
        this.scene.environment = texture
      })
    }

    this.world = new CANNON.World({ gravity: new CANNON.Vec3(0, GRAVITY, 0) })
    this.world.broadphase = new CANNON.SAPBroadphase(this.world)
    this.world.allowSleep = false
    this.world.defaultContactMaterial.friction = 0.3
    ;(this.world.solver as CANNON.GSSolver).iterations = this.mobile ? 8 : 12

    this.city = new City(this.scene, this.world, this.mobile)
    this.taxi = new Taxi(this.scene, this.world)
    this.taxi.settle(this.city)
    this.camPos.copy(this.taxi.position).add(new THREE.Vector3(-6.4, 3.2, 0))
    this.fares = new FareSystem(this.scene, this.city.spots, (x, z) => this.city.terrain.heightAt(x, z))
    this.input = new Input(this.hud, canvas)
    this.hudCash = this.hud.querySelector('#cash')
    this.hudTime = this.hud.querySelector('#time')
    this.hudSpeed = this.hud.querySelector('#speed')
    this.hudKicker = this.hud.querySelector('#fare-kicker')
    this.hudDest = this.hud.querySelector('#fare-dest')
    this.hudArrow = this.hud.querySelector('.arrow')
    this.hudMinimap = this.hud.querySelector('.minimap') as HTMLCanvasElement | null

    this.beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.35, 0.35, 18, 10),
      new THREE.MeshBasicMaterial({ color: 0x3dff3a, transparent: true, opacity: 0.28 }),
    )
    this.dropMarker = new THREE.Mesh(
      new THREE.TorusGeometry(3.1, 0.22, 8, 28),
      new THREE.MeshBasicMaterial({ color: 0x3dff3a, transparent: true, opacity: 0.9 }),
    )
    this.scene.add(this.beacon, this.dropMarker)
    if (this.mobile) prepareMobileScene(this.scene)

    window.addEventListener('resize', () => this.resize())
    window.addEventListener('orientationchange', () => this.resize())
    window.visualViewport?.addEventListener('resize', () => this.resize())
    const unlockAudio = () => this.audio.unlock()
    window.addEventListener('pointerdown', unlockAudio)
    window.addEventListener('keydown', unlockAudio)

    root.querySelector('#start-btn')?.addEventListener('click', () => this.start())
    root.querySelector('#retry-btn')?.addEventListener('click', () => this.start())
    root.querySelector('#settings-btn')?.addEventListener('click', () => this.showSettings())
    root.querySelector('#settings-back-btn')?.addEventListener('click', () => this.showMenu())
    root.querySelector('#menu-btn')?.addEventListener('click', () => this.showMenu())
    root.querySelector('#hud-menu-btn')?.addEventListener('click', () => this.showMenu())
    root.querySelector('#sound-toggle')?.addEventListener('click', () => this.toggleSound())
    for (const limit of TIME_LIMITS) {
      root.querySelector(`#time-${limit}`)?.addEventListener('click', () => this.setTimeLimit(limit))
    }

    this.loop()
  }

  private start(): void {
    this.audio.unlock()
    this.audio.setPlaying(true)
    this.mode = 'playing'
    this.timeLeft = this.settings.timeLimit
    this.taxi.reset()
    this.taxi.settle(this.city)
    this.taxi.setPassenger(null)
    this.city.resetTraffic()
    this.camPos.copy(this.taxi.position).add(new THREE.Vector3(-6.4, 3.2, 0))
    this.fares.restart()
    if (this.mobile) prepareMobileScene(this.scene)
    this.overlay.classList.add('hidden')
    this.hud.classList.remove('hidden')
  }

  private showMenu(): void {
    this.mode = 'menu'
    this.audio.setPlaying(false)
    this.taxi.reset()
    this.taxi.setPassenger(null)
    this.taxi.settle(this.city)
    this.camPos.copy(this.taxi.position).add(new THREE.Vector3(-6.4, 3.2, 0))
    this.overlay.classList.remove('hidden')
    this.hud.classList.add('hidden')
    this.setPanel('menu')
  }

  private showSettings(): void {
    this.mode = 'settings'
    this.overlay.classList.remove('hidden')
    this.hud.classList.add('hidden')
    this.setPanel('settings')
    this.syncSettingsUi()
  }

  private setPanel(panel: 'menu' | 'settings' | 'over'): void {
    this.overlay.querySelector('#menu-panel')?.classList.toggle('hidden', panel !== 'menu')
    this.overlay.querySelector('#settings-panel')?.classList.toggle('hidden', panel !== 'settings')
    this.overlay.querySelector('#over-panel')?.classList.toggle('hidden', panel !== 'over')
  }

  private setTimeLimit(limit: number): void {
    this.settings.timeLimit = limit
    saveSettings(this.settings)
    this.syncSettingsUi()
  }

  private toggleSound(): void {
    this.settings.sound = !this.settings.sound
    this.audio.setEnabled(this.settings.sound)
    saveSettings(this.settings)
    this.syncSettingsUi()
  }

  private syncSettingsUi(): void {
    for (const limit of TIME_LIMITS) {
      this.overlay.querySelector(`#time-${limit}`)?.classList.toggle('active', this.settings.timeLimit === limit)
    }
    const sound = this.overlay.querySelector('#sound-toggle')
    if (sound) sound.textContent = this.settings.sound ? 'SOUND ON' : 'SOUND OFF'
    const timeHud = this.hud.querySelector('#time')
    if (timeHud && this.mode !== 'playing') timeHud.textContent = `${this.settings.timeLimit}`
  }

  private loop = (): void => {
    requestAnimationFrame(this.loop)
    const dt = Math.min(this.clock.getDelta(), 0.033)
    if (this.mobile && isPortraitMobile()) return
    this.input.update()

    if (this.mode === 'playing') {
      this.taxi.update(this.input, dt, this.city)
      this.world.step(1 / 60, dt, 3)
      this.city.update(dt, this.taxiBlocker())
      this.taxi.sync()

      const event = this.fares.update(this.taxi.position, this.taxi.speed, dt)
      if (event === 'pickup') {
        this.audio.pickup()
        this.timeLeft += 8
        this.flash('RIDER ON BOARD')
      } else if (event === 'dropoff') {
        this.audio.dropoff()
        this.timeLeft += 16
        this.flash(`FARE $${this.fares.cash}`)
        if (this.mobile) prepareMobileScene(this.scene)
      }
      this.syncPassengerSeat()

      this.timeLeft -= dt
      if (this.timeLeft <= 0) this.gameOver()

      this.resolveCollisions()
      this.keepUpright()
    } else {
      this.world.step(1 / 60, dt, 2)
      this.city.update(dt, this.taxiBlocker())
      this.taxi.holdStill()
    }

    this.updateCamera()
    this.updateMarkers()
    this.hudTimer += dt
    if (!this.mobile || this.hudTimer >= 0.1) {
      this.hudTimer = 0
      this.updateHud()
    }
    this.audio.setEngine(this.taxi.speed, this.input.throttle && this.mode === 'playing')
    this.renderer.render(this.scene, this.camera)
  }

  private taxiBlocker(): { x: number; z: number; yaw: number; hw: number; hl: number } {
    return {
      x: this.taxi.body.position.x,
      z: this.taxi.body.position.z,
      yaw: this.taxi.heading,
      hw: this.taxi.halfWidth,
      hl: this.taxi.halfLength,
    }
  }

  private resolveCollisions(): void {
    const taxiObb = this.taxiBlocker()

    for (const car of this.city.trafficCars) {
      const hit = obbOverlap(taxiObb, {
        x: car.mesh.position.x,
        z: car.mesh.position.z,
        yaw: car.mesh.rotation.y,
        hw: car.halfW,
        hl: car.halfL,
      })
      if (!hit) continue
      this.taxi.separate(hit.nx * (hit.depth * 0.58 + 0.05), hit.nz * (hit.depth * 0.58 + 0.05))
      taxiObb.x = this.taxi.body.position.x
      taxiObb.z = this.taxi.body.position.z
      const closing = Math.max(
        2,
        -(this.taxi.body.velocity.x * hit.nx + this.taxi.body.velocity.z * hit.nz) + car.speed * 0.35,
      )
      this.taxi.applyImpact(hit.nx, hit.nz, closing)
      this.city.bumpTraffic(car, hit.nx, hit.nz, hit.depth * 0.5)
      this.noteCrash(true)
    }

    for (const pole of this.city.poles) {
      const hit = obbCircle(taxiObb, pole.x, pole.z, pole.radius)
      if (!hit) continue
      this.taxi.separate(hit.nx * (hit.depth + 0.03), hit.nz * (hit.depth + 0.03))
      taxiObb.x = this.taxi.body.position.x
      taxiObb.z = this.taxi.body.position.z
      const closing = Math.max(2, -(this.taxi.body.velocity.x * hit.nx + this.taxi.body.velocity.z * hit.nz))
      this.taxi.applyImpact(hit.nx, hit.nz, closing)
      this.noteCrash(false)
    }

    const physicsHit = this.taxi.consumeImpact()
    if (physicsHit > 3.2) this.noteCrash(false)
  }

  private noteCrash(traffic: boolean): void {
    const now = performance.now()
    this.shake = Math.min(0.28, this.shake + 0.12)
    if (now - this.lastCrash < 650) return
    this.lastCrash = now
    this.audio.crash()
    if (traffic) {
      this.timeLeft = Math.max(0, this.timeLeft - 2)
      this.fares.combo = 0
      this.flash('CRASH -2s')
    } else {
      this.flash('CRASH')
    }
  }

  private keepCameraClear(point: THREE.Vector3): void {
    for (const box of this.city.colliders) {
      if (point.x < box.minX || point.x > box.maxX || point.z < box.minZ || point.z > box.maxZ) continue
      const left = point.x - box.minX
      const right = box.maxX - point.x
      const near = point.z - box.minZ
      const far = box.maxZ - point.z
      const smallest = Math.min(left, right, near, far)
      if (smallest === left) point.x = box.minX - 0.6
      else if (smallest === right) point.x = box.maxX + 0.6
      else if (smallest === near) point.z = box.minZ - 0.6
      else point.z = box.maxZ + 0.6
    }
  }

  private cameraInsideBuilding(point: THREE.Vector3): boolean {
    return this.city.colliders.some(
      (box) => point.x > box.minX && point.x < box.maxX && point.z > box.minZ && point.z < box.maxZ,
    )
  }

  private keepUpright(): void {
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.taxi.mesh.quaternion)
    if (this.taxi.position.y < -6 || up.y < 0.45) {
      this.taxi.reset()
      this.taxi.settle(this.city)
    }
  }

  private updateCamera(): void {
    this.look.copy(this.taxi.position)
    this.look.y += 1.7
    const yaw = this.taxi.heading + this.input.camYaw
    const dist = 6.4 * this.input.camZoom
    const height = 2.8 + this.input.camPitch * 3.4
    this.back.set(Math.sin(yaw) * -dist, height, Math.cos(yaw) * -dist)
    this.desired.copy(this.taxi.position).add(this.back)
    this.offset.copy(this.desired).sub(this.look)
    const distance = this.offset.length()
    if (distance > 0.001) {
      this.offset.multiplyScalar(1 / distance)
      const hit = cameraHitDistance(this.look.x, this.look.z, this.offset.x, this.offset.z, distance, this.city.colliders)
      if (hit !== null) {
        this.desired.copy(this.look).addScaledVector(this.offset, Math.max(3.4, hit - 0.5))
      }
    }
    this.keepCameraClear(this.desired)
    this.camPos.lerp(this.desired, this.input.camDragging ? 0.45 : 0.14)
    this.keepCameraClear(this.camPos)
    if (this.cameraInsideBuilding(this.camPos)) {
      this.camPos.copy(this.look)
      this.camPos.y += 1.1
    }
    const floor = this.city.terrain.heightAt(this.camPos.x, this.camPos.z) + 1.9
    if (this.camPos.y < floor) this.camPos.y += (floor - this.camPos.y) * 0.35
    this.camera.position.copy(this.camPos)
    this.sky.position.copy(this.camera.position)
    if (this.shake > 0.01) {
      this.camera.position.x += (Math.random() - 0.5) * this.shake
      this.camera.position.y += (Math.random() - 0.5) * this.shake * 0.55
      this.camera.position.z += (Math.random() - 0.5) * this.shake
      this.shake *= 0.78
    }
    this.camera.lookAt(this.look)
    this.sun.position.set(this.taxi.position.x + 36, this.taxi.position.y + 58, this.taxi.position.z + 18)
    this.sun.target.position.copy(this.taxi.position)
    this.sun.target.updateMatrixWorld()
    const targetFov = 64 + Math.min(18, this.taxi.speed * 0.32)
    this.camera.fov += (targetFov - this.camera.fov) * 0.08
    this.camera.updateProjectionMatrix()
  }

  private updateMarkers(): void {
    const target = this.fares.target(this.taxi.position)
    if (!target || this.mode !== 'playing') {
      this.beacon.visible = false
      this.dropMarker.visible = false
      return
    }
    const ground = this.city.terrain.heightAt(target.x, target.z)
    this.beacon.visible = true
    this.beacon.position.set(target.x, ground + 10, target.z)
    this.dropMarker.visible = Boolean(this.fares.active)
    this.dropMarker.position.set(target.x, ground + 0.18, target.z)
    this.dropMarker.rotation.set(Math.PI / 2, performance.now() / 400, 0)
    const dist = Math.hypot(this.taxi.position.x - target.x, this.taxi.position.z - target.z)
    const color = dist < 28 ? 0x3dff3a : dist < 70 ? 0xffe14a : 0xff4d4d
    ;(this.dropMarker.material as THREE.MeshBasicMaterial).color.setHex(color)
    ;(this.beacon.material as THREE.MeshBasicMaterial).color.setHex(color)

    if (this.hudArrow) {
      const dx = target.x - this.taxi.position.x
      const dz = target.z - this.taxi.position.z
      this.camera.getWorldDirection(this.offset)
      this.offset.y = 0
      this.offset.normalize()
      const camRightX = -this.offset.z
      const camRightZ = this.offset.x
      const screenX = dx * camRightX + dz * camRightZ
      const screenY = dx * this.offset.x + dz * this.offset.z
      this.hudArrow.style.transform = `rotate(${(Math.atan2(screenX, screenY) * 180) / Math.PI}deg)`
    }
  }

  private updateHud(): void {
    if (this.hudCash) this.hudCash.textContent = `$${this.fares.cash}`
    if (this.hudTime) this.hudTime.textContent = `${Math.max(0, Math.ceil(this.timeLeft))}`
    if (this.hudSpeed) {
      const mph = Math.round(Math.abs(this.taxi.signedSpeed) * 2.237)
      this.hudSpeed.textContent = this.taxi.signedSpeed < -0.6 ? `R ${mph}` : `${mph}`
    }
    const label = this.fares.label()
    if (this.hudKicker) this.hudKicker.textContent = label.kicker
    if (this.hudDest) this.hudDest.textContent = label.dest
    this.drawMinimap()
  }

  private drawMinimap(): void {
    const canvas = this.hudMinimap
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const w = canvas.width
    const h = canvas.height
    ctx.clearRect(0, 0, w, h)
    ctx.fillStyle = '#1b2420'
    ctx.fillRect(0, 0, w, h)
    const toMap = (x: number, z: number) => ({
      x: ((x + CITY_HALF_X) / (CITY_HALF_X * 2)) * w,
      y: ((z + CITY_HALF_Z) / (CITY_HALF_Z * 2)) * h,
    })
    ctx.fillStyle = '#ffd400'
    for (const fare of this.fares.fares) {
      if (fare.taken) continue
      const p = toMap(fare.pickup.position.x, fare.pickup.position.z)
      ctx.beginPath()
      ctx.arc(p.x, p.y, 3, 0, Math.PI * 2)
      ctx.fill()
    }
    const target = this.fares.target(this.taxi.position)
    if (target) {
      const p = toMap(target.x, target.z)
      ctx.fillStyle = this.fares.active ? '#4dc3ff' : '#fff'
      ctx.fillRect(p.x - 3, p.y - 3, 6, 6)
    }
    const me = toMap(this.taxi.position.x, this.taxi.position.z)
    ctx.fillStyle = '#ff4d2e'
    ctx.beginPath()
    ctx.arc(me.x, me.y, 4, 0, Math.PI * 2)
    ctx.fill()
  }

  private flash(text: string): void {
    const combo = this.hud.querySelector('.combo') as HTMLElement | null
    if (!combo) return
    combo.textContent = text
    combo.classList.add('show')
    window.setTimeout(() => combo.classList.remove('show'), 900)
  }

  private syncPassengerSeat(): void {
    const fare = this.fares.active
    const onboard = Boolean(fare && fare.boarding <= 0)
    this.taxi.setPassenger(onboard && fare ? fare.seed : null)
    if (this.mobile && onboard) prepareMobileScene(this.taxi.mesh)
  }

  private gameOver(): void {
    this.mode = 'over'
    this.audio.setPlaying(false)
    this.taxi.setPassenger(null)
    this.overlay.classList.remove('hidden')
    this.hud.classList.add('hidden')
    this.setPanel('over')
    this.overlay.querySelector('#over-copy')!.textContent =
      `You earned $${this.fares.cash} with ${this.fares.delivered} drop-offs.`
  }

  private resize(): void {
    const view = viewSize()
    this.camera.aspect = view.width / view.height
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(view.width, view.height, false)
  }
}

function prepareMobileScene(root: THREE.Object3D): void {
  const converted = new Map<THREE.Material, THREE.Material>()
  const capped = new Set<THREE.Texture>()
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return
    obj.castShadow = false
    obj.receiveShadow = false
    const convert = (material: THREE.Material): THREE.Material => {
      if (!(material instanceof THREE.MeshStandardMaterial) && !(material instanceof THREE.MeshPhysicalMaterial)) {
        capMaterialTextures(material, capped)
        return material
      }
      const cached = converted.get(material)
      if (cached) return cached
      capMaterialTextures(material, capped)
      const lambert = new THREE.MeshLambertMaterial({
        color: material.color,
        map: material.map,
        emissive: material.emissive,
        emissiveIntensity: material.emissiveIntensity,
        transparent: material.transparent,
        opacity: material.opacity,
        alphaTest: material.alphaTest,
        side: material.side,
        fog: material.fog,
        depthWrite: material.depthWrite,
      })
      converted.set(material, lambert)
      return lambert
    }
    obj.material = Array.isArray(obj.material) ? obj.material.map(convert) : convert(obj.material)
  })
}

function capMaterialTextures(material: THREE.Material, capped: Set<THREE.Texture>): void {
  const maps = [
    (material as THREE.MeshStandardMaterial).map,
    (material as THREE.MeshLambertMaterial).map,
    (material as THREE.MeshBasicMaterial).map,
  ]
  for (const map of maps) {
    if (!map || capped.has(map)) continue
    capped.add(map)
    capTexture(map, 512)
  }
}

function capTexture(texture: THREE.Texture, maxSize: number): void {
  const image = texture.image as { width?: number; height?: number } | undefined
  if (!image?.width || !image.height) return
  if (image.width <= maxSize && image.height <= maxSize) return
  if (typeof CanvasRenderingContext2D === 'undefined') return
  const scale = maxSize / Math.max(image.width, image.height)
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(image.width * scale))
  canvas.height = Math.max(1, Math.round(image.height * scale))
  const context = canvas.getContext('2d')
  if (!context) return
  try {
    context.drawImage(image as CanvasImageSource, 0, 0, canvas.width, canvas.height)
  } catch {
    return
  }
  texture.image = canvas
  texture.needsUpdate = true
}

function cameraHitDistance(
  fromX: number,
  fromZ: number,
  dirX: number,
  dirZ: number,
  maxDist: number,
  boxes: { minX: number; maxX: number; minZ: number; maxZ: number }[],
): number | null {
  let nearest = maxDist
  let found = false
  for (const box of boxes) {
    const hit = rayAabb2(fromX, fromZ, dirX, dirZ, box)
    if (hit !== null && hit > 0.8 && hit < nearest) {
      nearest = hit
      found = true
    }
  }
  return found ? nearest : null
}

function rayAabb2(
  fromX: number,
  fromZ: number,
  dirX: number,
  dirZ: number,
  box: { minX: number; maxX: number; minZ: number; maxZ: number },
): number | null {
  let tmin = 0
  let tmax = Infinity
  if (Math.abs(dirX) < 1e-8) {
    if (fromX < box.minX || fromX > box.maxX) return null
  } else {
    let t1 = (box.minX - fromX) / dirX
    let t2 = (box.maxX - fromX) / dirX
    if (t1 > t2) {
      const swap = t1
      t1 = t2
      t2 = swap
    }
    tmin = Math.max(tmin, t1)
    tmax = Math.min(tmax, t2)
    if (tmin > tmax) return null
  }
  if (Math.abs(dirZ) < 1e-8) {
    if (fromZ < box.minZ || fromZ > box.maxZ) return null
  } else {
    let t1 = (box.minZ - fromZ) / dirZ
    let t2 = (box.maxZ - fromZ) / dirZ
    if (t1 > t2) {
      const swap = t1
      t1 = t2
      t2 = swap
    }
    tmin = Math.max(tmin, t1)
    tmax = Math.min(tmax, t2)
    if (tmin > tmax) return null
  }
  return tmin
}

type Obb = {
  x: number
  z: number
  yaw: number
  hw: number
  hl: number
}

function obbOverlap(a: Obb, b: Obb): { nx: number; nz: number; depth: number } | null {
  const axes = [obbAxes(a), obbAxes(b)].flat()
  let best = Infinity
  let nx = 0
  let nz = 0
  for (const axis of axes) {
    const aProj = projectObb(a, axis.x, axis.z)
    const bProj = projectObb(b, axis.x, axis.z)
    const overlap = Math.min(aProj.max, bProj.max) - Math.max(aProj.min, bProj.min)
    if (overlap <= 0) return null
    if (overlap < best) {
      best = overlap
      const dir = (a.x - b.x) * axis.x + (a.z - b.z) * axis.z
      const sign = dir < 0 ? -1 : 1
      nx = axis.x * sign
      nz = axis.z * sign
    }
  }
  return { nx, nz, depth: best }
}

function obbAxes(box: Obb): { x: number; z: number }[] {
  const c = Math.cos(box.yaw)
  const s = Math.sin(box.yaw)
  return [
    { x: c, z: -s },
    { x: s, z: c },
  ]
}

function projectObb(box: Obb, ax: number, az: number): { min: number; max: number } {
  const axes = obbAxes(box)
  const extent = Math.abs(axes[0].x * ax + axes[0].z * az) * box.hw + Math.abs(axes[1].x * ax + axes[1].z * az) * box.hl
  const center = box.x * ax + box.z * az
  return { min: center - extent, max: center + extent }
}

function obbCircle(box: Obb, cx: number, cz: number, radius: number): { nx: number; nz: number; depth: number } | null {
  const axes = obbAxes(box)
  const dx = cx - box.x
  const dz = cz - box.z
  const localX = dx * axes[0].x + dz * axes[0].z
  const localZ = dx * axes[1].x + dz * axes[1].z
  const clampedX = THREE.MathUtils.clamp(localX, -box.hw, box.hw)
  const clampedZ = THREE.MathUtils.clamp(localZ, -box.hl, box.hl)
  let sepX = localX - clampedX
  let sepZ = localZ - clampedZ
  const inside = Math.abs(localX) <= box.hw && Math.abs(localZ) <= box.hl
  if (inside) {
    const exitX = box.hw - Math.abs(localX)
    const exitZ = box.hl - Math.abs(localZ)
    if (exitX < exitZ) {
      sepX = localX >= 0 ? -1 : 1
      sepZ = 0
      const depth = exitX + radius
      const nx = axes[0].x * -Math.sign(sepX || 1)
      const nz = axes[0].z * -Math.sign(sepX || 1)
      return { nx, nz, depth }
    }
    sepX = 0
    sepZ = localZ >= 0 ? -1 : 1
    const depth = exitZ + radius
    const nx = axes[1].x * -Math.sign(sepZ || 1)
    const nz = axes[1].z * -Math.sign(sepZ || 1)
    return { nx, nz, depth }
  }
  const dist = Math.hypot(sepX, sepZ)
  if (dist >= radius || dist < 0.0001) return null
  const worldX = axes[0].x * sepX + axes[1].x * sepZ
  const worldZ = axes[0].z * sepX + axes[1].z * sepZ
  const inv = 1 / dist
  return { nx: -worldX * inv, nz: -worldZ * inv, depth: radius - dist }
}

function layoutHtml(): string {
  return `
    <div id="hud">
      <div class="topbar">
        <div class="stat"><span class="label">CASH</span><span class="value" id="cash">$0</span></div>
        <div class="stat"><span class="label">TIME</span><span class="value" id="time">60</span></div>
        <div class="stat"><span class="label">MPH</span><span class="value" id="speed">0</span></div>
      </div>
      <button class="hud-menu" id="hud-menu-btn" type="button">MENU</button>
      <button class="hud-recenter" id="recenter-btn" type="button">CENTER</button>
      <div class="fare-card">
        <div class="kicker" id="fare-kicker">PICK UP A FARE</div>
        <div class="dest" id="fare-dest">Slow down beside a waving rider</div>
      </div>
      <svg class="arrow" viewBox="0 0 72 72" aria-hidden="true">
        <polygon points="36,6 58,50 36,40 14,50" fill="#3dff3a" stroke="#0b3d12" stroke-width="3"/>
      </svg>
      <div class="combo"></div>
      <canvas class="minimap" width="92" height="92"></canvas>
      <div class="controls">
        <div class="stick-zone"><div class="stick-knob"></div></div>
        <div class="pedals">
          <button class="btn brake" type="button">BRAKE/REV</button>
          <button class="btn gas" type="button">GAS</button>
        </div>
      </div>
    </div>
    <div id="overlay" class="overlay">
      <div class="panel" id="menu-panel">
        <h1>RUSH CAB</h1>
        <p>Pick up waving riders, smash the clock, and drop them off across the city.</p>
        <p class="hint">Drag to look around. Scroll to zoom. Q/E orbit, C or CENTER resets the camera.</p>
        <button class="start-btn" id="start-btn" type="button">START SHIFT</button>
        <button class="menu-btn" id="settings-btn" type="button">SETTINGS</button>
      </div>
      <div class="panel hidden" id="settings-panel">
        <h1>SETTINGS</h1>
        <p>Choose how long each shift lasts.</p>
        <div class="setting-label">TIME LIMIT</div>
        <div class="choice-row">
          <button class="choice" id="time-30" type="button">30s</button>
          <button class="choice" id="time-60" type="button">60s</button>
          <button class="choice" id="time-90" type="button">90s</button>
          <button class="choice" id="time-120" type="button">120s</button>
          <button class="choice" id="time-180" type="button">180s</button>
        </div>
        <button class="menu-btn" id="sound-toggle" type="button">SOUND ON</button>
        <button class="start-btn" id="settings-back-btn" type="button">BACK</button>
      </div>
      <div class="panel hidden" id="over-panel">
        <h1>SHIFT OVER</h1>
        <p id="over-copy">You earned $0.</p>
        <button class="start-btn" id="retry-btn" type="button">DRIVE AGAIN</button>
        <button class="menu-btn" id="menu-btn" type="button">MAIN MENU</button>
      </div>
    </div>
  `
}
