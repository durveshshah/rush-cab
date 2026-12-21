type Track = {
  el: HTMLAudioElement
  volume: number
}

export class GameAudio {
  enabled = true
  private unlocked = false
  private playing = false
  private menu: Track
  private drive: Track
  private engine: Track
  private pickupSfx: Track
  private dropoffSfx: Track
  private crashSfx: Track

  constructor() {
    this.menu = this.make('/audio/menu.mp3', true, 0.42)
    this.drive = this.make('/audio/drive.mp3', true, 0.4)
    this.engine = this.make('/audio/engine.mp3', true, 0.16)
    this.pickupSfx = this.make('/audio/pickup.mp3', false, 0.7)
    this.dropoffSfx = this.make('/audio/dropoff.mp3', false, 0.72)
    this.crashSfx = this.make('/audio/crash.mp3', false, 0.55)
  }

  unlock(): void {
    this.unlocked = true
    this.sync()
  }

  setEnabled(on: boolean): void {
    this.enabled = on
    if (on) this.unlock()
    else this.pauseAll()
  }

  setPlaying(playing: boolean): void {
    this.playing = playing
    this.sync()
  }

  setEngine(speed: number, throttle: boolean): void {
    if (!this.enabled || !this.unlocked || !this.playing) {
      this.engine.el.pause()
      return
    }
    this.engine.el.volume = throttle ? 0.22 : 0.12
    this.engine.el.playbackRate = 0.78 + Math.min(speed, 55) * 0.012
    if (this.engine.el.paused) this.playSafe(this.engine.el)
  }

  pickup(): void {
    this.shot(this.pickupSfx)
  }

  dropoff(): void {
    this.shot(this.dropoffSfx)
  }

  crash(): void {
    this.shot(this.crashSfx)
  }

  private make(src: string, loop: boolean, volume: number): Track {
    const el = new Audio(src)
    el.loop = loop
    el.preload = 'auto'
    el.volume = volume
    el.setAttribute('playsinline', 'true')
    el.setAttribute('data-rush-audio', src)
    document.body.appendChild(el)
    return { el, volume }
  }

  private sync(): void {
    if (!this.enabled || !this.unlocked) {
      this.pauseAll()
      return
    }
    if (this.playing) {
      this.menu.el.pause()
      this.drive.el.volume = this.drive.volume
      this.playSafe(this.drive.el)
    } else {
      this.drive.el.pause()
      this.engine.el.pause()
      this.menu.el.volume = this.menu.volume
      this.playSafe(this.menu.el)
    }
  }

  private shot(track: Track): void {
    if (!this.enabled || !this.unlocked) return
    track.el.pause()
    track.el.currentTime = 0
    track.el.volume = track.volume
    this.playSafe(track.el)
  }

  private pauseAll(): void {
    for (const track of [this.menu, this.drive, this.engine, this.pickupSfx, this.dropoffSfx, this.crashSfx]) {
      track.el.pause()
    }
  }

  private playSafe(el: HTMLAudioElement): void {
    const play = el.play()
    if (play) void play.catch(() => {})
  }
}
