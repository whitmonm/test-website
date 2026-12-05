# Built for Chaos

Cinematic off-road site. Vite, React, CSS and Three.js. It is fully static, with no backend.

## Run it

With Docker Desktop running, the dev container serves the site at http://localhost:5173:

```
docker start chaos-dev
docker stop chaos-dev
```

With Node 22 or later instead: `npm install`, then `npm run dev`. If `node_modules` was installed by the Linux container, delete it first.

## Edit it

- `src/config.js`: brand name, contact email, trucks, specs and gallery captions
- `src/styles.css`: colours and layout
- `src/three/`: trucks, explosion and scenes
- `public/gallery/`: stills rendered from the 3D scene. Replace them with real photos under the same names.

The brand, trucks and specs are fictional. The contact email is set in `src/config.js`. The contact form opens the visitor's email app, because there is no server.

## Deploy on Cloudflare Pages

Connect the GitHub repository in Cloudflare Pages and use:

- Build command: `npm run build`
- Output directory: `dist`
- Node version: read from `.node-version`

No environment variables or secrets are needed. After that, each push to the production branch deploys automatically.

## Garage: vehicle configurator and simulator

The Garage section (`#garage`) has three categories: Trucks, Cars and Motorcycles. The initial set is:

- **Trophy truck** (the existing HAVOC, CINDER and NIGHTFALL concepts)
- **BOXER RALLY**, a turbocharged flat-four rally car
- **STRATO V10**, a naturally aspirated V10 track supercar
- **KORA V4 R**, a V4 superbike

What it does:

- **3D viewer:** camera presets, drag or arrow-key rotation, a cinematic showcase that cycles camera angles, and day and night lighting. Doors, hood and engine cover open on the cars. Headlights and brake lights toggle.
- **Customisation:** paint, livery, carbon finish, wheels, tyres, brakes, ride height, exhaust, induction, rear wing, winglets, windscreen and sprocket. All options come from one shared list in `src/vehicles/catalog.js`.
- **Engine audio:** each engine is synthesised in Web Audio (`src/audio/`). Throttle response, gear shifts, a quickshifter cut, throttle-lift crackles, overrun pops and turbo whistle all follow the engine's profile. Exhaust choice changes the sound.
- **Performance:** every figure is a **SIMULATED** estimate from a simple physics model (`src/sim/performance.js`). It is not measured on a real vehicle, and the UI labels it that way.
- **Testing:** stationary revs, a simulated dyno run, a simulated acceleration run, manual gear changes and an exhaust comparison.
- **Garage:** saved builds in this browser's localStorage. You can load, rename, duplicate, delete and compare two builds. Nothing is sent to a server.

Not built yet:

- The circuit environment (grandstands, pit garages, tyre marks). The viewer uses a plain stage.
- Opening panels on the superbike and the trophy truck.
- Recorded engine sounds. All audio is synthesised.

### Tests

`npm test` runs two suites in Node: the simulation tests and the model and engine smoke tests. They don't cover drawing, sound or layout, so check those in a browser.

### Adding a vehicle

1. Add an entry to `VEHICLES` in `src/vehicles/catalog.js`.
2. Add its model. A car is a spec entry in `src/three/carModel.js`. A bike or truck gets its own builder. Register it in `src/three/models.js`.
3. Pick an engine profile in `src/audio/engineProfiles.js`, or add a new one.
