import './style.css'
import { loadAssets } from './game/assets'
import { Game } from './game/game'
import { isMobileClient, setupMobileLandscape } from './game/orientation'

const root = document.querySelector<HTMLDivElement>('#app')
if (!root) throw new Error('Missing #app')

if (isMobileClient()) {
  root.innerHTML =
    '<div class="mobile-error"><div><strong>Rush Cab is not available on mobile</strong><p>The 3D world is rendered with the Three.js WebGL graphics engine, which is supported on desktop computers.</p><p>Open this link on a desktop computer to play.</p></div></div>'
} else {
  setupMobileLandscape()
  root.innerHTML = '<div class="boot">Loading</div>'

  loadAssets()
    .then(() => {
      new Game(root)
    })
    .catch((error: unknown) => {
      const message = error instanceof Error ? error.message : 'Could not load models'
      root.innerHTML = `<div class="boot">${message}</div>`
    })
}
