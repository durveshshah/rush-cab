import * as CANNON from 'cannon-es'
import * as THREE from 'three'
import type { City } from './city'
import { SPAWN_X, SPAWN_YAW, SPAWN_Z } from './constants'
import type { Input } from './input'
import { createSeatedPassenger, createTaxiMesh, poseDriver, poseSeatedPassenger } from './models'

export class Taxi {
  readonly mesh = new THREE.Group()
  readonly body: CANNON.Body
  readonly vehicle: CANNON.RaycastVehicle
  speed = 0
  signedSpeed = 0
  impact = 0
  readonly halfWidth = 1.1
  readonly halfLength = 2.72

  private wheels: THREE.Object3D[] = []
  private wheelBase: THREE.Quaternion[] = []
  private steeringWheel: THREE.Object3D | null = null
  private steeringBase = new THREE.Quaternion()
  private visual: THREE.Group
  private passenger: THREE.Group | null = null
  private passengerSeed: number | null = null
  private city: City | null = null
  private pitch = 0
  private readonly maxSteer = 0.34
  private readonly engineForce = 8600
  private readonly brakeForce = 72
  private readonly reverseForce = 2800
  private readonly maxSpeed = 62
  private readonly maxReverse = 16
  private forwardAxis = new CANNON.Vec3()
  private readonly rideHeight = 0.82

  constructor(scene: THREE.Scene, world: CANNON.World) {
    const visual = createTaxiMesh()
    this.visual = visual
    this.mesh.add(visual)
    scene.add(this.mesh)

    for (const name of ['wfl_0', 'wfr_13', 'wrl_9', 'wrr_14', 'wheel_FL', 'wheel_FR', 'wheel_RL', 'wheel_RR', 'wheel-front-left', 'wheel-front-right', 'wheel-back-left', 'wheel-back-right']) {
      const wheel = visual.getObjectByName(name)
      if (wheel) this.wheels.push(wheel)
    }
    this.wheelBase = this.wheels.map((wheel) => wheel.quaternion.clone())
    this.steeringWheel = visual.getObjectByName('steering_5') ?? null
    if (this.steeringWheel) this.steeringBase.copy(this.steeringWheel.quaternion)

    const chassis = new CANNON.Body({ mass: 1480 })
    chassis.addShape(new CANNON.Box(new CANNON.Vec3(1.08, 0.4, 2.68)), new CANNON.Vec3(0, 0.4, 0))
    chassis.position.set(SPAWN_X, 2.4, SPAWN_Z)
    chassis.angularDamping = 0.55
    chassis.linearDamping = 0.04
    chassis.allowSleep = false
    chassis.collisionFilterGroup = 2
    chassis.collisionFilterMask = 4
    this.body = chassis

    this.vehicle = new CANNON.RaycastVehicle({
      chassisBody: chassis,
      indexRightAxis: 0,
      indexUpAxis: 1,
      indexForwardAxis: 2,
    })

    const wheelOptions = {
      radius: 0.36,
      directionLocal: new CANNON.Vec3(0, -1, 0),
      suspensionStiffness: 32,
      suspensionRestLength: 0.4,
      frictionSlip: 6.4,
      dampingRelaxation: 3.8,
      dampingCompression: 5.2,
      maxSuspensionForce: 100000,
      rollInfluence: 0.01,
      axleLocal: new CANNON.Vec3(-1, 0, 0),
      chassisConnectionPointLocal: new CANNON.Vec3(),
      maxSuspensionTravel: 0.62,
      customSlidingRotationalSpeed: -30,
      useCustomSlidingRotationalSpeed: true,
    }

    const positions = [
      [0.75, -0.04, 1.54],
      [-0.75, -0.04, 1.54],
      [0.75, -0.04, -1.58],
      [-0.75, -0.04, -1.58],
    ] as const
    for (const [x, y, z] of positions) {
      wheelOptions.chassisConnectionPointLocal.set(x, y, z)
      this.vehicle.addWheel(wheelOptions)
    }
    this.vehicle.addToWorld(world)
    this.body.addEventListener('collide', (event: { contact: CANNON.ContactEquation }) => {
      const hit = Math.abs(event.contact.getImpactVelocityAlongNormal())
      if (hit > this.impact) this.impact = hit
    })
    this.reset()
  }

  reset(): void {
    const spawn = this.city?.spawn
    this.body.position.set(spawn?.x ?? SPAWN_X, 2.4, spawn?.z ?? SPAWN_Z)
    this.body.velocity.set(0, 0, 0)
    this.body.angularVelocity.set(0, 0, 0)
    this.body.quaternion.setFromEuler(0, SPAWN_YAW, 0)
    this.body.wakeUp()
    this.body.allowSleep = false
    this.speed = 0
    this.signedSpeed = 0
    this.impact = 0
    this.pitch = 0
    this.setPassenger(null)
    this.syncVisuals()
  }

  setPassenger(seed: number | null): void {
    if (seed === this.passengerSeed) return
    if (this.passenger) {
      this.visual.remove(this.passenger)
      this.passenger = null
    }
    this.passengerSeed = seed
    if (seed === null) return
    const rider = createSeatedPassenger(seed)
    const driver = this.visual.getObjectByName('driver')
    const seatY = driver?.position.y ?? -0.20
    const seatZ = driver?.position.z ?? 0.16
    rider.position.set(-0.36, seatY, seatZ - 1.05)
    rider.rotation.y = 0
    this.visual.add(rider)
    this.passenger = rider
  }

  settle(city: City): void {
    this.city = city
    this.body.position.x = city.spawn.x
    this.body.position.z = city.spawn.z
    const y = city.terrain.heightAt(this.body.position.x, this.body.position.z) + this.rideHeight
    this.body.position.y = y
    this.body.velocity.set(0, 0, 0)
    this.body.angularVelocity.set(0, 0, 0)
    this.stabilize()
    this.syncVisuals()
  }

  nudge(x: number, z: number, slow = 0.55): void {
    this.body.velocity.x += x
    this.body.velocity.z += z
    this.body.velocity.x *= slow
    this.body.velocity.z *= slow
  }

  separate(dx: number, dz: number): void {
    this.body.position.x += dx
    this.body.position.z += dz
    this.mesh.position.x += dx
    this.mesh.position.z += dz
  }

  applyImpact(nx: number, nz: number, closing: number): void {
    const into = this.body.velocity.x * nx + this.body.velocity.z * nz
    if (into < 0) {
      this.body.velocity.x -= nx * into
      this.body.velocity.z -= nz * into
    }
    const bounce = Math.min(4.2, Math.max(1.1, Math.abs(closing) * 0.18))
    this.body.velocity.x += nx * bounce
    this.body.velocity.z += nz * bounce
    this.body.velocity.x *= 0.72
    this.body.velocity.z *= 0.72
    this.body.angularVelocity.y *= 0.45
    this.impact = Math.max(this.impact, Math.abs(closing))
  }

  consumeImpact(): number {
    const hit = this.impact
    this.impact = 0
    return hit
  }

  holdStill(): void {
    this.vehicle.applyEngineForce(0, 2)
    this.vehicle.applyEngineForce(0, 3)
    this.vehicle.setBrake(this.brakeForce, 0)
    this.vehicle.setBrake(this.brakeForce, 1)
    this.vehicle.setBrake(this.brakeForce, 2)
    this.vehicle.setBrake(this.brakeForce, 3)
    this.body.velocity.set(0, 0, 0)
    this.body.angularVelocity.set(0, 0, 0)
    this.sync()
  }

  update(input: Pick<Input, 'steer' | 'throttle' | 'brake'>, dt: number, city: City): void {
    this.city = city
    this.updateSignedSpeed()

    const speedFactor = Math.max(0.42, 1 - Math.abs(this.signedSpeed) / 90)
    const steerInput = -input.steer
    const steer = steerInput * this.maxSteer * speedFactor
    this.vehicle.setSteeringValue(steer, 0)
    this.vehicle.setSteeringValue(steer, 1)
    this.applyYaw(steerInput, dt)
    if (this.vehicle.numWheelsOnGround < 4) this.body.force.y -= 26000
    this.stabilize()

    let force = 0
    let wheelBrake = 0
    if (input.throttle) {
      force = -this.engineForce
    } else if (input.brake) {
      if (this.signedSpeed > 0.7) wheelBrake = this.brakeForce
      else force = this.reverseForce
    } else if (Math.abs(this.signedSpeed) < 1.4) {
      wheelBrake = this.brakeForce
    } else {
      wheelBrake = 0.6
    }

    for (let i = 0; i < 4; i++) this.vehicle.applyEngineForce(force, i)

    this.vehicle.setBrake(wheelBrake, 0)
    this.vehicle.setBrake(wheelBrake, 1)
    this.vehicle.setBrake(wheelBrake, 2)
    this.vehicle.setBrake(wheelBrake, 3)
    this.sync()
  }

  sync(): void {
    this.updateSignedSpeed()
    const v = this.body.velocity
    const horiz = Math.hypot(v.x, v.z)
    const limit = this.signedSpeed < -0.4 ? this.maxReverse : this.maxSpeed
    if (horiz > limit) {
      const scale = limit / horiz
      v.x *= scale
      v.z *= scale
    }
    this.clampToGround()
    this.stabilize()
    this.syncVisuals()
    this.speed = this.body.velocity.length()
  }

  get position(): THREE.Vector3 {
    return this.mesh.position
  }

  get heading(): number {
    const f = new THREE.Vector3(0, 0, 1).applyQuaternion(this.mesh.quaternion)
    return Math.atan2(f.x, f.z)
  }

  private applyYaw(steer: number, dt: number): void {
    const speed = this.signedSpeed
    if (Math.abs(speed) < 0.8) {
      this.body.angularVelocity.y *= 0.82
      return
    }
    const direction = speed >= 0 ? 1 : -1
    const target = steer * 0.62 * Math.min(1, Math.abs(speed) / 18) * direction
    this.body.angularVelocity.y += (target - this.body.angularVelocity.y) * Math.min(1, 8 * dt)
  }

  private clampToGround(): void {
    if (!this.city) return
    const ground = this.city.terrain.heightAt(this.body.position.x, this.body.position.z)
    const minY = ground + 0.5
    if (this.body.position.y < minY) {
      this.body.position.y = minY
      if (this.body.velocity.y < 0) this.body.velocity.y = 0
    }
  }

  private stabilize(): void {
    this.forwardAxis.set(0, 0, 1)
    this.body.quaternion.vmult(this.forwardAxis, this.forwardAxis)
    const yaw = Math.atan2(this.forwardAxis.x, this.forwardAxis.z)
    let pitch = 0
    if (this.city) {
      const ahead = 1.6
      const front = this.city.terrain.heightAt(
        this.body.position.x + Math.sin(yaw) * ahead,
        this.body.position.z + Math.cos(yaw) * ahead,
      )
      const back = this.city.terrain.heightAt(
        this.body.position.x - Math.sin(yaw) * ahead,
        this.body.position.z - Math.cos(yaw) * ahead,
      )
      pitch = Math.atan2(front - back, ahead * 2)
    }
    this.pitch += (pitch - this.pitch) * 0.18
    this.body.quaternion.setFromEuler(this.pitch, yaw, 0, 'YXZ')
    this.body.angularVelocity.x = 0
    this.body.angularVelocity.z = 0
  }

  private updateSignedSpeed(): void {
    this.forwardAxis.set(0, 0, 1)
    this.body.quaternion.vmult(this.forwardAxis, this.forwardAxis)
    this.signedSpeed = this.body.velocity.dot(this.forwardAxis)
  }

  private syncVisuals(): void {
    this.mesh.position.set(this.body.position.x, this.body.position.y, this.body.position.z)
    this.mesh.quaternion.set(
      this.body.quaternion.x,
      this.body.quaternion.y,
      this.body.quaternion.z,
      this.body.quaternion.w,
    )
    const driver = this.mesh.getObjectByName('driver')
    const mixer = driver?.userData.mixer as THREE.AnimationMixer | undefined
    mixer?.update(1 / 60)
    const steer = this.vehicle.wheelInfos[0]?.steering ?? 0
    if (driver) poseDriver(driver, steer)
    if (this.passenger && !this.passenger.userData.staticSit) poseSeatedPassenger(this.passenger)
    if (this.steeringWheel) {
      this.steeringWheel.quaternion.copy(this.steeringBase)
      this.steeringWheel.rotateZ(steer * 3.1)
    }
    for (let i = 0; i < this.wheels.length; i++) {
      this.vehicle.updateWheelTransform(i)
      const spin = this.vehicle.wheelInfos[i]?.rotation ?? 0
      this.wheels[i].quaternion.copy(this.wheelBase[i] ?? this.wheels[i].quaternion)
      if (i < 2) this.wheels[i].rotateY(steer)
      this.wheels[i].rotateX(spin)
    }
  }
}
