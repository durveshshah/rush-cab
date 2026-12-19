import './style.css'
import { loadAssets } from './game/assets'
import { Game } from './game/game'

const root = document.querySelector<HTMLDivElement>('#app')
if (!root) throw new Error('Missing #app')

root.innerHTML = '<div class="boot">Loading city models…</div>'

loadAssets()
  .then(() => {
    new Game(root)
  })
  .catch((error: unknown) => {
    const message = error instanceof Error ? error.message : 'Could not load models'
    root.innerHTML = `<div class="boot">${message}</div>`
  })
