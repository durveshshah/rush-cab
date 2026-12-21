import * as CANNON from 'cannon-es'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { instantiate, measure } from './assets'
import {
  CITY_HALF_X,
  CITY_HALF_Z,
  CITY_MODEL,
  CITY_SCALE,
  PICKUP_RADIUS,
  PLACE_NAMES,
  SPAWN_X,
  SPAWN_Z,
} from './constants'
import { createConstructionZone, createEdgeBarrier, createMapleForest, createPedestrian, createRoadWorker, createTrafficCar } from './models'
import {
  CROSS_LANES,
  CROSS_STREETS,
  INTERSECTIONS,
  MAIN_Z,
  ROAD_WIDTH,
  SIDEWALK_CENTER,
  SIDEWALK_WIDTH,
  collectCitySignals,
  createRoadNetwork,
  isSignalGlow,
  paintCitySignals,
  signalFor,
  type CityLamp,
} from './roads'
import { Terrain, TERRAIN_SIZE } from './terrain'

export type Spot = {
  position: THREE.Vector3
  name: string
}

export type Collider = {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

export type Pole = {
  x: number
  z: number
  radius: number
}

export type TrafficCar = {
  mesh: THREE.Object3D
  body: CANNON.Body
  axis: 'x' | 'z'
  dir: number
  lane: number
  speed: number
  cruise: number
  halfW: number
  halfL: number
  halfH: number
  offset: number
  avoid: number
  avoidSide: number
  recover: number
  yaw: number
  turn: number
  turnFromDir: number
  turnFromX: number
  turnFromZ: number
  turnFromYaw: number
  prevX: number
  prevZ: number
  homeX: number
  homeZ: number
  homeDir: number
}

export type TrafficBlocker = {
  x: number
  z: number
  yaw: number
  hw: number
  hl: number
}

const SKIP_COLLIDER = /^(BD_ConcreteBlock1|StreetLamp|StopLights)/i

type SidewalkLane = {
  axis: 'x' | 'z'
  fixed: number
  min: number
  max: number
}

type Pedestrian = {
  mesh: THREE.Group
  lane: SidewalkLane
  dir: 1 | -1
  speed: number
  along: number
  sway: number
  ground: number
}

export class City {
  readonly group = new THREE.Group()
  readonly terrain = new Terrain()
  readonly spots: Spot[] = []
  readonly traffic: THREE.Object3D[] = []
  readonly trafficCars: TrafficCar[] = []
  readonly colliders: Collider[] = []
  readonly poles: Pole[] = []
  readonly driveLimit = Math.max(CITY_HALF_X, CITY_HALF_Z) + 8
  readonly spawn = new THREE.Vector3(SPAWN_X, 0, SPAWN_Z)
  private workers: THREE.Object3D[] = []
  private pedestrians: Pedestrian[] = []
  private signalLamps: CityLamp[] = []
  private signalTime = 0
  private mobile: boolean

  constructor(scene: THREE.Scene, world: CANNON.World, mobile = false) {
    this.mobile = mobile
    this.addHeightfield(world)
    this.buildSurroundings()
    this.buildCityModel(world)
    this.buildRoadGraphics()
    this.buildSignals()
    this.buildConstruction(world)
    this.buildSpots()
    this.buildTrees(world)
    this.buildPedestrians()
    this.buildTraffic(world)
    this.buildBounds(world)
    scene.add(this.group)
  }

  resetTraffic(): void {
    this.signalTime = 0
    paintCitySignals(this.signalLamps, 0)
    for (const car of this.trafficCars) {
      car.dir = car.homeDir
      car.speed = car.cruise
      car.offset = 0
      car.avoid = 0
      car.avoidSide = 0
      car.recover = 0
      car.turn = 0
      car.yaw = this.travelYaw(car.axis, car.dir)
      car.prevX = car.homeX
      car.prevZ = car.homeZ
      car.mesh.position.set(car.homeX, 0.05, car.homeZ)
      car.mesh.rotation.y = car.yaw
      this.syncTrafficBody(car)
    }
  }

  update(dt: number, taxi?: TrafficBlocker): void {
    this.signalTime += dt
    paintCitySignals(this.signalLamps, this.signalTime)
    for (const car of this.trafficCars) {
      car.prevX = car.mesh.position.x
      car.prevZ = car.mesh.position.z
      car.recover = Math.max(0, car.recover - dt)
      if (car.turn > 0) {
        this.steerTurn(car, dt)
        continue
      }
      this.obeySignal(car, dt)
      this.followLeader(car, taxi)
      this.avoidHazards(car, dt, taxi)
      this.slowForTurn(car)
      this.driveCar(car, dt)
    }
    this.separateTraffic(taxi)
    for (const car of this.trafficCars) {
      if (car.turn <= 0) this.faceCar(car, dt)
      this.syncTrafficBody(car)
    }
    for (const worker of this.workers) {
      const mixer = worker.userData.mixer as THREE.AnimationMixer | undefined
      if (!mixer) continue
      if (this.mobile && taxi && Math.hypot(worker.position.x - taxi.x, worker.position.z - taxi.z) > 56) continue
      mixer.update(dt)
    }
    this.updatePedestrians(dt, taxi)
  }

  private addHeightfield(world: CANNON.World): void {
    const shape = new CANNON.Heightfield(this.terrain.heightMatrix(), {
      elementSize: this.terrain.elementSize,
    })
    const body = new CANNON.Body({ mass: 0 })
    body.addShape(shape)
    body.quaternion.setFromEuler(-Math.PI / 2, 0, 0)
    body.position.set(-TERRAIN_SIZE / 2, 0, TERRAIN_SIZE / 2)
    body.collisionFilterGroup = 1
    body.collisionFilterMask = -1
    world.addBody(body)
  }

  private buildCityModel(world: CANNON.World): void {
    const { root } = instantiate(CITY_MODEL)
    root.scale.setScalar(CITY_SCALE)
    root.updateMatrixWorld(true)

    const box = measure(root)
    const center = box.getCenter(new THREE.Vector3())
    root.position.x -= center.x
    root.position.z -= center.z
    root.updateMatrixWorld(true)

    const ground = root.getObjectByName('BD_ConcreteBlock1') ?? root
    const groundBox = measure(ground)
    root.position.y -= groundBox.max.y
    root.updateMatrixWorld(true)

    this.addBuildingColliders(root, world)
    this.addPoleColliders(root, world)
    const signals = collectCitySignals(root)
    this.signalLamps = signals.lamps
    const city = optimizeStaticScene(root)
    for (const mesh of signals.meshes) city.add(mesh)
    this.group.add(city)
    paintCitySignals(this.signalLamps, 0)
  }

  private addBuildingColliders(root: THREE.Object3D, world: CANNON.World): void {
    const pieces = cityPieces(root)
    for (const piece of pieces) {
      if (SKIP_COLLIDER.test(piece.name)) continue
      const box = measure(piece)
      const height = box.max.y - box.min.y
      if (height < 1.6) continue
      this.colliders.push({
        minX: box.min.x - 0.35,
        maxX: box.max.x + 0.35,
        minZ: box.min.z - 0.35,
        maxZ: box.max.z + 0.35,
      })
      const body = new CANNON.Body({ mass: 0 })
      body.addShape(
        new CANNON.Box(
          new CANNON.Vec3((box.max.x - box.min.x) / 2, height / 2, (box.max.z - box.min.z) / 2),
        ),
      )
      body.position.set((box.min.x + box.max.x) / 2, (box.min.y + box.max.y) / 2, (box.min.z + box.max.z) / 2)
      body.collisionFilterGroup = 4
      body.collisionFilterMask = 2
      world.addBody(body)
    }
  }

  private buildSpots(): void {
    const candidates: [number, number][] = []
    const south = MAIN_Z - SIDEWALK_CENTER
    const north = MAIN_Z + SIDEWALK_CENTER
    for (let x = -246; x <= 246; x += 12) {
      candidates.push([x, south], [x, north])
    }
    for (const street of CROSS_STREETS) {
      for (const side of [-1, 1] as const) {
        const x = street + side * SIDEWALK_CENTER
        for (let z = -96; z <= 96; z += 12) candidates.push([x, z])
      }
    }

    const place = (minGap: number): void => {
      this.spots.length = 0
      let nameIndex = 0
      for (const [x, z] of candidates) {
        if (!this.isFareSpot(x, z)) continue
        if (this.spots.some((spot) => Math.hypot(x - spot.position.x, z - spot.position.z) < minGap)) continue
        this.spots.push({
          position: new THREE.Vector3(x, 0, z),
          name: PLACE_NAMES[nameIndex % PLACE_NAMES.length],
        })
        nameIndex += 1
      }
    }

    place(16)
    if (this.spots.length < 12) place(10)
  }

  private isFareSpot(x: number, z: number): boolean {
    if (!this.onSidewalk(x, z)) return false
    if (!this.insideDriveArea(x, z)) return false
    if (this.blocked(x, z, 1.15)) return false
    const curb = this.curbApproach(x, z)
    if (!curb) return false
    if (!this.insideDriveArea(curb.x, curb.z)) return false
    if (this.blocked(curb.x, curb.z, 1.45)) return false
    return Math.hypot(curb.x - x, curb.z - z) <= PICKUP_RADIUS - 0.8
  }

  private insideDriveArea(x: number, z: number): boolean {
    return Math.abs(x) <= 268 && Math.abs(z) <= 106
  }

  private curbApproach(x: number, z: number): { x: number; z: number } | null {
    const roadHalf = ROAD_WIDTH / 2
    if (Math.abs(z - MAIN_Z) > roadHalf && Math.abs(z - MAIN_Z) < roadHalf + SIDEWALK_WIDTH) {
      const side = z >= MAIN_Z ? 1 : -1
      return { x, z: MAIN_Z + side * (roadHalf - 1.7) }
    }
    const street = CROSS_STREETS.find(
      (lane) => Math.abs(x - lane) > roadHalf && Math.abs(x - lane) < roadHalf + SIDEWALK_WIDTH,
    )
    if (street === undefined) return null
    const side = x >= street ? 1 : -1
    return { x: street + side * (roadHalf - 1.7), z }
  }

  private blocked(x: number, z: number, pad: number): boolean {
    return this.colliders.some(
      (box) => x > box.minX - pad && x < box.maxX + pad && z > box.minZ - pad && z < box.maxZ + pad,
    )
  }

  private onSidewalk(x: number, z: number): boolean {
    const roadHalf = ROAD_WIDTH / 2
    const walkOuter = roadHalf + SIDEWALK_WIDTH
    const cornerClear = roadHalf + 2.4
    const onMainWalk =
      Math.abs(z - MAIN_Z) > roadHalf + 0.4 &&
      Math.abs(z - MAIN_Z) < walkOuter - 0.2 &&
      CROSS_STREETS.every((street) => Math.abs(x - street) > cornerClear)
    const onCrossWalk = CROSS_STREETS.some(
      (street) =>
        Math.abs(x - street) > roadHalf + 0.4 &&
        Math.abs(x - street) < walkOuter - 0.2 &&
        Math.abs(z - MAIN_Z) > cornerClear,
    )
    return onMainWalk || onCrossWalk
  }

  private addPoleColliders(root: THREE.Object3D, world: CANNON.World): void {
    root.traverse((obj) => {
      if (!/^(StreetLamp|StopLight\d)/i.test(obj.name)) return
      const foot = poleFootprint(obj)
      if (!foot) return
      const radius = 0.28
      this.poles.push({ x: foot.x, z: foot.z, radius })
      this.colliders.push({
        minX: foot.x - radius,
        maxX: foot.x + radius,
        minZ: foot.z - radius,
        maxZ: foot.z + radius,
      })
      const body = new CANNON.Body({ mass: 0 })
      body.addShape(new CANNON.Box(new CANNON.Vec3(radius, 2.1, radius)))
      body.position.set(foot.x, 2.1, foot.z)
      body.collisionFilterGroup = 4
      body.collisionFilterMask = 2
      world.addBody(body)
    })
  }

  private buildTraffic(world: CANNON.World): void {
    const lanes: { axis: 'x' | 'z'; lane: number; dir: number; start: number }[] = [
      { axis: 'x', lane: 36, dir: 1, start: -180 },
      { axis: 'x', lane: 36, dir: -1, start: 150 },
      { axis: 'x', lane: 36, dir: 1, start: -70 },
      { axis: 'x', lane: 36, dir: -1, start: 118 },
      { axis: 'z', lane: 0, dir: 1, start: -70 },
      { axis: 'z', lane: -36, dir: -1, start: 20 },
      { axis: 'z', lane: -108, dir: 1, start: -50 },
      { axis: 'z', lane: 108, dir: -1, start: 10 },
    ]
    lanes.forEach((lane, i) => {
      const mesh = createTrafficCar(0xffffff, i)
      mesh.rotation.y = 0
      mesh.updateMatrixWorld(true)
      const size = measure(mesh).getSize(new THREE.Vector3())
      const halfW = Math.max(0.82, size.x * 0.48)
      const halfL = Math.max(1.9, size.z * 0.48)
      const halfH = Math.max(0.7, size.y * 0.46)
      if (lane.axis === 'x') {
        mesh.position.set(lane.start, 0.05, lane.lane + (lane.dir > 0 ? 1.7 : -1.7))
        mesh.rotation.y = lane.dir > 0 ? Math.PI / 2 : -Math.PI / 2
      } else {
        mesh.position.set(lane.lane + (lane.dir > 0 ? -1.7 : 1.7), 0.05, lane.start)
        mesh.rotation.y = lane.dir > 0 ? 0 : Math.PI
      }
      const body = new CANNON.Body({ mass: 0, type: CANNON.Body.KINEMATIC })
      body.addShape(new CANNON.Box(new CANNON.Vec3(halfW, halfH, halfL)))
      body.collisionFilterGroup = 4
      body.collisionFilterMask = 2
      world.addBody(body)
      const car: TrafficCar = {
        mesh,
        body,
        axis: lane.axis,
        dir: lane.dir,
        lane: lane.lane,
        speed: 9 + (i % 4) * 1.6,
        cruise: 9 + (i % 4) * 1.6,
        halfW,
        halfL,
        halfH,
        offset: 0,
        avoid: 0,
        avoidSide: 0,
        recover: 0,
        yaw: mesh.rotation.y,
        turn: 0,
        turnFromDir: lane.dir,
        turnFromX: mesh.position.x,
        turnFromZ: mesh.position.z,
        turnFromYaw: mesh.rotation.y,
        prevX: mesh.position.x,
        prevZ: mesh.position.z,
        homeX: mesh.position.x,
        homeZ: mesh.position.z,
        homeDir: lane.dir,
      }
      this.syncTrafficBody(car)
      this.group.add(mesh)
      this.traffic.push(mesh)
      this.trafficCars.push(car)
    })
  }

  private buildRoadGraphics(): void {
    this.group.add(createRoadNetwork())
  }

  private buildSignals(): void {
    paintCitySignals(this.signalLamps, 0)
  }

  private obeySignal(car: TrafficCar, dt: number): void {
    const light = signalFor(car.axis, this.signalTime)
    let target = car.cruise
    const stop = this.nextStop(car)
    if (stop && light !== 'green') {
      const mustStop = light === 'red' || stop.dist > 6
      if (mustStop) {
        if (stop.dist < 2.2) target = 0
        else if (stop.dist < 22) target = car.cruise * Math.max(0, (stop.dist - 2.2) / 20)
      }
    }
    car.speed += (target - car.speed) * Math.min(1, 5 * dt)
    if (car.speed < 0.05) car.speed = 0
  }

  private followLeader(car: TrafficCar, taxi?: TrafficBlocker): void {
    for (const other of this.trafficCars) {
      if (other === car || other.axis !== car.axis || other.dir !== car.dir) continue
      const gap =
        car.axis === 'x'
          ? (other.mesh.position.x - car.mesh.position.x) * car.dir
          : (other.mesh.position.z - car.mesh.position.z) * car.dir
      if (gap <= 0 || gap > 14) continue
      const laneGap =
        car.axis === 'x'
          ? Math.abs(other.mesh.position.z - car.mesh.position.z)
          : Math.abs(other.mesh.position.x - car.mesh.position.x)
      if (laneGap > 2.4) continue
      if (gap < 7.5) car.speed = Math.min(car.speed, Math.max(0, other.speed - 0.4))
    }
    if (!taxi) return
    const along = this.alongGap(car, taxi.x, taxi.z)
    const lat = this.lateralGap(car, taxi.x, taxi.z)
    if (along > 0.4 && along < 12 && Math.abs(lat) < 2.3) {
      car.speed = Math.min(car.speed, Math.max(0, (along - 3.4) * 2.2))
    }
  }

  private avoidHazards(car: TrafficCar, dt: number, taxi?: TrafficBlocker): void {
    let threatAlong = Infinity
    let threatLat = 0
    const consider = (x: number, z: number, radius: number): void => {
      const along = this.alongGap(car, x, z)
      const lat = this.lateralGap(car, x, z)
      if (along < -1.5 || along > 18) return
      if (Math.abs(lat) > car.halfW + radius + 0.55) return
      if (along < threatAlong) {
        threatAlong = along
        threatLat = lat
      }
    }
    if (taxi) consider(taxi.x, taxi.z, Math.max(taxi.hw, taxi.hl * 0.45))
    for (const other of this.trafficCars) {
      if (other === car) continue
      consider(other.mesh.position.x, other.mesh.position.z, Math.max(other.halfW, other.halfL * 0.42))
    }

    let targetAvoid = 0
    if (threatAlong < 18) {
      if (car.avoidSide === 0) car.avoidSide = threatLat >= 0 ? -1 : 1
      targetAvoid = car.avoidSide * (car.recover > 0 ? 2.8 : 2.35)
      if (threatAlong < 7.5 && Math.abs(threatLat) < 1.7) {
        car.speed = Math.min(car.speed, Math.max(0.6, threatAlong * 1.15))
      }
    } else if (car.recover <= 0) {
      car.avoidSide = 0
    }

    car.avoid += (targetAvoid - car.avoid) * Math.min(1, 3.2 * dt)
    if (targetAvoid === 0 && Math.abs(car.avoid) < 0.04) car.avoid = 0

    car.offset += (car.avoid - car.offset) * Math.min(1, 3.4 * dt)
    car.offset = THREE.MathUtils.clamp(car.offset, -2.7, 2.7)
  }

  private slowForTurn(car: TrafficCar): void {
    const end = car.axis === 'x' ? (car.dir > 0 ? 246 : -246) : car.dir > 0 ? 94 : -94
    const pos = car.axis === 'x' ? car.mesh.position.x : car.mesh.position.z
    const dist = (end - pos) * car.dir
    if (dist < 18) car.speed = Math.min(car.speed, Math.max(1.4, (car.cruise * Math.max(0, dist)) / 18))
  }

  private driveCar(car: TrafficCar, dt: number): void {
    if (car.axis === 'x') {
      car.mesh.position.x += car.dir * car.speed * dt
      car.mesh.position.z = car.lane + (car.dir > 0 ? 1.7 : -1.7) + car.offset
      if ((car.dir > 0 && car.mesh.position.x >= 246) || (car.dir < 0 && car.mesh.position.x <= -246)) {
        this.beginTurn(car)
      }
    } else {
      car.mesh.position.z += car.dir * car.speed * dt
      car.mesh.position.x = car.lane + (car.dir > 0 ? -1.7 : 1.7) + car.offset
      if ((car.dir > 0 && car.mesh.position.z >= 94) || (car.dir < 0 && car.mesh.position.z <= -94)) {
        this.beginTurn(car)
      }
    }
    car.mesh.position.y = 0.05
  }

  private beginTurn(car: TrafficCar): void {
    car.turn = 0.001
    car.speed = 0
    car.avoid = 0
    car.avoidSide = 0
    car.offset = 0
    car.turnFromDir = car.dir
    car.turnFromX = car.mesh.position.x
    car.turnFromZ = car.mesh.position.z
    car.turnFromYaw = car.yaw
  }

  private steerTurn(car: TrafficCar, dt: number): void {
    car.turn = Math.min(1, car.turn + dt / 1.25)
    const ease = car.turn * car.turn * (3 - 2 * car.turn)
    const fromDir = car.turnFromDir
    const toDir = -fromDir
    if (car.axis === 'x') {
      const fromZ = car.lane + (fromDir > 0 ? 1.7 : -1.7)
      const toZ = car.lane + (toDir > 0 ? 1.7 : -1.7)
      car.mesh.position.x = car.turnFromX + Math.sin(Math.PI * ease) * 3.4 * fromDir
      car.mesh.position.z = fromZ + (toZ - fromZ) * ease
    } else {
      const fromX = car.lane + (fromDir > 0 ? -1.7 : 1.7)
      const toX = car.lane + (toDir > 0 ? -1.7 : 1.7)
      car.mesh.position.z = car.turnFromZ + Math.sin(Math.PI * ease) * 3.4 * fromDir
      car.mesh.position.x = fromX + (toX - fromX) * ease
    }
    car.mesh.position.y = 0.05
    const turnSign = car.axis === 'x' ? -fromDir : fromDir
    car.yaw = wrapAngle(this.travelYaw(car.axis, fromDir) + Math.PI * ease * turnSign)
    car.mesh.rotation.y = car.yaw
    if (car.turn >= 1) {
      car.dir = toDir
      car.turn = 0
      car.yaw = this.travelYaw(car.axis, car.dir)
      car.mesh.rotation.y = car.yaw
      car.speed = car.cruise * 0.45
    }
  }

  private faceCar(car: TrafficCar, dt: number): void {
    const travel = this.travelYaw(car.axis, car.dir)
    let desired = travel
    const dx = car.mesh.position.x - car.prevX
    const dz = car.mesh.position.z - car.prevZ
    if (car.speed > 0.8 && Math.hypot(dx, dz) > 0.012) {
      desired = travel + THREE.MathUtils.clamp(wrapAngle(Math.atan2(dx, dz) - travel), -0.42, 0.42)
    }
    const maxStep = 2.1 * dt
    car.yaw = wrapAngle(car.yaw + THREE.MathUtils.clamp(wrapAngle(desired - car.yaw), -maxStep, maxStep))
    car.mesh.rotation.y = car.yaw
  }

  private travelYaw(axis: 'x' | 'z', dir: number): number {
    if (axis === 'x') return dir > 0 ? Math.PI / 2 : -Math.PI / 2
    return dir > 0 ? 0 : Math.PI
  }

  private separateTraffic(taxi?: TrafficBlocker): void {
    for (let i = 0; i < this.trafficCars.length; i += 1) {
      const a = this.trafficCars[i]
      for (let j = i + 1; j < this.trafficCars.length; j += 1) {
        const b = this.trafficCars[j]
        if (a.turn > 0 || b.turn > 0) continue
        const hit = overlapBoxes(carBox(a), carBox(b))
        if (!hit) continue
        a.mesh.position.x += hit.nx * (hit.depth * 0.52 + 0.04)
        a.mesh.position.z += hit.nz * (hit.depth * 0.52 + 0.04)
        b.mesh.position.x -= hit.nx * (hit.depth * 0.52 + 0.04)
        b.mesh.position.z -= hit.nz * (hit.depth * 0.52 + 0.04)
        this.syncOffset(a)
        this.syncOffset(b)
        a.speed *= 0.45
        b.speed *= 0.45
        a.recover = Math.max(a.recover, 1.4)
        b.recover = Math.max(b.recover, 1.4)
      }
      if (a.turn > 0) continue
      if (!taxi) continue
      const hit = overlapBoxes(carBox(a), taxi)
      if (!hit) continue
      a.mesh.position.x -= hit.nx * (hit.depth + 0.06)
      a.mesh.position.z -= hit.nz * (hit.depth + 0.06)
      this.syncOffset(a)
      a.speed *= 0.35
      a.recover = Math.max(a.recover, 1.6)
    }
  }

  private alongGap(car: TrafficCar, x: number, z: number): number {
    return car.axis === 'x' ? (x - car.mesh.position.x) * car.dir : (z - car.mesh.position.z) * car.dir
  }

  private lateralGap(car: TrafficCar, x: number, z: number): number {
    return car.axis === 'x' ? z - car.mesh.position.z : x - car.mesh.position.x
  }

  private syncOffset(car: TrafficCar): void {
    if (car.axis === 'x') {
      car.offset = car.mesh.position.z - (car.lane + (car.dir > 0 ? 1.7 : -1.7))
    } else {
      car.offset = car.mesh.position.x - (car.lane + (car.dir > 0 ? -1.7 : 1.7))
    }
    car.offset = THREE.MathUtils.clamp(car.offset, -2.7, 2.7)
    if (car.axis === 'x') car.mesh.position.z = car.lane + (car.dir > 0 ? 1.7 : -1.7) + car.offset
    else car.mesh.position.x = car.lane + (car.dir > 0 ? -1.7 : 1.7) + car.offset
  }

  private nextStop(car: TrafficCar): { dist: number } | null {
    let best = Infinity
    for (const cross of INTERSECTIONS) {
      if (car.axis === 'x') {
        if (Math.abs(car.mesh.position.z - cross.z) > 9) continue
        const stop = cross.x - car.dir * 9.1
        const dist = (stop - car.mesh.position.x) * car.dir
        if (dist > 0 && dist < best) best = dist
      } else {
        if (Math.abs(car.mesh.position.x - cross.x) > 9) continue
        const stop = cross.z - car.dir * 9.1
        const dist = (stop - car.mesh.position.z) * car.dir
        if (dist > 0 && dist < best) best = dist
      }
    }
    return Number.isFinite(best) ? { dist: best } : null
  }

  bumpTraffic(car: TrafficCar, nx: number, nz: number, depth = 0.4): void {
    if (car.turn > 0) return
    car.mesh.position.x -= nx * (depth + 0.08)
    car.mesh.position.z -= nz * (depth + 0.08)
    this.syncOffset(car)
    car.speed *= 0.28
    car.recover = 1.8
    const lat = car.axis === 'x' ? -nz : -nx
    car.avoid = (lat >= 0 ? 1 : -1) * 2.6
    this.syncTrafficBody(car)
  }

  private syncTrafficBody(car: TrafficCar): void {
    car.body.position.set(car.mesh.position.x, car.halfH, car.mesh.position.z)
    car.body.quaternion.setFromEuler(0, car.mesh.rotation.y, 0)
    const vx = car.axis === 'x' ? car.dir * car.speed : 0
    const vz = car.axis === 'z' ? car.dir * car.speed : 0
    car.body.velocity.set(vx, 0, vz)
    car.body.aabbNeedsUpdate = true
  }

  private buildTrees(world: CANNON.World): void {
    const spots = this.treeSpots()
    this.group.add(createMapleForest(spots, (x, z) => this.terrain.heightAt(x, z)))
    spots.forEach(([x, z]) => {
      const ground = this.terrain.heightAt(x, z)
      const radius = 0.46
      this.poles.push({ x, z, radius })
      this.colliders.push({
        minX: x - radius,
        maxX: x + radius,
        minZ: z - radius,
        maxZ: z + radius,
      })
      const body = new CANNON.Body({ mass: 0 })
      body.addShape(new CANNON.Box(new CANNON.Vec3(radius, 2.4, radius)))
      body.position.set(x, ground + 2.4, z)
      body.collisionFilterGroup = 4
      body.collisionFilterMask = 2
      world.addBody(body)
    })
  }

  private buildPedestrians(): void {
    const lanes = this.sidewalkLanes()
    if (!lanes.length) return
    const crowd: { path: string; count: number }[] = this.mobile
      ? [
          { path: '/models/pedestrians/nathan_animated_003_-_walking_3d_man.glb', count: 4 },
          { path: '/models/real/casual-walker.glb', count: 3 },
          { path: '/models/real/dog-walker.glb', count: 2 },
          { path: '/models/real/hiker.glb', count: 2 },
        ]
      : [
          { path: '/models/pedestrians/nathan_animated_003_-_walking_3d_man.glb', count: 8 },
          { path: '/models/real/casual-walker.glb', count: 6 },
          { path: '/models/real/dog-walker.glb', count: 4 },
          { path: '/models/real/hiker.glb', count: 4 },
        ]
    const nearby = lanes.filter((lane) => {
      const mid = (lane.min + lane.max) / 2
      const x = lane.axis === 'x' ? mid : lane.fixed
      const z = lane.axis === 'z' ? mid : lane.fixed
      return Math.hypot(x - 10, z - 36) < 55
    })
    let seed = 1
    for (const group of crowd) {
      for (let i = 0; i < group.count; i++) {
        const pool = i < 2 && nearby.length ? nearby : lanes
        const lane = pool[Math.floor(Math.random() * pool.length)]
        const mesh = createPedestrian(seed, group.path)
        const person: Pedestrian = {
          mesh,
          lane,
          dir: Math.random() < 0.5 ? 1 : -1,
          speed: Math.random() < 0.22 ? 2.15 + Math.random() * 0.45 : 1.12 + Math.random() * 0.48,
          along: lane.min + Math.random() * (lane.max - lane.min),
          sway: (Math.random() - 0.5) * 0.9,
          ground: 0,
        }
        this.placePedestrian(person)
        this.group.add(mesh)
        this.pedestrians.push(person)
        seed += 1
      }
    }
  }

  private sidewalkLanes(): SidewalkLane[] {
    const lanes: SidewalkLane[] = []
    const add = (lane: SidewalkLane) => {
      if (lane.max - lane.min < 10) return
      lanes.push(lane)
    }
    const edges = [-258, ...CROSS_STREETS, 258].sort((a, b) => a - b)
    for (const side of [-1, 1]) {
      const z = MAIN_Z + side * SIDEWALK_CENTER
      for (let i = 0; i < edges.length - 1; i++) {
        add({ axis: 'x', fixed: z, min: edges[i] + 12, max: edges[i + 1] - 12 })
      }
    }
    for (const street of CROSS_STREETS) {
      for (const side of [-1, 1]) {
        const x = street + side * SIDEWALK_CENTER
        add({ axis: 'z', fixed: x, min: -100, max: MAIN_Z - 14 })
        add({ axis: 'z', fixed: x, min: MAIN_Z + 14, max: 100 })
      }
    }
    return lanes.filter((lane) => this.laneOnSidewalk(lane))
  }

  private laneOnSidewalk(lane: SidewalkLane): boolean {
    const mid = (lane.min + lane.max) / 2
    const x = lane.axis === 'x' ? mid : lane.fixed
    const z = lane.axis === 'z' ? mid : lane.fixed
    return this.onSidewalk(x, z)
  }

  private updatePedestrians(dt: number, taxi?: TrafficBlocker): void {
    for (const person of this.pedestrians) {
      person.along += person.dir * person.speed * dt
      if (person.along > person.lane.max) {
        person.along = person.lane.max
        person.dir = -1
      } else if (person.along < person.lane.min) {
        person.along = person.lane.min
        person.dir = 1
      }
      this.placePedestrian(person)
      const mixer = person.mesh.userData.mixer as THREE.AnimationMixer | undefined
      if (!mixer) continue
      if (this.mobile && taxi && Math.hypot(person.mesh.position.x - taxi.x, person.mesh.position.z - taxi.z) > 48) continue
      mixer.update(dt * (person.speed / 1.35))
    }
  }

  private placePedestrian(person: Pedestrian): void {
    const x = person.lane.axis === 'x' ? person.along : person.lane.fixed + person.sway
    const z = person.lane.axis === 'z' ? person.along : person.lane.fixed + person.sway
    person.ground = this.terrain.heightAt(x, z)
    person.mesh.position.set(x, person.ground, z)
    const yaw = person.lane.axis === 'x'
      ? (person.dir > 0 ? Math.PI / 2 : -Math.PI / 2)
      : (person.dir > 0 ? 0 : Math.PI)
    person.mesh.rotation.y = yaw + ((person.mesh.userData.yawOffset as number | undefined) ?? 0)
  }

  private treeSpots(): [number, number][] {
    const spots: [number, number][] = []
    const curb = ROAD_WIDTH / 2 + SIDEWALK_WIDTH + 1.35
    const add = (x: number, z: number) => {
      if (!this.canPlantTree(x, z)) return
      if (spots.some(([px, pz]) => (px - x) ** 2 + (pz - z) ** 2 < 64)) return
      spots.push([x, z])
    }

    for (let x = -248; x <= 248; x += 18) {
      add(x, MAIN_Z + curb)
      add(x, MAIN_Z - curb)
    }
    for (const street of CROSS_STREETS) {
      for (let z = -98; z <= 98; z += 18) {
        add(street + curb, z)
        add(street - curb, z)
      }
    }
    for (let x = -250; x <= 250; x += 22) {
      add(x, 108)
      add(x, -108)
    }
    for (let z = -90; z <= 90; z += 22) {
      add(258, z)
      add(-258, z)
    }
    return spots
  }

  private canPlantTree(x: number, z: number): boolean {
    if (Math.abs(x) > CITY_HALF_X - 8 || Math.abs(z) > CITY_HALF_Z - 4) return false
    const roadHalf = ROAD_WIDTH / 2 + 0.8
    if (Math.abs(z - MAIN_Z) < roadHalf) return false
    if (CROSS_STREETS.some((street) => Math.abs(x - street) < roadHalf)) return false
    if (Math.hypot(x - SPAWN_X, z - SPAWN_Z) < 16) return false
    if (this.spots.some((spot) => Math.hypot(x - spot.position.x, z - spot.position.z) < 5.5)) return false
    const construction: [number, number][] = [
      [268, 36],
      [-268, 36],
      [0, 108],
      [0, -108],
      [-36, 108],
      [-36, -108],
      [-108, 108],
      [-108, -108],
      [108, 108],
      [108, -108],
    ]
    if (construction.some(([cx, cz]) => Math.hypot(x - cx, z - cz) < 14)) return false
    return this.colliders.every(
      (box) => x < box.minX - 1.8 || x > box.maxX + 1.8 || z < box.minZ - 1.8 || z > box.maxZ + 1.8,
    )
  }

  private buildSurroundings(): void {
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(980, 980),
      new THREE.MeshStandardMaterial({ color: 0x8b8680, roughness: 0.97, metalness: 0.02 }),
    )
    ground.rotation.x = -Math.PI / 2
    ground.position.y = -0.08
    ground.receiveShadow = true
    ground.raycast = () => {}
    this.group.add(ground)

    const apronMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(CITY_HALF_X * 2 + 86, CITY_HALF_Z * 2 + 86),
      new THREE.MeshStandardMaterial({ color: 0x6f675c, roughness: 0.98, metalness: 0.01 }),
    )
    apronMesh.rotation.x = -Math.PI / 2
    apronMesh.position.y = -0.04
    apronMesh.receiveShadow = true
    apronMesh.raycast = () => {}
    this.group.add(apronMesh)
  }

  private buildConstruction(world: CANNON.World): void {
    const sites: { x: number; z: number; yaw: number; width: number }[] = [
      { x: 268, z: 36, yaw: Math.PI / 2, width: 14 },
      { x: -268, z: 36, yaw: -Math.PI / 2, width: 14 },
      { x: 0, z: 108, yaw: 0, width: 13 },
      { x: 0, z: -108, yaw: Math.PI, width: 13 },
      { x: -36, z: 108, yaw: 0, width: 13 },
      { x: -36, z: -108, yaw: Math.PI, width: 13 },
      { x: -108, z: 108, yaw: 0, width: 14 },
      { x: -108, z: -108, yaw: Math.PI, width: 14 },
      { x: 108, z: 108, yaw: 0, width: 14 },
      { x: 108, z: -108, yaw: Math.PI, width: 14 },
    ]
    for (const site of sites) {
      const zone = createConstructionZone(site.width)
      zone.position.set(site.x, 0, site.z)
      zone.rotation.y = site.yaw
      this.group.add(zone)
      const worker = createRoadWorker()
      worker.position.set(site.x, 0, site.z)
      worker.rotation.y = site.yaw + 0.6
      worker.translateX(site.width * 0.28)
      worker.translateZ(-2.2)
      this.group.add(worker)
      this.workers.push(worker)
      this.addStaticBox(world, zone)
    }

    const skipX = CROSS_LANES
    for (let x = -250; x <= 250; x += 22) {
      if (skipX.some((lane) => Math.abs(x - lane) < 12)) continue
      this.placeEdgeBarrier(world, x, 112, 0)
      this.placeEdgeBarrier(world, x, -112, Math.PI)
    }
    for (let z = -96; z <= 96; z += 22) {
      if (Math.abs(z - 36) < 12) continue
      this.placeEdgeBarrier(world, 274, z, Math.PI / 2)
      this.placeEdgeBarrier(world, -274, z, -Math.PI / 2)
    }
  }

  private placeEdgeBarrier(world: CANNON.World, x: number, z: number, yaw: number): void {
    const fence = createEdgeBarrier(18)
    fence.position.set(x, 0, z)
    fence.rotation.y = yaw
    this.group.add(fence)
    this.addStaticBox(world, fence)
  }

  private addStaticBox(world: CANNON.World, object: THREE.Object3D): void {
    const box = new THREE.Box3().setFromObject(object)
    this.colliders.push({
      minX: box.min.x,
      maxX: box.max.x,
      minZ: box.min.z,
      maxZ: box.max.z,
    })
    const body = new CANNON.Body({ mass: 0 })
    body.addShape(
      new CANNON.Box(
        new CANNON.Vec3((box.max.x - box.min.x) / 2, 1.1, (box.max.z - box.min.z) / 2),
      ),
    )
    body.position.set((box.min.x + box.max.x) / 2, 1.1, (box.min.z + box.max.z) / 2)
    body.collisionFilterGroup = 4
    body.collisionFilterMask = 2
    world.addBody(body)
  }

  private buildBounds(world: CANNON.World): void {
    const walls = [
      { x: 0, z: CITY_HALF_Z + 2, sx: CITY_HALF_X + 4, sz: 1.2 },
      { x: 0, z: -CITY_HALF_Z - 2, sx: CITY_HALF_X + 4, sz: 1.2 },
      { x: CITY_HALF_X + 2, z: 0, sx: 1.2, sz: CITY_HALF_Z + 4 },
      { x: -CITY_HALF_X - 2, z: 0, sx: 1.2, sz: CITY_HALF_Z + 4 },
    ]
    for (const wall of walls) {
      const body = new CANNON.Body({ mass: 0 })
      body.addShape(new CANNON.Box(new CANNON.Vec3(wall.sx, 6, wall.sz)))
      body.position.set(wall.x, 4, wall.z)
      body.collisionFilterGroup = 4
      body.collisionFilterMask = 2
      world.addBody(body)
    }
  }
}

function wrapAngle(angle: number): number {
  let wrapped = angle
  while (wrapped > Math.PI) wrapped -= Math.PI * 2
  while (wrapped < -Math.PI) wrapped += Math.PI * 2
  return wrapped
}

function poleFootprint(obj: THREE.Object3D): { x: number; z: number } | null {
  const pts: { x: number; z: number }[] = []
  const v = new THREE.Vector3()
  obj.updateMatrixWorld(true)
  obj.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return
    const attr = child.geometry.getAttribute('position')
    if (!attr) return
    for (let i = 0; i < attr.count; i++) {
      v.fromBufferAttribute(attr, i).applyMatrix4(child.matrixWorld)
      if (v.y <= 1.35) pts.push({ x: v.x, z: v.z })
    }
  })
  if (!pts.length) return null
  let x = 0
  let z = 0
  for (const p of pts) {
    x += p.x
    z += p.z
  }
  return { x: x / pts.length, z: z / pts.length }
}

function carBox(car: TrafficCar): TrafficBlocker {
  return {
    x: car.mesh.position.x,
    z: car.mesh.position.z,
    yaw: car.mesh.rotation.y,
    hw: car.halfW,
    hl: car.halfL,
  }
}

function overlapBoxes(a: TrafficBlocker, b: TrafficBlocker): { nx: number; nz: number; depth: number } | null {
  const axes = [...boxAxes(a), ...boxAxes(b)]
  let best = Infinity
  let nx = 0
  let nz = 0
  for (const axis of axes) {
    const aProj = projectBox(a, axis.x, axis.z)
    const bProj = projectBox(b, axis.x, axis.z)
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

function boxAxes(box: TrafficBlocker): { x: number; z: number }[] {
  const c = Math.cos(box.yaw)
  const s = Math.sin(box.yaw)
  return [
    { x: c, z: -s },
    { x: s, z: c },
  ]
}

function projectBox(box: TrafficBlocker, ax: number, az: number): { min: number; max: number } {
  const axes = boxAxes(box)
  const extent = Math.abs(axes[0].x * ax + axes[0].z * az) * box.hw + Math.abs(axes[1].x * ax + axes[1].z * az) * box.hl
  const center = box.x * ax + box.z * az
  return { min: center - extent, max: center + extent }
}

function cityPieces(root: THREE.Object3D): THREE.Object3D[] {
  const named = root.getObjectByName('RootNode')
  if (named?.children.length) return named.children
  let found: THREE.Object3D[] = []
  root.traverse((obj) => {
    if (obj.name === 'RootNode') found = obj.children
  })
  return found.length ? found : root.children
}

function optimizeStaticScene(root: THREE.Object3D): THREE.Group {
  root.updateMatrixWorld(true)
  const buckets = new Map<string, { material: THREE.Material; geometries: THREE.BufferGeometry[] }>()
  const leftovers: THREE.Mesh[] = []

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || Array.isArray(obj.material)) {
      if (obj instanceof THREE.Mesh) leftovers.push(obj)
      return
    }
    const geometry = obj.geometry.clone()
    geometry.applyMatrix4(obj.matrixWorld)
    if (!geometry.getAttribute('normal')) geometry.computeVertexNormals()
    const material = obj.material
    if (isSignalGlow(material)) return
    const key = `${material.uuid}:${Object.keys(geometry.attributes).sort().join(',')}:${geometry.index ? 'i' : 'n'}`
    const bucket = buckets.get(key) ?? { material, geometries: [] as THREE.BufferGeometry[] }
    bucket.geometries.push(geometry)
    buckets.set(key, bucket)
  })

  const merged = new THREE.Group()
  merged.name = 'ccity'
  for (const bucket of buckets.values()) {
    const geometry = bucket.geometries.length === 1 ? bucket.geometries[0] : mergeGeometries(bucket.geometries, false)
    if (!geometry) {
      for (const geo of bucket.geometries) {
        const mesh = new THREE.Mesh(geo, bucket.material)
        mesh.castShadow = true
        mesh.receiveShadow = true
        mesh.raycast = () => {}
        merged.add(mesh)
      }
      continue
    }
    const mesh = new THREE.Mesh(geometry, bucket.material)
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.raycast = () => {}
    merged.add(mesh)
  }
  for (const mesh of leftovers) merged.add(mesh)
  return merged
}
