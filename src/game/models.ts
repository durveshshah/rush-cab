import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {
  BUILDING_MODELS,
  PALM_MODELS,
  PASSENGER_MODELS,
  PEDESTRIAN_MODELS,
  TRAFFIC_MODELS,
  TREE_MODELS,
  hasAsset,
  instantiate,
  measure,
  plantOnGround,
  scaleToHeight,
} from './assets'

const MAPLE_TREE = '/models/trees/maple_tree.glb'
const SKY_MODEL = '/models/sky/sky.glb'
const SKY_RADIUS = 720
const SEATED_HEIGHT = 0.78
let mapleBake: MapleBake | null = null

type MapleBake = {
  bark: THREE.BufferGeometry | null
  leaves: THREE.BufferGeometry | null
  barkMaterial: THREE.Material
  leafMaterial: THREE.Material
}

const materialCache = new Map<string, THREE.MeshStandardMaterial>()
const textureCache = new Map<string, THREE.CanvasTexture>()

export function std(
  color: number,
  extras: THREE.MeshStandardMaterialParameters = {},
): THREE.MeshStandardMaterial {
  const key = `${color}:${extras.metalness ?? 0.08}:${extras.roughness ?? 0.62}:${extras.emissive ?? 0}:${extras.transparent ? 1 : 0}`
  const cached = materialCache.get(key)
  if (cached) return cached
  const mat = new THREE.MeshStandardMaterial({
    color,
    metalness: extras.metalness ?? 0.08,
    roughness: extras.roughness ?? 0.62,
    ...extras,
  })
  materialCache.set(key, mat)
  return mat
}

export function createWheel(): THREE.Group {
  const wheel = new THREE.Group()
  const tire = new THREE.Mesh(
    new THREE.CylinderGeometry(0.42, 0.42, 0.28, 18),
    std(0x1a1a1a, { roughness: 0.9, metalness: 0.05 }),
  )
  tire.rotation.z = Math.PI / 2
  const rim = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.24, 0.3, 14),
    std(0xcfd4dc, { metalness: 0.85, roughness: 0.28 }),
  )
  rim.rotation.z = Math.PI / 2
  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.08, 0.32, 10),
    std(0x555b66, { metalness: 0.7, roughness: 0.35 }),
  )
  hub.rotation.z = Math.PI / 2
  wheel.add(tire, rim, hub)
  return wheel
}

export function createTaxiMesh(): THREE.Group {
  if (hasAsset('/models/taxi/taxi_1.glb')) {
    const taxi = new THREE.Group()
    const { root } = instantiate('/models/taxi/taxi_1.glb')
    root.rotation.y = Math.PI
    root.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(root)
    const center = box.getCenter(new THREE.Vector3())
    root.position.x -= center.x
    root.position.z -= center.z
    plantOnGround(root, -0.82)
    makeCabinGlassClear(root)
    taxi.add(root)
    taxi.updateMatrixWorld(true)
    taxi.add(createDriver(taxi))
    return taxi
  }
  if (hasAsset('/models/real/yellow-taxi.glb')) {
    const taxi = new THREE.Group()
    const { root } = instantiate('/models/real/yellow-taxi.glb')
    plantOnGround(root, -0.58)
    taxi.add(root)
    return taxi
  }
  const taxi = new THREE.Group()
  const yellow = std(0xffcc00, { metalness: 0.35, roughness: 0.38 })
  const black = std(0x141414, { metalness: 0.2, roughness: 0.55 })
  const glass = std(0x7eb6d9, { metalness: 0.7, roughness: 0.12, transparent: true, opacity: 0.72 })
  const chrome = std(0xd9dee8, { metalness: 0.9, roughness: 0.22 })
  const light = std(0xfff4c2, { emissive: 0xffe08a, emissiveIntensity: 0.85, roughness: 0.3 })
  const tail = std(0xff2a2a, { emissive: 0xaa1010, emissiveIntensity: 0.7, roughness: 0.35 })

  const body = mesh(new THREE.BoxGeometry(1.92, 0.48, 3.55), yellow, 0, 0.42, 0)
  const hood = mesh(new THREE.BoxGeometry(1.82, 0.16, 1.15), yellow, 0, 0.68, 1.12)
  hood.rotation.x = -0.08
  const trunk = mesh(new THREE.BoxGeometry(1.82, 0.14, 0.85), yellow, 0, 0.66, -1.28)
  const cabin = mesh(new THREE.BoxGeometry(1.7, 0.62, 1.72), yellow, 0, 0.98, -0.12)
  const roof = mesh(new THREE.BoxGeometry(1.62, 0.08, 1.58), yellow, 0, 1.32, -0.12)

  const windshield = mesh(new THREE.BoxGeometry(1.52, 0.5, 0.08), glass, 0, 0.98, 0.72)
  windshield.rotation.x = -0.28
  const rearGlass = mesh(new THREE.BoxGeometry(1.5, 0.42, 0.08), glass, 0, 0.98, -0.96)
  rearGlass.rotation.x = 0.22
  const sideL = mesh(new THREE.BoxGeometry(0.06, 0.4, 1.35), glass, 0.86, 0.98, -0.12)
  const sideR = mesh(new THREE.BoxGeometry(0.06, 0.4, 1.35), glass, -0.86, 0.98, -0.12)

  const bumperF = mesh(new THREE.BoxGeometry(1.98, 0.2, 0.22), chrome, 0, 0.28, 1.82)
  const bumperR = mesh(new THREE.BoxGeometry(1.98, 0.2, 0.22), chrome, 0, 0.28, -1.82)
  const grille = mesh(new THREE.BoxGeometry(0.9, 0.18, 0.08), black, 0, 0.46, 1.8)

  const hlL = mesh(new THREE.BoxGeometry(0.34, 0.16, 0.08), light, 0.62, 0.5, 1.8)
  const hlR = mesh(new THREE.BoxGeometry(0.34, 0.16, 0.08), light, -0.62, 0.5, 1.8)
  const tlL = mesh(new THREE.BoxGeometry(0.32, 0.14, 0.08), tail, 0.64, 0.5, -1.8)
  const tlR = mesh(new THREE.BoxGeometry(0.32, 0.14, 0.08), tail, -0.64, 0.5, -1.8)

  const stripe = mesh(new THREE.BoxGeometry(1.94, 0.16, 3.2), black, 0, 0.5, 0)
  const checker = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.18), new THREE.MeshStandardMaterial({ map: checkerTexture() }))
  checker.position.set(0.97, 0.5, 0)
  checker.rotation.y = Math.PI / 2
  const checkerR = checker.clone()
  checkerR.position.x = -0.97
  checkerR.rotation.y = -Math.PI / 2

  const sign = mesh(new THREE.BoxGeometry(0.86, 0.26, 0.32), std(0x111111), 0, 1.5, -0.12)
  const signMat = new THREE.MeshStandardMaterial({
    map: taxiSignTexture(),
    emissive: 0xffcc33,
    emissiveIntensity: 0.4,
  })
  const signFace = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.22), signMat)
  signFace.position.set(0, 1.5, 0.05)
  const signBack = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.22), signMat)
  signBack.position.set(0, 1.5, -0.29)
  signBack.rotation.y = Math.PI

  const mirrorL = mesh(new THREE.BoxGeometry(0.18, 0.1, 0.08), black, 1.02, 0.86, 0.55)
  const mirrorR = mesh(new THREE.BoxGeometry(0.18, 0.1, 0.08), black, -1.02, 0.86, 0.55)
  const plate = mesh(new THREE.BoxGeometry(0.42, 0.14, 0.04), std(0xf2f2f2), 0, 0.3, -1.94)

  taxi.add(
    body, hood, trunk, cabin, roof, windshield, rearGlass, sideL, sideR,
    bumperF, bumperR, grille, hlL, hlR, tlL, tlR, stripe, checker, checkerR,
    sign, signFace, signBack, mirrorL, mirrorR, plate,
  )
  taxi.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true
      obj.receiveShadow = true
    }
  })
  taxi.add(createDriver())
  return taxi
}

export function createDriver(taxi?: THREE.Object3D): THREE.Group {
  const driver = new THREE.Group()
  driver.name = 'driver'
  if (hasAsset('/models/characters/driver.glb')) {
    const { root } = instantiate('/models/characters/driver.glb')
    const pivot = new THREE.Group()
    pivot.add(root)
    scaleToHeight(pivot, 0.96)
    pivot.rotation.y = Math.PI
    pivot.updateMatrixWorld(true)
    const box = measure(pivot)
    const center = box.getCenter(new THREE.Vector3())
    pivot.position.x -= center.x
    pivot.position.z -= center.z
    plantOnGround(pivot, 0)
    driver.add(pivot)
    driver.userData.staticDriver = true
  } else if (hasAsset('/models/real/casual-walker.glb')) {
    const body = new THREE.Group()
    const { root } = instantiate('/models/real/casual-walker.glb')
    body.add(root)
    driver.add(body)
    poseDriver(driver, 0)
  } else {
    driver.add(createSeatedFigure())
  }
  driver.position.copy(driverSeatPosition(taxi))
  driver.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true
      obj.receiveShadow = true
    }
  })
  return driver
}

export function poseDriver(driver: THREE.Object3D, steer: number): void {
  if (driver.userData.staticDriver) return
  const turn = THREE.MathUtils.clamp(steer / 0.34, -1, 1)
  const body = driver.children[0]
  poseSeatedPassenger(driver)
  const setBone = (name: string, x: number, y = 0, z = 0): void => {
    const bone = driver.getObjectByName(name)
    if (!bone) return
    bone.rotation.set(x, y, z)
  }
  const left = Math.max(turn, 0)
  const right = Math.max(-turn, 0)
  setBone('spine', 0.12, turn * 0.08, 0)
  setBone('chest', 0.08, turn * 0.05, 0)
  setBone('upperarm_L', 1.35 + left * 0.15 - right * 0.17, -0.25, -1.0 - left * 0.28 + right * 0.32)
  setBone('upperarm_R', 1.35 - left * 0.2 + right * 0.35, -0.25, 1.0 - left * 0.38 + right * 0.15)
  setBone('forearm_L', -0.4 + left * 0.25 - right * 0.3, 0, 0)
  setBone('forearm_R', 0.4 - left * 0.25 - right * 0.2, 0, 0)
  setBone('hand_L', 0.18, 0.28, 0.38 - left * 0.18 + right * 0.17)
  setBone('hand_R', 0.18, -0.28, -0.38 - left * 0.17 + right * 0.18)
  if (body instanceof THREE.Group) fitSeatedPassenger(body)
}

function driverSeatPosition(taxi?: THREE.Object3D): THREE.Vector3 {
  const seat = new THREE.Vector3(0.4, -0.3, 0.16)
  const steer = taxi?.getObjectByName('steering_5')
  if (!taxi || !steer) return seat
  taxi.updateMatrixWorld(true)
  const wheel = measure(steer).getCenter(new THREE.Vector3())
  taxi.worldToLocal(wheel)
  seat.set(wheel.x, -0.3, wheel.z - 0.2)
  return seat
}

function makeCabinGlassClear(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return
    const source = obj.material
    const mats = Array.isArray(source) ? source : [source]
    const next = mats.map((mat) => {
      if (mat.name !== 'glass' || !(mat instanceof THREE.MeshStandardMaterial)) return mat
      const glass = mat.clone()
      glass.transparent = true
      glass.opacity = 0.32
      glass.depthWrite = false
      glass.roughness = 0.08
      glass.metalness = 0.15
      return glass
    })
    obj.material = Array.isArray(source) ? next : next[0]
  })
}

function createSeatedFigure(): THREE.Group {
  const person = new THREE.Group()
  const skin = std(0xe0ac69, { roughness: 0.7 })
  const shirt = std(0x2b4c7e, { roughness: 0.68 })
  const pant = std(0x243044, { roughness: 0.75 })
  person.add(mesh(new THREE.BoxGeometry(0.34, 0.16, 0.28), pant, 0, 0.22, 0.04))
  person.add(mesh(new THREE.BoxGeometry(0.38, 0.42, 0.22), shirt, 0, 0.5, 0))
  person.add(mesh(new THREE.SphereGeometry(0.13, 12, 10), skin, 0, 0.82, 0.02))
  person.add(mesh(new THREE.BoxGeometry(0.12, 0.12, 0.38), pant, 0.1, 0.2, 0.22))
  person.add(mesh(new THREE.BoxGeometry(0.12, 0.12, 0.38), pant, -0.1, 0.2, 0.22))
  person.add(mesh(new THREE.BoxGeometry(0.1, 0.28, 0.1), shirt, 0.24, 0.48, 0.16))
  person.add(mesh(new THREE.BoxGeometry(0.1, 0.28, 0.1), shirt, -0.24, 0.48, 0.16))
  return person
}

export function createTrafficCar(color: number, variant: number): THREE.Group {
  const path = TRAFFIC_MODELS[variant % TRAFFIC_MODELS.length]
  if (hasAsset(path)) {
    const car = new THREE.Group()
    const { root } = instantiate(path)
    const box = new THREE.Box3().setFromObject(root)
    const center = box.getCenter(new THREE.Vector3())
    root.position.x -= center.x
    root.position.z -= center.z
    plantOnGround(root, 0)
    car.add(root)
    return car
  }
  const car = new THREE.Group()
  const paint = std(color, { metalness: 0.4, roughness: 0.36 })
  const glass = std(0x6aa0c4, { metalness: 0.65, roughness: 0.14, transparent: true, opacity: 0.75 })
  const dark = std(0x171717, { roughness: 0.6 })
  const light = std(0xfff1b0, { emissive: 0xffdd77, emissiveIntensity: 0.45 })
  const tail = std(0xd32222, { emissive: 0x881010, emissiveIntensity: 0.4 })

  const tall = variant % 3 === 1
  const van = variant % 3 === 2
  const length = van ? 4.1 : 3.5
  const width = van ? 1.95 : 1.82
  const bodyH = tall ? 0.7 : 0.5

  car.add(mesh(new THREE.BoxGeometry(width, bodyH, length), paint, 0, 0.46, 0))
  car.add(mesh(new THREE.BoxGeometry(width - 0.12, 0.14, length * 0.32), paint, 0, 0.72, length * 0.28))
  const cabinH = van ? 0.85 : tall ? 0.7 : 0.55
  car.add(mesh(new THREE.BoxGeometry(width - 0.16, cabinH, van ? 2.3 : 1.55), paint, 0, 0.78 + cabinH * 0.15, van ? -0.2 : -0.15))
  car.add(mesh(new THREE.BoxGeometry(width - 0.28, cabinH * 0.7, 0.08), glass, 0, 0.95, van ? 0.9 : 0.58))
  car.add(mesh(new THREE.BoxGeometry(0.06, cabinH * 0.55, van ? 1.8 : 1.15), glass, width * 0.48, 0.95, -0.1))
  car.add(mesh(new THREE.BoxGeometry(0.06, cabinH * 0.55, van ? 1.8 : 1.15), glass, -width * 0.48, 0.95, -0.1))
  car.add(mesh(new THREE.BoxGeometry(width + 0.04, 0.16, 0.18), dark, 0, 0.28, length * 0.5))
  car.add(mesh(new THREE.BoxGeometry(width + 0.04, 0.16, 0.18), dark, 0, 0.28, -length * 0.5))
  car.add(mesh(new THREE.BoxGeometry(0.28, 0.12, 0.06), light, 0.55, 0.48, length * 0.5))
  car.add(mesh(new THREE.BoxGeometry(0.28, 0.12, 0.06), light, -0.55, 0.48, length * 0.5))
  car.add(mesh(new THREE.BoxGeometry(0.26, 0.1, 0.06), tail, 0.55, 0.48, -length * 0.5))
  car.add(mesh(new THREE.BoxGeometry(0.26, 0.1, 0.06), tail, -0.55, 0.48, -length * 0.5))

  const wheelOffsets: [number, number][] = [
    [width * 0.48, length * 0.32],
    [-width * 0.48, length * 0.32],
    [width * 0.48, -length * 0.32],
    [-width * 0.48, -length * 0.32],
  ]
  for (const [x, z] of wheelOffsets) {
    const wheel = createWheel()
    wheel.position.set(x, 0.42, z)
    car.add(wheel)
  }

  car.traverse((obj) => {
    if (obj instanceof THREE.Mesh) obj.castShadow = true
  })
  return car
}

export function createPassenger(seed: number): THREE.Group {
  const path = PASSENGER_MODELS[Math.abs(seed) % PASSENGER_MODELS.length]
  if (hasAsset(path)) {
    const person = new THREE.Group()
    const { root, animations } = instantiate(path)
    plantOnGround(root, 0)
    person.add(root)
    const mixer = new THREE.AnimationMixer(root)
    const wave = animations.find((clip) => clip.name === 'wave')
    const idle = animations.find((clip) => clip.name === 'idle') ?? animations[0]
    if (idle) mixer.clipAction(idle).play()
    if (wave) mixer.clipAction(wave).play()
    mixer.update(0)
    person.userData.mixer = mixer
    person.userData.seed = seed
    person.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return
      obj.castShadow = false
      obj.receiveShadow = false
      obj.frustumCulled = true
    })
    addFareMarkers(person)
    return person
  }
  const person = new THREE.Group()
  const skins = [0xf1c7a1, 0xc68642, 0x8d5524, 0xffdbac, 0xe0ac69]
  const shirts = [0xe23d3d, 0x2f6fed, 0x2fa36b, 0xf0a202, 0x7b4dff, 0xefefef, 0x222831]
  const pants = [0x243044, 0x3b3b3b, 0x5a4632, 0x1f4d3a]
  const hairs = [0x1b1b1b, 0x4a2c0a, 0xc9a227, 0x6b2d1a, 0xd8d2c4]

  const skin = std(skins[seed % skins.length], { roughness: 0.7 })
  const shirt = std(shirts[seed % shirts.length], { roughness: 0.68 })
  const pant = std(pants[seed % pants.length], { roughness: 0.75 })
  const hair = std(hairs[seed % hairs.length], { roughness: 0.8 })
  const shoe = std(0x1a1a1a, { roughness: 0.7 })

  const hips = mesh(new THREE.BoxGeometry(0.38, 0.18, 0.22), pant, 0, 0.78, 0)
  const torso = mesh(new THREE.BoxGeometry(0.42, 0.5, 0.24), shirt, 0, 1.12, 0)
  const neck = mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.1, 8), skin, 0, 1.4, 0)
  const head = mesh(new THREE.SphereGeometry(0.18, 14, 12), skin, 0, 1.58, 0)
  const hairCap = mesh(new THREE.SphereGeometry(0.185, 12, 10), hair, 0, 1.64, -0.01)
  hairCap.scale.set(1, 0.72, 1.05)

  const legL = mesh(new THREE.BoxGeometry(0.14, 0.62, 0.16), pant, 0.1, 0.4, 0)
  const legR = mesh(new THREE.BoxGeometry(0.14, 0.62, 0.16), pant, -0.1, 0.4, 0)
  const shoeL = mesh(new THREE.BoxGeometry(0.15, 0.08, 0.24), shoe, 0.1, 0.06, 0.03)
  const shoeR = mesh(new THREE.BoxGeometry(0.15, 0.08, 0.24), shoe, -0.1, 0.06, 0.03)

  const armL = new THREE.Group()
  armL.position.set(0.28, 1.28, 0)
  armL.add(mesh(new THREE.BoxGeometry(0.12, 0.46, 0.12), shirt, 0, -0.2, 0))
  armL.add(mesh(new THREE.SphereGeometry(0.07, 8, 8), skin, 0, -0.44, 0))

  const armR = new THREE.Group()
  armR.name = 'waveArm'
  armR.position.set(-0.28, 1.28, 0)
  armR.add(mesh(new THREE.BoxGeometry(0.12, 0.46, 0.12), shirt, 0, -0.2, 0))
  armR.add(mesh(new THREE.SphereGeometry(0.07, 8, 8), skin, 0, -0.44, 0))
  armR.rotation.z = 0.15

  const eyeL = mesh(new THREE.SphereGeometry(0.025, 8, 8), std(0x1a1a1a), 0.06, 1.6, 0.16)
  const eyeR = mesh(new THREE.SphereGeometry(0.025, 8, 8), std(0x1a1a1a), -0.06, 1.6, 0.16)

  person.add(hips, torso, neck, head, hairCap, legL, legR, shoeL, shoeR, armL, armR, eyeL, eyeR)

  if (seed % 2 === 0) {
    const bag = mesh(new THREE.BoxGeometry(0.18, 0.28, 0.1), std(0x6b3f24), 0.34, 0.72, 0.02)
    person.add(bag)
  }

  addFareMarkers(person)
  person.userData.seed = seed

  person.traverse((obj) => {
    if (obj instanceof THREE.Mesh) obj.castShadow = true
  })
  return person
}

export function createSeatedPassenger(seed: number): THREE.Group {
  const person = new THREE.Group()
  person.name = 'passenger'
  const body = new THREE.Group()
  const path = PASSENGER_MODELS[Math.abs(seed) % PASSENGER_MODELS.length]
  if (hasAsset(path)) {
    const { root } = instantiate(path)
    body.add(root)
    poseSeatedPassenger(body)
    fitSeatedPassenger(body)
  } else {
    const figure = createSeatedFigure()
    figure.scale.setScalar(1.15)
    body.add(figure)
    fitSeatedPassenger(body)
  }
  person.add(body)
  person.userData.staticSit = true
  person.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true
      obj.receiveShadow = true
    }
  })
  return person
}

const ARM_BONES = [
  'shoulder_L',
  'shoulder_R',
  'upperarm_L',
  'upperarm_R',
  'forearm_L',
  'forearm_R',
  'hand_L',
  'hand_R',
] as const

function captureArmBind(person: THREE.Object3D): void {
  if (person.userData.armBind) return
  const bind: Record<string, THREE.Quaternion> = {}
  for (const name of ARM_BONES) {
    const bone = person.getObjectByName(name)
    if (bone) bind[name] = bone.quaternion.clone()
  }
  person.userData.armBind = bind
}

function poseArmFromBind(person: THREE.Object3D, name: string, x = 0, y = 0, z = 0): void {
  const bone = person.getObjectByName(name)
  const bind = (person.userData.armBind as Record<string, THREE.Quaternion> | undefined)?.[name]
  if (!bone || !bind) return
  bone.quaternion.copy(bind)
  if (x === 0 && y === 0 && z === 0) return
  bone.rotation.set(x, y, z)
  const extra = bone.quaternion.clone()
  bone.quaternion.copy(bind).multiply(extra)
}

export function poseSeatedPassenger(person: THREE.Object3D): void {
  captureArmBind(person)
  const setBone = (name: string, x: number, y = 0, z = 0): void => {
    const bone = person.getObjectByName(name)
    if (!bone) return
    bone.rotation.set(x, y, z)
  }
  setBone('hips', 0.08, 0, 0)
  setBone('thigh_L', 1.42, 0.06, 0.04)
  setBone('thigh_R', 1.42, -0.06, -0.04)
  setBone('calf_L', 1.38, 0, 0)
  setBone('calf_R', 1.38, 0, 0)
  setBone('foot_L', -0.18, 0, 0)
  setBone('foot_R', -0.18, 0, 0)
  setBone('spine', 0.1, 0, 0)
  setBone('spine1', 0.06, 0, 0)
  setBone('chest', 0.04, 0, 0)
  setBone('neck', -0.04, 0, 0)
  poseArmFromBind(person, 'shoulder_L')
  poseArmFromBind(person, 'shoulder_R')
  poseArmFromBind(person, 'upperarm_L', 0.08, 0, 0.100)
  poseArmFromBind(person, 'upperarm_R', 0.08, 0, -0.100)
  poseArmFromBind(person, 'forearm_L', 0.7, 0, 0)
  poseArmFromBind(person, 'forearm_R', 0.7, 0, 0)
  poseArmFromBind(person, 'hand_L')
  poseArmFromBind(person, 'hand_R')
}

function fitSeatedPassenger(person: THREE.Group): void {
  if (person.userData.fitted) return
  person.updateMatrixWorld(true)
  const box = measure(person)
  const size = box.getSize(new THREE.Vector3())
  if (size.y > 0.01) person.scale.multiplyScalar(SEATED_HEIGHT / size.y)
  person.updateMatrixWorld(true)
  const seated = measure(person)
  const center = seated.getCenter(new THREE.Vector3())
  person.position.x -= center.x
  person.position.z -= center.z
  person.position.y -= seated.min.y
  person.userData.fitted = true
}

export function createPedestrian(seed: number, path = PEDESTRIAN_MODELS[Math.abs(seed) % PEDESTRIAN_MODELS.length]): THREE.Group {
  const person = new THREE.Group()
  person.name = 'pedestrian'
  if (!hasAsset(path)) return person
  const { root, animations } = instantiate(path)
  const source = animations.find((clip) => clip.name === 'walk')
    ?? animations.find((clip) => /walk/i.test(clip.name))
    ?? animations[0]
  if (source) {
    const mixer = new THREE.AnimationMixer(root)
    const clip = inPlaceWalk(source)
    const action = mixer.clipAction(clip)
    action.play()
    mixer.update((Math.abs(seed) % 17) * 0.08)
    person.userData.mixer = mixer
  }
  const size = measure(root).getSize(new THREE.Vector3())
  if (size.y > 2.2 || size.y < 1.45) scaleToHeight(root, 1.72)
  const box = measure(root)
  const center = box.getCenter(new THREE.Vector3())
  root.position.x -= center.x
  root.position.z -= center.z
  plantOnGround(root, 0)
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return
    obj.castShadow = false
    obj.receiveShadow = true
    obj.raycast = () => {}
  })
  person.add(root)
  return person
}

function inPlaceWalk(clip: THREE.AnimationClip): THREE.AnimationClip {
  const tracks = clip.tracks.filter((track) => {
    if (!track.name.endsWith('.position')) return true
    return !/(^|[._-])root([._-]|$)/i.test(track.name)
  })
  return new THREE.AnimationClip(`${clip.name}-inplace`, clip.duration, tracks)
}

export function createRoadWorker(): THREE.Group {
  const person = new THREE.Group()
  if (hasAsset('/models/real/road-worker.glb')) {
    const { root, animations } = instantiate('/models/real/road-worker.glb')
    const size = new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3())
    if (size.y > 2.3 || size.y < 1.4) scaleToHeight(root, 1.78)
    plantOnGround(root, 0)
    person.add(root)
    const mixer = new THREE.AnimationMixer(root)
    const idle = animations.find((clip) => clip.name === 'idle') ?? animations[0]
    if (idle) mixer.clipAction(idle).play()
    person.userData.mixer = mixer
    return person
  }
  return createPassenger(3)
}

export function createConstructionZone(width = 13): THREE.Group {
  const zone = new THREE.Group()
  const dirt = new THREE.Mesh(
    new THREE.PlaneGeometry(width + 5, 12),
    std(0x6b5a3e, { roughness: 0.96 }),
  )
  dirt.rotation.x = -Math.PI / 2
  dirt.position.y = 0.03
  dirt.raycast = () => {}
  zone.add(dirt)

  const barrierMat = stripeTexture()
  for (const z of [-1.5, 1.7]) {
    const barrier = new THREE.Mesh(new THREE.BoxGeometry(width, 1.05, 0.28), barrierMat)
    barrier.position.set(0, 0.62, z)
    zone.add(barrier)
    for (const x of [-width * 0.38, 0, width * 0.38]) {
      zone.add(mesh(new THREE.BoxGeometry(0.12, 0.7, 0.12), std(0x2b2b2b), x, 0.35, z))
    }
  }

  const sign = new THREE.Group()
  const pole = mesh(new THREE.CylinderGeometry(0.06, 0.07, 2.5, 8), std(0x4a4a4a, { metalness: 0.4 }), 0, 1.25, 0)
  const board = new THREE.Mesh(
    new THREE.PlaneGeometry(1.85, 1.85),
    new THREE.MeshStandardMaterial({
      map: roadWorkTexture(),
      roughness: 0.55,
      side: THREE.DoubleSide,
      transparent: true,
      alphaTest: 0.35,
    }),
  )
  board.position.set(0, 2.2, 0.05)
  board.rotation.y = Math.PI
  sign.add(pole, board)
  sign.position.set(width * 0.46, 0, -4.1)
  zone.add(sign)

  const closed = new THREE.Mesh(
    new THREE.PlaneGeometry(2.6, 0.72),
    new THREE.MeshStandardMaterial({ map: roadClosedTexture(), roughness: 0.5, side: THREE.DoubleSide }),
  )
  closed.position.set(0, 1.58, -1.68)
  closed.rotation.y = Math.PI
  zone.add(closed)

  for (const [x, z] of [
    [-width * 0.42, -3.2],
    [-width * 0.18, -3.5],
    [width * 0.16, -3.4],
    [width * 0.4, -3.1],
    [-width * 0.3, 2.9],
    [width * 0.28, 3.0],
  ] as const) {
    zone.add(createCone(x, z))
  }

  zone.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true
      obj.receiveShadow = true
    }
  })
  return zone
}

export function createEdgeBarrier(length = 16): THREE.Group {
  const fence = new THREE.Group()
  const barrier = new THREE.Mesh(new THREE.BoxGeometry(length, 1.0, 0.24), stripeTexture())
  barrier.position.y = 0.58
  fence.add(barrier)
  for (const x of [-length * 0.4, 0, length * 0.4]) {
    fence.add(mesh(new THREE.BoxGeometry(0.12, 0.68, 0.12), std(0x2b2b2b), x, 0.34, 0))
  }
  fence.add(createCone(-length * 0.46, -0.7), createCone(length * 0.46, -0.7))
  fence.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true
      obj.receiveShadow = true
    }
  })
  return fence
}

function createCone(x: number, z: number): THREE.Group {
  const cone = new THREE.Group()
  const body = new THREE.Mesh(
    new THREE.ConeGeometry(0.22, 0.7, 10),
    std(0xf07818, { roughness: 0.55 }),
  )
  body.position.y = 0.4
  const stripe = new THREE.Mesh(
    new THREE.CylinderGeometry(0.13, 0.16, 0.1, 10),
    std(0xf2f2f2, { roughness: 0.45 }),
  )
  stripe.position.y = 0.38
  const base = mesh(new THREE.BoxGeometry(0.46, 0.06, 0.46), std(0x1a1a1a), 0, 0.03, 0)
  cone.add(body, stripe, base)
  cone.position.set(x, 0, z)
  return cone
}

function stripeTexture(): THREE.MeshStandardMaterial {
  const map = cachedTexture('barrier-stripe', 128, 64, (g, w, h) => {
    g.fillStyle = '#f0a202'
    g.fillRect(0, 0, w, h)
    g.fillStyle = '#f4f4f4'
    for (let x = -h; x < w + h; x += 28) {
      g.beginPath()
      g.moveTo(x, 0)
      g.lineTo(x + 14, 0)
      g.lineTo(x + 14 + h, h)
      g.lineTo(x + h, h)
      g.closePath()
      g.fill()
    }
  })
  return new THREE.MeshStandardMaterial({ map, roughness: 0.62, metalness: 0.08 })
}

function roadWorkTexture(): THREE.CanvasTexture {
  return cachedTexture('road-work', 256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h)
    g.fillStyle = '#f0a202'
    g.beginPath()
    g.moveTo(w / 2, 8)
    g.lineTo(w - 8, h / 2)
    g.lineTo(w / 2, h - 8)
    g.lineTo(8, h / 2)
    g.closePath()
    g.fill()
    g.strokeStyle = '#1a1a1a'
    g.lineWidth = 10
    g.stroke()
    g.fillStyle = '#1a1a1a'
    g.font = 'bold 34px sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText('ROAD', w / 2, h / 2 - 22)
    g.fillText('WORK', w / 2, h / 2 + 20)
  })
}

function roadClosedTexture(): THREE.CanvasTexture {
  return cachedTexture('road-closed', 256, 80, (g, w, h) => {
    g.fillStyle = '#f4f1e8'
    g.fillRect(0, 0, w, h)
    g.strokeStyle = '#c0392b'
    g.lineWidth = 8
    g.strokeRect(4, 4, w - 8, h - 8)
    g.fillStyle = '#1a1a1a'
    g.font = 'bold 28px sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText('CONSTRUCTION', w / 2, h / 2)
  })
}

export function createSkyDome(): THREE.Group {
  const sky = new THREE.Group()
  if (!hasAsset(SKY_MODEL)) return sky
  const { root } = instantiate(SKY_MODEL)
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return
    obj.castShadow = false
    obj.receiveShadow = false
    obj.frustumCulled = false
    obj.renderOrder = -10
    const source = Array.isArray(obj.material) ? obj.material[0] : obj.material
    const std = source as THREE.MeshStandardMaterial
    const map = std.emissiveMap ?? std.map ?? null
    if (map) {
      map.colorSpace = THREE.SRGBColorSpace
      map.anisotropy = 1
    }
    obj.material = new THREE.MeshBasicMaterial({
      map,
      color: map ? 0xffffff : 0x7eb6e8,
      side: THREE.DoubleSide,
      fog: false,
      depthWrite: false,
      toneMapped: false,
    })
  })
  sky.add(root)
  sky.updateMatrixWorld(true)
  const size = new THREE.Box3().setFromObject(sky).getSize(new THREE.Vector3())
  const radius = Math.max(size.x, size.y, size.z) * 0.5
  sky.scale.multiplyScalar(SKY_RADIUS / Math.max(radius, 0.001))
  return sky
}

export function createMapleForest(
  spots: [number, number][],
  heightAt: (x: number, z: number) => number,
  simple = false,
): THREE.Group {
  const forest = new THREE.Group()
  forest.name = 'maple-forest'
  if (!spots.length) return forest
  const dummy = new THREE.Object3D()
  if (simple) {
    const trunk = new THREE.CylinderGeometry(0.18, 0.28, 2.5, 5)
    trunk.translate(0, 1.25, 0)
    const crown = new THREE.IcosahedronGeometry(1.7, 0)
    crown.translate(0, 3.3, 0)
    forest.add(placeMapleInstances(trunk, new THREE.MeshLambertMaterial({ color: 0x6a4a32 }), spots, heightAt, dummy, false))
    forest.add(placeMapleInstances(crown, new THREE.MeshLambertMaterial({ color: 0x3f8a3a }), spots, heightAt, dummy, false))
    return forest
  }
  if (!hasAsset(MAPLE_TREE)) return forest
  if (!mapleBake) mapleBake = bakeMapleTree()
  if (mapleBake.bark) forest.add(placeMapleInstances(mapleBake.bark, mapleBake.barkMaterial, spots, heightAt, dummy, true))
  if (mapleBake.leaves) forest.add(placeMapleInstances(mapleBake.leaves, mapleBake.leafMaterial, spots, heightAt, dummy, false))
  return forest
}

function placeMapleInstances(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  spots: [number, number][],
  heightAt: (x: number, z: number) => number,
  dummy: THREE.Object3D,
  receiveShadow: boolean,
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, spots.length)
  mesh.castShadow = false
  mesh.receiveShadow = receiveShadow
  mesh.frustumCulled = true
  mesh.raycast = () => {}
  spots.forEach(([x, z], i) => {
    const seed = i + 3
    dummy.position.set(x, heightAt(x, z), z)
    dummy.rotation.set(0, (Math.abs(seed) * 0.91) % (Math.PI * 2), 0)
    dummy.scale.setScalar(0.9 + (Math.abs(seed) % 5) * 0.035)
    dummy.updateMatrix()
    mesh.setMatrixAt(i, dummy.matrix)
  })
  mesh.instanceMatrix.needsUpdate = true
  mesh.computeBoundingSphere()
  return mesh
}

function bakeMapleTree(): MapleBake {
  const barkMaterial = new THREE.MeshStandardMaterial({ color: 0x6a4a32, roughness: 0.9 })
  const leafMaterial = new THREE.MeshStandardMaterial({
    color: 0x3f8a3a,
    roughness: 0.78,
    side: THREE.DoubleSide,
    alphaTest: 0.38,
  })
  const empty: MapleBake = { bark: null, leaves: null, barkMaterial, leafMaterial }
  if (!hasAsset(MAPLE_TREE)) return empty

  const { root } = instantiate(MAPLE_TREE)
  root.updateMatrixWorld(true)
  const barkParts: THREE.BufferGeometry[] = []
  const leafParts: THREE.BufferGeometry[] = []
  let barkSource: THREE.Material | null = null
  let leafSource: THREE.Material | null = null

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || Array.isArray(obj.material)) return
    const name = obj.material.name
    if (name === 'Groundcover_Wood_Mix' || name === 'grass') return
    const geometry = compactMapleGeometry(obj.geometry)
    geometry.applyMatrix4(obj.matrixWorld)
    if (name === 'sugar_maple_leaf') {
      leafParts.push(geometry)
      leafSource ??= obj.material
    } else {
      barkParts.push(geometry)
      barkSource ??= obj.material
    }
  })

  const tree = new THREE.Group()
  const bark = mergeMapleParts(barkParts)
  const leaves = mergeMapleParts(leafParts)
  if (bark) tree.add(new THREE.Mesh(bark, barkMaterial))
  if (leaves) tree.add(new THREE.Mesh(leaves, leafMaterial))
  tree.updateMatrixWorld(true)
  let box = new THREE.Box3().setFromObject(tree)
  let size = box.getSize(new THREE.Vector3())
  if (size.z > size.y * 1.4) {
    tree.rotation.x = -Math.PI / 2
    tree.updateMatrixWorld(true)
    box = new THREE.Box3().setFromObject(tree)
    size = box.getSize(new THREE.Vector3())
  }
  const height = Math.max(size.y, 0.001)
  tree.scale.multiplyScalar(11.2 / height)
  plantOnGround(tree, 0)
  tree.updateMatrixWorld(true)

  return {
    bark: bark ? bakeMapleMesh(tree, bark) : null,
    leaves: leaves ? bakeMapleMesh(tree, leaves) : null,
    barkMaterial: prepareMapleMaterial(barkSource, false),
    leafMaterial: prepareMapleMaterial(leafSource, true),
  }
}

function bakeMapleMesh(tree: THREE.Group, geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const mesh = tree.children.find((child) => child instanceof THREE.Mesh && child.geometry === geometry)
  const baked = geometry.clone()
  if (mesh) baked.applyMatrix4(mesh.matrixWorld)
  baked.computeBoundingSphere()
  return baked
}

function compactMapleGeometry(source: THREE.BufferGeometry): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry()
  const position = source.getAttribute('position')
  geometry.setAttribute('position', position.clone())
  const normal = source.getAttribute('normal')
  if (normal) geometry.setAttribute('normal', normal.clone())
  const uv = source.getAttribute('uv')
  if (uv) geometry.setAttribute('uv', uv.clone())
  if (source.index) geometry.setIndex(source.index.clone())
  if (!geometry.getAttribute('normal')) geometry.computeVertexNormals()
  if (!geometry.getAttribute('uv')) {
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(position.count * 2), 2))
  }
  return geometry.index ? geometry.toNonIndexed() : geometry
}

function mergeMapleParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (!parts.length) return null
  if (parts.length === 1) return parts[0]
  return mergeGeometries(parts, false)
}

function prepareMapleMaterial(source: THREE.Material | null, leaf: boolean): THREE.Material {
  const material =
    source instanceof THREE.MeshStandardMaterial
      ? source.clone()
      : new THREE.MeshStandardMaterial({ color: leaf ? 0x3f8a3a : 0x6a4a32, roughness: 0.86 })
  material.side = leaf ? THREE.DoubleSide : THREE.FrontSide
  material.transparent = false
  material.alphaTest = leaf ? 0.38 : 0
  material.depthWrite = true
  material.roughness = Math.max(material.roughness, leaf ? 0.72 : 0.84)
  material.metalness = 0
  return material
}

export function createStreetTree(seed: number): THREE.Group {
  const path = TREE_MODELS[Math.abs(seed) % TREE_MODELS.length]
  if (hasAsset(path)) {
    const tree = new THREE.Group()
    const { root } = instantiate(path)
    const size = new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3())
    if (size.y > 14) scaleToHeight(root, 11.4 + (Math.abs(seed) % 3) * 0.5)
    plantOnGround(root, 0)
    tree.add(root)
    return tree
  }
  const tree = new THREE.Group()
  seed = Math.abs(seed)
  const trunkH = 2.1 + (seed % 5) * 0.12
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.28, trunkH, 7),
    std(0x6a4224, { roughness: 0.9 }),
  )
  trunk.position.y = trunkH / 2
  tree.add(trunk)
  const greens = [0x2f9a3c, 0x24853a, 0x3cb44a, 0x1f7a34]
  const layers = 3
  for (let i = 0; i < layers; i++) {
    const leaf = new THREE.Mesh(
      new THREE.ConeGeometry(1.55 - i * 0.28, 1.55, 8),
      std(greens[(seed + i) % greens.length], { roughness: 0.78 }),
    )
    leaf.position.y = trunkH + 0.35 + i * 0.72
    leaf.rotation.y = i * 0.4
    tree.add(leaf)
  }
  tree.traverse((obj) => {
    if (obj instanceof THREE.Mesh) obj.castShadow = true
  })
  return tree
}

export function createPalm(seed: number): THREE.Group {
  const path = PALM_MODELS[Math.abs(seed) % PALM_MODELS.length]
  if (hasAsset(path)) {
    const palm = new THREE.Group()
    const { root } = instantiate(path)
    const size = new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3())
    if (size.y > 12) scaleToHeight(root, 10)
    plantOnGround(root, 0)
    palm.add(root)
    return palm
  }
  const palm = new THREE.Group()
  seed = Math.abs(seed)
  const trunkMat = std(0x8a5a32, { roughness: 0.88 })
  const lean = ((seed % 7) - 3) * 0.04
  for (let i = 0; i < 5; i++) {
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.16 - i * 0.012, 0.2 - i * 0.01, 0.72, 7), trunkMat)
    seg.position.set(lean * i * 1.4, 0.36 + i * 0.68, 0)
    seg.rotation.z = lean
    palm.add(seg)
  }
  const crownY = 3.55
  const frondMat = std(0x2f9a3a, { roughness: 0.7 })
  for (let i = 0; i < 8; i++) {
    const frond = new THREE.Mesh(new THREE.ConeGeometry(0.38, 2.3, 5), frondMat)
    const a = (i / 8) * Math.PI * 2
    frond.position.set(Math.cos(a) * 0.95, crownY - 0.05, Math.sin(a) * 0.95)
    frond.rotation.z = Math.PI / 2.15
    frond.rotation.y = -a
    palm.add(frond)
  }
  const nut = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), std(0x6b4420))
  nut.position.y = crownY - 0.2
  palm.add(nut)
  palm.traverse((obj) => {
    if (obj instanceof THREE.Mesh) obj.castShadow = true
  })
  return palm
}

export function createStreetLight(_seed: number): THREE.Group | null {
  const path = '/models/real/city-street-lamp.glb'
  if (!hasAsset(path)) return null
  const light = new THREE.Group()
  const { root } = instantiate(path)
  plantOnGround(root, 0)
  light.add(root)
  return light
}

export function createBusShelter(): THREE.Group | null {
  const path = '/models/real/glass-bus-shelter.glb'
  if (!hasAsset(path)) return null
  const shelter = new THREE.Group()
  const { root } = instantiate(path)
  plantOnGround(root, 0)
  shelter.add(root)
  return shelter
}

export function createBuilding(w: number, h: number, d: number, seed: number): THREE.Group {
  const path = BUILDING_MODELS[Math.abs(seed) % BUILDING_MODELS.length]
  if (hasAsset(path)) {
    const building = new THREE.Group()
    const { root } = instantiate(path)
    const size = new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3())
    const fit = 22 / Math.max(size.x, size.z, 0.001)
    if (fit < 1) root.scale.multiplyScalar(fit)
    plantOnGround(root, 0)
    building.add(root)
    return building
  }
  const building = new THREE.Group()
  const kind = seed % 4
  const facade = facadeTexture(kind, seed)
  const side = facadeTexture(kind, seed + 17)
  const mats = [
    new THREE.MeshStandardMaterial({ map: side, roughness: 0.78, metalness: 0.08 }),
    new THREE.MeshStandardMaterial({ map: side, roughness: 0.78, metalness: 0.08 }),
    std(0x4a4f57, { roughness: 0.9 }),
    std(0x2c3036, { roughness: 0.92 }),
    new THREE.MeshStandardMaterial({ map: facade, roughness: kind === 0 ? 0.35 : 0.74, metalness: kind === 0 ? 0.35 : 0.06 }),
    new THREE.MeshStandardMaterial({ map: facade, roughness: kind === 0 ? 0.35 : 0.74, metalness: kind === 0 ? 0.35 : 0.06 }),
  ]
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mats)
  body.castShadow = true
  body.receiveShadow = true
  building.add(body)

  const roof = mesh(new THREE.BoxGeometry(w + 0.35, 0.28, d + 0.35), std(0x3a3f46, { roughness: 0.85 }), 0, h / 2 + 0.1, 0)
  building.add(roof)

  const store = new THREE.Mesh(
    new THREE.BoxGeometry(w * 0.92, 1.5, 0.12),
    new THREE.MeshStandardMaterial({ map: storefrontTexture(seed), roughness: 0.45, metalness: 0.15 }),
  )
  store.position.set(0, -h / 2 + 0.85, d / 2 + 0.02)
  building.add(store)

  if (kind !== 0) {
    const awning = mesh(
      new THREE.BoxGeometry(w * 0.7, 0.08, 0.7),
      std(seed % 2 === 0 ? 0xc0392b : 0x1f6f4a, { roughness: 0.6 }),
      0,
      -h / 2 + 1.7,
      d / 2 + 0.32,
    )
    awning.rotation.x = 0.18
    building.add(awning)
  }

  if (h > 16) {
    const ac = mesh(new THREE.BoxGeometry(1.4, 0.7, 1.1), std(0x9aa3ad, { metalness: 0.4, roughness: 0.45 }), w * 0.18, h / 2 + 0.55, d * 0.1)
    building.add(ac)
  }
  if (h > 22 && seed % 2 === 0) {
    const tower = mesh(new THREE.CylinderGeometry(0.7, 0.85, 1.6, 10), std(0x8b5a3c, { roughness: 0.8 }), -w * 0.2, h / 2 + 1.05, -d * 0.12)
    const cap = mesh(new THREE.ConeGeometry(0.9, 0.45, 10), std(0x5c3b28), -w * 0.2, h / 2 + 2.05, -d * 0.12)
    building.add(tower, cap)
  }

  return building
}

function addFareMarkers(person: THREE.Group): void {
  const marker = new THREE.Mesh(
    new THREE.ConeGeometry(0.18, 0.32, 10),
    new THREE.MeshBasicMaterial({ color: 0x3dff6a }),
  )
  marker.name = 'marker'
  marker.position.y = 2.15
  marker.rotation.x = Math.PI
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.55, 0.07, 8, 22),
    new THREE.MeshBasicMaterial({ color: 0x3dff6a }),
  )
  ring.name = 'ring'
  ring.rotation.x = Math.PI / 2
  ring.position.y = 0.04
  person.add(marker, ring)
}

function mesh(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  x: number,
  y: number,
  z: number,
): THREE.Mesh {
  const m = new THREE.Mesh(geometry, material)
  m.position.set(x, y, z)
  return m
}

function checkerTexture(): THREE.CanvasTexture {
  return cachedTexture('checker', 128, 32, (g, w, h) => {
    for (let y = 0; y < h; y += 16) {
      for (let x = 0; x < w; x += 16) {
        g.fillStyle = ((x + y) / 16) % 2 === 0 ? '#111' : '#f4f4f4'
        g.fillRect(x, y, 16, 16)
      }
    }
  })
}

function taxiSignTexture(): THREE.CanvasTexture {
  return cachedTexture('taxi-sign', 128, 32, (g, w, h) => {
    g.fillStyle = '#111'
    g.fillRect(0, 0, w, h)
    g.fillStyle = '#ffd400'
    g.font = 'bold 22px sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText('TAXI', w / 2, h / 2 + 1)
  })
}

function facadeTexture(kind: number, seed: number): THREE.CanvasTexture {
  const key = `facade:${kind}:${seed % 8}`
  return cachedTexture(key, 256, 512, (g, w, h) => {
    const palettes = [
      ['#7f9eb8', '#e7f3fb', '#1c3348'],
      ['#c46a4a', '#f0c7a8', '#2a1b16'],
      ['#e2d3b4', '#f7efe2', '#243140'],
      ['#5f8f86', '#cfe6df', '#17222c'],
    ]
    const [base, trim, glass] = palettes[kind]
    g.fillStyle = base
    g.fillRect(0, 0, w, h)
    g.fillStyle = trim
    g.fillRect(0, 0, w, 18)
    g.fillRect(0, h - 70, w, 70)

    const cols = kind === 0 ? 6 : 4
    const rows = 10
    const marginX = 16
    const marginY = 28
    const gapX = 10
    const gapY = 12
    const cellW = (w - marginX * 2 - gapX * (cols - 1)) / cols
    const cellH = (h - 90 - marginY - gapY * (rows - 1)) / rows

    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const x = marginX + col * (cellW + gapX)
        const y = marginY + row * (cellH + gapY)
        const lit = ((seed * 13 + row * 7 + col * 3) % 5) !== 0
        g.fillStyle = '#0d141c'
        g.fillRect(x - 2, y - 2, cellW + 4, cellH + 4)
        g.fillStyle = lit ? (kind === 0 ? '#9fd4f2' : '#f2d48a') : glass
        g.fillRect(x, y, cellW, cellH)
        g.fillStyle = 'rgba(255,255,255,0.18)'
        g.fillRect(x, y, cellW, cellH * 0.28)
      }
    }
  })
}

function storefrontTexture(seed: number): THREE.CanvasTexture {
  return cachedTexture(`store:${seed % 6}`, 256, 64, (g, w, h) => {
    g.fillStyle = seed % 2 === 0 ? '#2b211c' : '#1d2a33'
    g.fillRect(0, 0, w, h)
    g.fillStyle = '#7ec8e3'
    g.fillRect(10, 10, 90, 44)
    g.fillRect(110, 10, 70, 44)
    g.fillStyle = '#3b2418'
    g.fillRect(196, 8, 46, 56)
    g.fillStyle = '#d4af37'
    g.fillRect(214, 34, 6, 6)
  })
}

function cachedTexture(
  key: string,
  width: number,
  height: number,
  draw: (g: CanvasRenderingContext2D, w: number, h: number) => void,
): THREE.CanvasTexture {
  const hit = textureCache.get(key)
  if (hit) return hit
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const g = canvas.getContext('2d')!
  draw(g, width, height)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  textureCache.set(key, tex)
  return tex
}
