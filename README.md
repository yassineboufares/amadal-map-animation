# Amadal Maps Animation

Make every journey cinematic. A free map animation studio that runs in the browser and renders on your own computer. No account, no API key, no subscription.

## Run it

```
npm install
npm run dev        # work on it
npm run build      # makes dist/, a plain folder of files
npm run build:text # same app for hosts that refuse .bin files, in dist-text/
```

`dist/` works from any web host or subfolder, GitHub Pages included. It cannot be opened by double-clicking `index.html`, because browsers block map files loaded that way. Use `npx vite preview` for a local copy. Export needs a current Chrome or Edge for MP4.

## What works

- Search in English, French or Arabic. Countries, regions, mountain ranges and deserts light up. Cities and peaks pulse.
- Camera with position, zoom, rotation, tilt, roll and lens. Each has its own keyframes, easing presets and a curve editor.
- 11 camera moves. Each one writes ordinary keyframes, so everything stays editable.
- Highlights, points, routes, labels, text and images with their own timing and entrances. GPX, KML and GeoJSON tracks import as routes.
- Satellite, Terrain, Dark, Minimal and Topographic styles from files in the app. Street style and 3D buildings load from OpenFreeMap.
- Scenes joined by a cut, camera move, dissolve or dip to dark.
- MP4 or WebM export at 720p to 4K and 24 to 60 fps, frame by frame. PNG stills. 16:9, 9:16, 1:1 and 21:9.
- Projects save in the browser and as `.amadal` files. Your own look and motion presets.

## Planned, not built

- Routes that follow real roads. Routes are drawn as straight or curved paths, or from an imported track.
- Sharp offline imagery for regions other than Morocco from inside the app. Today it takes the scripts in `data-build/`.
- Sound, video layers and transparent export.
- 3D models and particle effects.

## How it is made

| Part | Choice | Why |
| --- | --- | --- |
| Interface | React, Zustand | Small state, simple undo |
| Map | MapLibre GL | Globe, 3D terrain and custom shader layers, open source |
| Animation | Own keyframe engine, `src/engine/camera.ts` | Any frame can be computed on its own, so preview and export match |
| Air, stars, sunlight | Own shader, `src/engine/atmosphere.ts` | One pass in MapLibre, so Three.js is not needed yet |
| Video | Mediabunny and the browser's own encoder | Faster than FFmpeg in the browser, no server |

Add a style in `src/engine/style.ts`, a camera move in `moves.ts`, a starting scene in `templates.ts`. Map data and licences are in [DATA.md](DATA.md).
