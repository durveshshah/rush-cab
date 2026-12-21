import './style.css'
import { loadAssets } from './game/assets'
import { Game } from './game/game'
import { setupMobileLandscape } from './game/orientation'

const root = document.querySelector<HTMLDivElement>('#app')
if (!root) throw new Error('Missing #app')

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
