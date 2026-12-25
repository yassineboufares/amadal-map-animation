# Amadal Maps Animation

Make every journey cinematic. A free map animation studio that runs in the browser and renders on your own computer. No account, no API key, no subscription.

## Run it

```
npm install
npm run dev        # work on it
npm run build      # makes dist/, a plain folder of files
npm test           # engine tests
npm run build:text # same app for hosts that refuse .bin files, in dist-text/
```

`dist/` works from any web host or subfolder, GitHub Pages included. It cannot be opened by double-clicking `index.html`, because browsers block map files loaded that way. Use `npx vite preview` for a local copy. Export needs a current Chrome or Edge for MP4.

## What works

- **Real roads.** Journeys by car, bus, motorcycle, bicycle or on foot follow the road network, trains follow mapped tracks, planes fly the great circle. The search runs in the browser on OpenStreetMap data and is saved in the project. When there is no road, the app says so and offers a retry, a drawn line or an imported track. It never draws a straight line in its place.
- **Journeys** with any number of stops: search, coordinates or a click on the map, drag, reorder, reverse, points on the way, and a transport, time, wait, colour and curve for each part.
- **Search** in English, French or Arabic: countries, regions, Moroccan provinces and prefectures, cities, peaks, ranges, deserts, rivers, lakes, continents. Your own GeoJSON areas too.
- **Keyframes on everything**, with a graph editor that shows value or speed of the same motion. Easy Ease, free and linked handles, box select, copy and paste.
- **Auto keyframe.** Move the map or an element and the change is recorded at the playhead. Only what changed, one step to undo.
- **Timeline** for one scene or the whole film: razor, trim, ripple delete, copy, group, lock, solo, markers, work area, snapping, and a row for every property. A cut piece looks exactly as it did before the cut.
- **20 camera movements as clips** that overlap on one camera, so a deep zoom, an orbit and a chase make one continuous shot.
- **95 motion presets** for camera, routes, areas, text, points and transitions. They stack, and your own can be saved, exported and used in other projects.
- 14 templates, 12 map styles with your own colours, camera lock on a moving element.
- **Quick and Advanced** views of one project.
- **Export** at 720p to 4K, 24 to 60 fps, in 16:9, 9:16, 1:1, 4:5, 21:9 or your own size: MP4, WebM, WebM and PNG with a clear background, or every kind of element as its own layer for Premiere Pro and After Effects.
- Projects save in the browser and as `.amadal` files. Version 1 and 2 projects open, and a copy is kept before they are first changed.

## Limits

Test results and reasons are in [docs/V3.md](docs/V3.md) and [docs/V2.md](docs/V2.md).

- Roads and streets need the internet once per route. The free map service behind them has no uptime promise.
- The road data has no turn restrictions, so a route is right for a film but is not navigation.
- No ship lanes, no address search, no city district borders. Draw or import those.
- No Premiere XML file: separate layers come with import steps instead.
- No sound, no 3D models.

## How it is made

| Part | Choice | Why |
| --- | --- | --- |
| Interface | React, Zustand | Small state, simple undo |
| Map | MapLibre GL | Globe, 3D terrain and custom shader layers, open source |
| Animation | Own keyframe engine, `src/engine/anim.ts` | Any frame can be computed on its own, so preview and export match |
| Air, stars, sunlight | Own shader, `src/engine/atmosphere.ts` | One pass in MapLibre, so Three.js is not needed yet |
| Roads | Own search in a worker, `src/engine/routing/` | Works without a server or key, no licence that would bind the app |
| Video | Mediabunny and the browser's own encoder | Faster than FFmpeg in the browser, no server |

Add a style in `src/engine/style.ts`, a camera movement in `motion.ts`, an animation or preset in `fx.ts`, a transition in `mix.ts`, a starting scene in `templates.ts`, a source of routes in `routing/`. Map data and licences are in [DATA.md](DATA.md).
