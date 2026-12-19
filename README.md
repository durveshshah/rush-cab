# Rush Cab

Arcade 3D taxi game inspired by Crazy Taxi. Drive the city, pick up waving riders, and drop them off before the clock hits zero.

Three.js renders the City neighborhood with realistic vehicles. cannon-es drives the taxi with suspension, tire grip, reverse, and collisions.

## Tech stack

- **Language:** TypeScript
- **App:** vanilla TypeScript with HTML and CSS, no UI framework
- **3D rendering:** Three.js r185 on WebGL, including GLTFLoader, HDR lighting, KTX2 textures, and Meshopt decoding
- **Physics:** cannon-es, with a RaycastVehicle for the taxi plus world collisions
- **Build tools:** Vite 8 for local dev and production builds
- **Assets:** glTF/GLB models, HDRI lighting, and MP3 audio
- **Audio:** browser HTML audio for menu music, driving music, engine, and sound effects
- **Input:** keyboard and mouse on desktop, touch sticks and buttons on phones
- **Settings:** saved in the browser with `localStorage`
- **Mobile:** installable web app via a PWA manifest, playable in Safari on iOS and Chrome on Android

## Play

```bash
npm install
npm run dev
```

Open the local URL on desktop, or the **Network** URL on a phone connected to the same Wi-Fi.

- Desktop: WASD / arrows. Hold S or Down to brake, then reverse
- Camera: drag to look around, scroll to zoom, Q/E orbit, R/F tilt, C or double-click resets behind the cab
- Phone: landscape, left stick to steer, drag the road view to move the camera, right buttons for gas and brake/reverse
- City model "CCity Building Set 1" by Neberkenezer, CC-BY 4.0
- Taxi model "Taxi 1" by solid3DDD, CC-BY 4.0
- Road model "Street road" by saifurrehman, CC-BY 4.0
- Sky model "FREE - SkyBox Basic Sky" by Paul, CC-BY 4.0
- Driver model "Driver" by akyolefe319, CC-BY 4.0
- Pedestrian model "Nathan Animated 003 - Walking 3D Man" by Renderpeople, CC-BY 4.0
- Realistic traffic cars and walking riders by tevy.dev, textures and lighting HDRI by Poly Haven, all CC0
- Open-source MP3 music and sound effects play when Settings has SOUND ON
- Main menu Settings lets you pick the shift time limit and turn sound on or off

The game is a mobile web app, so it runs in Safari on iOS and Chrome on Android. Add it to the home screen for a fullscreen app-like session.

## Build

```bash
npm run build
npm run preview
```

## License

This project is open source under the [MIT License](LICENSE). You may use, copy, modify, and distribute it, including for commercial purposes, as long as the copyright notice and license text stay with the code.

Third-party models, textures, HDRIs, music, and sound effects keep their original licenses. See [public/models/CREDITS.txt](public/models/CREDITS.txt) for attribution.
