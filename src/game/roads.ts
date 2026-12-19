import * as THREE from 'three'
import { loadTexture } from './assets'

export type SignalColor = 'green' | 'yellow' | 'red'

export type Intersection = {
  x: number
  z: number
}

export type CityLamp = {
  material: THREE.MeshStandardMaterial
  axis: 'x' | 'z'
}

export const ROAD_WIDTH = 15.1
export const SIDEWALK_WIDTH = 3.8
export const MAIN_Z = 36
const MAIN_HALF = 276
const CROSS_HALF = 114
export const CROSS_STREETS = [-270, -180, -108, -36, 0, 36, 108]
export const SIDEWALK_CENTER = ROAD_WIDTH / 2 + SIDEWALK_WIDTH / 2
const TILE_METERS = ROAD_WIDTH * 2

export const INTERSECTIONS: Intersection[] = CROSS_STREETS.map((x) => ({ x, z: MAIN_Z }))
export const CROSS_LANES = CROSS_STREETS.filter((x) => x !== -270)

export function createRoadNetwork(): THREE.Group {
  const group = new THREE.Group()
  const roadMap = loadTexture('/textures/roads/two_lane_road.png')
  const walkMap = loadTexture('/textures/roads/sidewalk.jpg')
  const walkNor = loadTexture('/textures/roads/sidewalk_nor.png')
  const roadMat = new THREE.MeshStandardMaterial({
    map: roadMap,
    roughness: 0.52,
    metalness: 0.06,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  })
  const walkMat = new THREE.MeshStandardMaterial({
    map: walkMap,
    normalMap: walkNor,
    color: 0x9a9a9a,
    roughness: 0.88,
    metalness: 0.02,
  })

  addRoad(group, roadMat, MAIN_HALF * 2, ROAD_WIDTH, 0, MAIN_Z, Math.PI / 2, 0.042)
  addWalkRuns(group, walkMat, true)

  for (const x of CROSS_STREETS) {
    addRoad(group, roadMat, CROSS_HALF * 2, ROAD_WIDTH, x, 0, 0, 0.038)
  }
  addWalkRuns(group, walkMat, false)

  return group
}

export function collectCitySignals(root: THREE.Object3D): { lamps: CityLamp[]; meshes: THREE.Mesh[] } {
  const lamps: CityLamp[] = []
  const meshes: THREE.Mesh[] = []
  const seen = new Set<THREE.Mesh>()
  root.updateMatrixWorld(true)

  root.traverse((obj) => {
    if (!/^StopLight\d/i.test(obj.name)) return
    const box = new THREE.Box3().setFromObject(obj)
    if (box.isEmpty()) return
    const center = box.getCenter(new THREE.Vector3())
    const cross = nearestIntersection(center.x, center.z)
    const axis: 'x' | 'z' = Math.abs(center.x - cross.x) > Math.abs(center.z - cross.z) ? 'x' : 'z'
    obj.traverse((child) => {
      if (!(child instanceof THREE.Mesh) || Array.isArray(child.material)) return
      const source = child.material
      if (!(source instanceof THREE.MeshStandardMaterial)) return
      if (source.name !== 'RedGLOW' && source.name !== 'GreenGlow') return
      if (seen.has(child)) return
      seen.add(child)
      const material = source.clone()
      const geometry = child.geometry.clone()
      geometry.applyMatrix4(child.matrixWorld)
      if (!geometry.getAttribute('normal')) geometry.computeVertexNormals()
      const mesh = new THREE.Mesh(geometry, material)
      mesh.castShadow = false
      mesh.receiveShadow = false
      lamps.push({ material, axis })
      meshes.push(mesh)
    })
  })

  return { lamps, meshes }
}

export function isSignalGlow(material: THREE.Material): boolean {
  return material.name === 'RedGLOW' || material.name === 'GreenGlow'
}

export function signalFor(axis: 'x' | 'z', time: number): SignalColor {
  const cycle = time % 16
  if (axis === 'x') {
    if (cycle < 6) return 'green'
    if (cycle < 8) return 'yellow'
    return 'red'
  }
  if (cycle < 8) return 'red'
  if (cycle < 14) return 'green'
  return 'yellow'
}

export function paintCitySignals(lamps: CityLamp[], time: number): void {
  for (const lamp of lamps) {
    const color = signalFor(lamp.axis, time)
    if (color === 'green') setGlow(lamp.material, 0x19ff4a, 1.6)
    else if (color === 'yellow') setGlow(lamp.material, 0xffc107, 1.5)
    else setGlow(lamp.material, 0xff2a2a, 1.6)
  }
}

function nearestIntersection(x: number, z: number): Intersection {
  let best = INTERSECTIONS[0]
  let bestDist = Infinity
  for (const cross of INTERSECTIONS) {
    const dist = (cross.x - x) ** 2 + (cross.z - z) ** 2
    if (dist < bestDist) {
      best = cross
      bestDist = dist
    }
  }
  return best
}

function addRoad(
  group: THREE.Group,
  material: THREE.MeshStandardMaterial,
  length: number,
  width: number,
  x: number,
  z: number,
  yaw: number,
  y: number,
): void {
  const geometry = new THREE.PlaneGeometry(width, length)
  const uv = geometry.getAttribute('uv')
  const repeat = length / TILE_METERS
  for (let i = 0; i < uv.count; i += 1) {
    const across = uv.getX(i)
    const along = uv.getY(i)
    uv.setXY(i, along * repeat, across)
  }
  uv.needsUpdate = true
  const mesh = new THREE.Mesh(geometry, material)
  mesh.rotation.x = -Math.PI / 2
  const holder = new THREE.Group()
  holder.add(mesh)
  holder.rotation.y = yaw
  holder.position.set(x, y, z)
  mesh.receiveShadow = true
  group.add(holder)
}

function addWalkRuns(group: THREE.Group, material: THREE.Material, main: boolean): void {
  const gap = ROAD_WIDTH / 2 + 0.35
  if (main) {
    const gaps = [...CROSS_STREETS].sort((a, b) => a - b)
    const edges = [-MAIN_HALF, ...gaps.flatMap((x) => [x - gap, x + gap]), MAIN_HALF]
    for (let i = 0; i < edges.length; i += 2) {
      const a = edges[i]
      const b = edges[i + 1]
      if (b - a < 2) continue
      const mid = (a + b) / 2
      const len = b - a
      addWalk(group, material, len, SIDEWALK_WIDTH, mid, MAIN_Z - ROAD_WIDTH / 2 - SIDEWALK_WIDTH / 2, Math.PI / 2)
      addWalk(group, material, len, SIDEWALK_WIDTH, mid, MAIN_Z + ROAD_WIDTH / 2 + SIDEWALK_WIDTH / 2, Math.PI / 2)
    }
    return
  }
  for (const x of CROSS_STREETS) {
    const southLen = MAIN_Z - gap - -CROSS_HALF
    const northLen = CROSS_HALF - (MAIN_Z + gap)
    addWalk(group, material, southLen, SIDEWALK_WIDTH, x - ROAD_WIDTH / 2 - SIDEWALK_WIDTH / 2, -CROSS_HALF + southLen / 2, 0)
    addWalk(group, material, southLen, SIDEWALK_WIDTH, x + ROAD_WIDTH / 2 + SIDEWALK_WIDTH / 2, -CROSS_HALF + southLen / 2, 0)
    addWalk(group, material, northLen, SIDEWALK_WIDTH, x - ROAD_WIDTH / 2 - SIDEWALK_WIDTH / 2, CROSS_HALF - northLen / 2, 0)
    addWalk(group, material, northLen, SIDEWALK_WIDTH, x + ROAD_WIDTH / 2 + SIDEWALK_WIDTH / 2, CROSS_HALF - northLen / 2, 0)
  }
}

function addWalk(
  group: THREE.Group,
  material: THREE.Material,
  length: number,
  width: number,
  x: number,
  z: number,
  yaw: number,
): void {
  const geometry = new THREE.BoxGeometry(width, 0.16, length)
  scaleBoxUVs(geometry, width, 0.16, length, 0.55)
  const mesh = new THREE.Mesh(geometry, material)
  mesh.rotation.y = yaw
  mesh.position.set(x, 0.08, z)
  mesh.receiveShadow = true
  mesh.castShadow = true
  group.add(mesh)
}

function scaleBoxUVs(
  geometry: THREE.BoxGeometry,
  width: number,
  height: number,
  length: number,
  tile: number,
): void {
  const uv = geometry.getAttribute('uv')
  const faces = [
    [length, height],
    [length, height],
    [width, length],
    [width, length],
    [width, height],
    [width, height],
  ]
  for (let face = 0; face < 6; face += 1) {
    const [uSpan, vSpan] = faces[face]
    for (let i = 0; i < 4; i += 1) {
      const index = face * 4 + i
      uv.setXY(index, uv.getX(index) * (uSpan / tile), uv.getY(index) * (vSpan / tile))
    }
  }
  uv.needsUpdate = true
}

function setGlow(mat: THREE.MeshStandardMaterial, color: number, intensity: number): void {
  mat.color.setHex(color)
  mat.emissive.setHex(color)
  mat.emissiveIntensity = intensity
}
