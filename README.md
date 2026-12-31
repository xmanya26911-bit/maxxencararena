# maxxencararena

<p><img src="public/brand/maxxen-lockup.png" alt="MAXXEN Car Arena" width="520"></p>

**MAXxEN Car Arena — Infinite open-world driving, 24 km Passo Sera route, 10 PBR vehicles (including 7 GLB cars packed from `D:\MODELS`), cinematic day/night lighting, weather and landscape phone mode with gyroscope tilt steering.**

Repository: https://github.com/xmanya26911-bit/maxxencararena

Based on **Strada — Passo Sera** by Leonxlnx and Strada contributors (MIT License — see [LICENSE](LICENSE)).

## Features

- **Infinite Procedural Open World (`Open World (Infinite)` from the Pause menu or `?world=open&seed=20261231`)**
  - Seed-based deterministic terrain, road centerline, biome placement and objects via Web Workers.
  - Multiscale fBm + ridged multifractal + domain-warped erosion-style elevation with continuous chunk streaming, LOD0/LOD1/LOD2 terrain, LRU cache eviction and GPU buffer disposal.
  - Floating-origin precision management so coordinates stay accurate past 100 km+.
  - 16 biomes: ocean, coastline beach, coastal cliffs, river valley, alpine lake, dense forest, tropical jungle, grasslands, countryside, desert dunes, rocky mountains, snow mountains, rural villages, suburbs, metropolitan cities and industrial districts.
  - Connected procedural roads with bridges, tunnels, overpasses/underpasses, city roundabouts, lane markings, guardrails, streetlights, power poles and catenary wires.
  - Procedural PBR buildings with night-lit window grids, corrugated warehouses, skyline towers, suburban houses and village roofs.
- **Original 24 km Passo Sera Route** preserved intact with 3 Verona cars (Corsa 6S, Falco R, Strale 82), Time Trial, Road Race, Scenic Starts, Photo Mode and working cockpits.
- **7 New Cars from `D:\MODELS`** (packed into optimized LOD0/LOD1 wheel-split GLBs + catalog in `public/models/cars/`):
  - 1996 Porsche 911 GT1
  - 2024 Alpine A424
  - 2026 Audi R26 F1
  - 2026 Red Bull RB22 F1
  - McLaren Ultimate Vision GT
  - Thunder Master Mk II Hypercar
  - Toyota Supra MK4 A80
  - **Device-local loading**: Garage → **Load Device Models (D:\MODELS)** imports local `.glb` and `.zip` files directly from your device (with native ZIP extraction), caches them in IndexedDB + Cache Storage, and adds them to the garage.
  - PWA service worker (`public/sw.js`) caches the app shell, surfaces and models on the user's device.
- **Photorealistic Graphics & Performance**
  - Quality profiles: `Auto`, `LOW`, `MEDIUM`, `HIGH`, `ULTRA`, `CINEMATIC`, `4K`, `8K` with GPU `maxTextureSize` clamping and automatic hardware profile detection.
  - Enhanced shadow PCF filtering, exponential height fog, SSAO/volumetric air pass, filmic ACES-style tonemapping/grading, wet puddles/reflections, snow accumulation, enhanced wet glinting trees.
  - Dynamic day/night cycle (sunrise, golden hour, sunset, blue hour, night, 24h cycle), thunderstorm lightning, rain, snow and dynamic cloud cover.
- **Landscape Phone & Gyroscope Steering**
  - Fullscreen landscape PWA manifest, portrait rotate prompt, one-tap Fullscreen Landscape button.
  - Gyroscope tilt steering (`Gyroscope steering: On` in Settings → Touch or the HUD gyro button) with iOS permission request, landscape roll projection for both left/right landscape orientations, sensitivity and neutral calibration.

## Development

```sh
npm ci
npm run dev
```

Build for production:

```sh
npm run build
```

Run tests:

```sh
npm test
```

Re-pack local cars from `D:\MODELS`:

```sh
node tools/pack-mod-cars.mjs
```
