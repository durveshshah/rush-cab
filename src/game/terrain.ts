import * as THREE from 'three'
import { CITY_HALF } from './constants'

export const TERRAIN_SIZE = CITY_HALF * 2 + 96
export const TERRAIN_SEGS = 80

export class Terrain {
  readonly mesh: THREE.Mesh
  private readonly segs = TERRAIN_SEGS
  private readonly step = TERRAIN_SIZE / TERRAIN_SEGS

  constructor() {
    const geo = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, 1, 1)
    geo.rotateX(-Math.PI / 2)
    this.mesh = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({ color: 0x2a2d33, roughness: 0.95, metalness: 0.02 }),
    )
    this.mesh.receiveShadow = true
    this.mesh.visible = false
  }

  heightMatrix(): number[][] {
    const matrix: number[][] = []
    for (let ix = 0; ix <= this.segs; ix++) {
      const column: number[] = []
      for (let iz = 0; iz <= this.segs; iz++) column.push(0)
      matrix.push(column)
    }
    return matrix
  }

  get elementSize(): number {
    return this.step
  }

  heightAt(_x: number, _z: number): number {
    return 0
  }

  normalAt(_x: number, _z: number, target = new THREE.Vector3()): THREE.Vector3 {
    return target.set(0, 1, 0)
  }
}

export function sampleHeight(_x: number, _z: number): number {
  return 0
}

export function createSky(): THREE.Mesh {
  const geo = new THREE.SphereGeometry(320, 24, 16)
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color(0x3f96e0) },
      bot: { value: new THREE.Color(0xd7efff) },
    },
    vertexShader: `
      varying vec3 vPos;
      void main() {
        vPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vPos;
      uniform vec3 top;
      uniform vec3 bot;
      void main() {
        float h = clamp(vPos.y / 320.0 * 0.55 + 0.42, 0.0, 1.0);
        gl_FragColor = vec4(mix(bot, top, h), 1.0);
      }
    `,
  })
  const sky = new THREE.Mesh(geo, mat)
  sky.frustumCulled = false
  return sky
}
