import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'

export type ModelAsset = {
  scene: THREE.Group
  animations: THREE.AnimationClip[]
}

const cache = new Map<string, ModelAsset>()

const MODEL_PATHS = [
  '/models/city/ccity_building_set_1.glb',
  '/models/taxi/taxi_1.glb',
  '/models/real/family-sedan.glb',
  '/models/real/suv.glb',
  '/models/real/hatchback.glb',
  '/models/real/delivery-van.glb',
  '/models/real/police-car.glb',
  '/models/real/casual-walker.glb',
  '/models/real/dog-walker.glb',
  '/models/real/hiker.glb',
  '/models/real/cyclist.glb',
  '/models/real/road-worker.glb',
  '/models/characters/driver.glb',
  '/models/trees/maple_tree.glb',
  '/models/sky/sky.glb',
  '/models/pedestrians/nathan_animated_003_-_walking_3d_man.glb',
]

export const PEDESTRIAN_MODELS = [
  '/models/pedestrians/nathan_animated_003_-_walking_3d_man.glb',
  '/models/real/casual-walker.glb',
  '/models/real/dog-walker.glb',
  '/models/real/hiker.glb',
]

export const TRAFFIC_MODELS = [
  '/models/real/family-sedan.glb',
  '/models/real/suv.glb',
  '/models/real/hatchback.glb',
  '/models/real/delivery-van.glb',
  '/models/real/police-car.glb',
]

export const BUILDING_MODELS = [
  '/models/real/apartment-block.glb',
  '/models/real/corner-shop-block.glb',
  '/models/real/office-tower.glb',
  '/models/real/pencil-building.glb',
  '/models/real/karaoke-building.glb',
  '/models/real/supermarket-shell.glb',
  '/models/real/school-building.glb',
  '/models/real/fire-station.glb',
]

export const TREE_MODELS = [
  '/models/real/plane-tree.glb',
  '/models/real/apple-tree.glb',
  '/models/real/aspen.glb',
  '/models/real/ginkgo-tree.glb',
  '/models/real/cherry-blossom-tree.glb',
]

export const PALM_MODELS = [
  '/models/real/plane-tree.glb',
  '/models/real/aspen.glb',
]

export const CHARACTER_MODELS = [
  '/models/real/casual-walker.glb',
  '/models/real/dog-walker.glb',
  '/models/real/hiker.glb',
  '/models/real/cyclist.glb',
  '/models/real/road-worker.glb',
]

export const PASSENGER_MODELS = [
  '/models/real/casual-walker.glb',
  '/models/real/dog-walker.glb',
  '/models/real/hiker.glb',
  '/models/real/cyclist.glb',
]

export async function loadAssets(): Promise<void> {
  const canvas = document.createElement('canvas')
  const renderer = new THREE.WebGLRenderer({ canvas })
  const ktx2 = new KTX2Loader().setTranscoderPath('/basis/').detectSupport(renderer)
  const loader = new GLTFLoader()
  loader.setMeshoptDecoder(MeshoptDecoder)
  loader.setKTX2Loader(ktx2)
  await MeshoptDecoder.ready
  await Promise.all(
    MODEL_PATHS.map(async (path) => {
      const gltf = await loader.loadAsync(path)
      cache.set(path, { scene: gltf.scene, animations: gltf.animations })
    }),
  )
  ktx2.dispose()
  renderer.dispose()
}

export function hasAsset(path: string): boolean {
  return cache.has(path)
}

export function instantiate(path: string): { root: THREE.Group; animations: THREE.AnimationClip[] } {
  const asset = cache.get(path)
  if (!asset) throw new Error(`Missing model ${path}`)
  const root = cloneSkinned(asset.scene) as THREE.Group
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return
    obj.castShadow = true
    obj.receiveShadow = true
  })
  return { root, animations: asset.animations }
}

export function measure(root: THREE.Object3D): THREE.Box3 {
  root.updateMatrixWorld(true)
  return new THREE.Box3().setFromObject(root)
}

export function scaleToHeight(root: THREE.Object3D, height: number): void {
  const size = measure(root).getSize(new THREE.Vector3())
  root.scale.multiplyScalar(height / Math.max(size.y, 0.001))
}

export function scaleToWidth(root: THREE.Object3D, width: number): void {
  const size = measure(root).getSize(new THREE.Vector3())
  root.scale.multiplyScalar(width / Math.max(size.x, size.z, 0.001))
}

export function plantOnGround(root: THREE.Object3D, bottomY = 0): void {
  const box = measure(root)
  root.position.y += bottomY - box.min.y
}

export function loadTexture(path: string, repeat = 1): THREE.Texture {
  const tex = new THREE.TextureLoader().load(path)
  tex.colorSpace = path.includes('nor') || path.includes('rough') ? THREE.NoColorSpace : THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(repeat, repeat)
  tex.anisotropy = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0 ? 1 : 8
  return tex
}
