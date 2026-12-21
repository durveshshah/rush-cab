import * as THREE from 'three'
import type { Spot } from './city'
import { DROPOFF_RADIUS, PICKUP_RADIUS, SPAWN_X, SPAWN_Z, STOP_SPEED } from './constants'
import { createPassenger } from './models'

export type Fare = {
  pickup: Spot
  dropoff: Spot
  mesh: THREE.Group
  seed: number
  taken: boolean
  boarding: number
}

export class FareSystem {
  readonly fares: Fare[] = []
  active: Fare | null = null
  cash = 0
  delivered = 0
  combo = 0

  private scene: THREE.Scene
  private spots: Spot[]
  private heightAt: (x: number, z: number) => number

  constructor(scene: THREE.Scene, spots: Spot[], heightAt: (x: number, z: number) => number) {
    this.scene = scene
    this.spots = spots
    this.heightAt = heightAt
    this.spawnWave()
  }

  reset(): void {
    for (const fare of this.fares) this.scene.remove(fare.mesh)
    this.fares.length = 0
    this.active = null
    this.cash = 0
    this.delivered = 0
    this.combo = 0
    this.spawnWave()
  }

  restart(): void {
    this.active = null
    this.cash = 0
    this.delivered = 0
    this.combo = 0
    if (!this.fares.length) {
      this.spawnWave()
      return
    }
    for (const fare of this.fares) {
      fare.taken = false
      fare.boarding = 0
      fare.mesh.visible = true
      fare.mesh.scale.setScalar(fare.mesh.userData.mixer ? 1 : 1.45)
      fare.mesh.position.copy(fare.pickup.position)
      fare.mesh.position.y = this.heightAt(fare.pickup.position.x, fare.pickup.position.z)
      if (!fare.mesh.parent) this.scene.add(fare.mesh)
    }
  }

  update(taxiPos: THREE.Vector3, speed: number, dt: number, animate = true): 'pickup' | 'dropoff' | null {
    for (const fare of this.fares) {
      if (fare.boarding > 0) {
        fare.boarding -= dt
        fare.mesh.position.lerp(taxiPos, 1 - Math.pow(0.001, dt))
        fare.mesh.position.y = taxiPos.y - 0.45
        fare.mesh.scale.setScalar(Math.max(0.2, fare.boarding / 0.7))
        if (fare.boarding <= 0) this.scene.remove(fare.mesh)
        continue
      }
      if (fare.taken) continue
      const t = performance.now() / 1000
      fare.mesh.position.y = fare.pickup.position.y + Math.sin(t * 3 + fare.pickup.position.x) * 0.03
      const arm = fare.mesh.getObjectByName('waveArm') ?? fare.mesh.getObjectByName('arm-right')
      if (arm) arm.rotation.z = 0.9 + Math.sin(t * 8 + fare.pickup.position.z) * 0.45
      const mixer = fare.mesh.userData.mixer as THREE.AnimationMixer | undefined
      if (animate) mixer?.update(dt)
      const marker = fare.mesh.getObjectByName('marker')
      if (marker) marker.position.y = 2.15 + Math.sin(t * 4) * 0.08
      this.tintCustomer(fare, taxiPos)
    }

    if (this.active) {
      const d = taxiPos.distanceTo(this.active.dropoff.position)
      if (d < DROPOFF_RADIUS && speed < STOP_SPEED + 4) {
        const tip = Math.round(80 + this.combo * 25 + Math.max(0, 40 - speed) * 2)
        this.cash += tip
        this.delivered += 1
        this.combo += 1
        this.scene.remove(this.active.mesh)
        this.active = null
        if (this.fares.every((f) => f.taken)) this.spawnWave()
        return 'dropoff'
      }
      return null
    }

    for (const fare of this.fares) {
      if (fare.taken) continue
      if (taxiPos.distanceTo(fare.pickup.position) < PICKUP_RADIUS && speed < STOP_SPEED) {
        fare.taken = true
        fare.boarding = 0.7
        this.active = fare
        return 'pickup'
      }
    }
    return null
  }

  target(taxiPos: THREE.Vector3): THREE.Vector3 | null {
    if (this.active) return this.active.dropoff.position
    let best: Fare | null = null
    let bestD = Infinity
    for (const fare of this.fares) {
      if (fare.taken) continue
      const d = fare.pickup.position.distanceToSquared(taxiPos)
      if (!best || d < bestD) {
        best = fare
        bestD = d
      }
    }
    return best ? best.pickup.position : null
  }

  label(): { kicker: string; dest: string } {
    if (this.active) return { kicker: 'DROP OFF', dest: this.active.dropoff.name }
    return { kicker: 'PICK UP A FARE', dest: 'Slow down beside a waving rider' }
  }

  private spawnWave(): void {
    if (this.spots.length < 2) return
    const used = new Set<number>()
    const ordered = this.spots
      .map((spot, index) => ({
        spot,
        index,
        d: (spot.position.x - SPAWN_X) ** 2 + (spot.position.z - SPAWN_Z) ** 2,
      }))
      .sort((a, b) => a.d - b.d)

    const wave = Math.min(5, Math.floor(this.spots.length / 2))
    for (let i = 0; i < wave; i++) {
      const pickupIndex = i === 0 ? ordered[0].index : this.pickIndex(used)
      used.add(pickupIndex)
      const dropoff = this.pickSpot(used)
      const seed = pickupIndex + i * 3
      const mesh = createPassenger(seed)
      const pickup = this.spots[pickupIndex]
      mesh.position.copy(pickup.position)
      mesh.position.y = this.heightAt(pickup.position.x, pickup.position.z)
      mesh.rotation.y = Math.PI
      mesh.scale.setScalar(mesh.userData.mixer ? 1 : 1.45)
      this.scene.add(mesh)
      this.fares.push({ pickup, dropoff, mesh, seed, taken: false, boarding: 0 })
    }
  }

  private tintCustomer(fare: Fare, taxiPos: THREE.Vector3): void {
    const d = Math.hypot(taxiPos.x - fare.pickup.position.x, taxiPos.z - fare.pickup.position.z)
    const color = d < 28 ? 0x3dff6a : d < 70 ? 0xffe14a : 0xff4d4d
    const marker = fare.mesh.getObjectByName('marker') as THREE.Mesh | undefined
    const ring = fare.mesh.getObjectByName('ring') as THREE.Mesh | undefined
    if (marker?.material instanceof THREE.MeshBasicMaterial) marker.material.color.setHex(color)
    if (ring?.material instanceof THREE.MeshBasicMaterial) ring.material.color.setHex(color)
  }

  private pickIndex(used: Set<number>): number {
    let idx = Math.floor(Math.random() * this.spots.length)
    let guard = 0
    while (used.has(idx) && guard++ < 40) idx = Math.floor(Math.random() * this.spots.length)
    used.add(idx)
    return idx
  }

  private pickSpot(used: Set<number>): Spot {
    return this.spots[this.pickIndex(used)]
  }
}
