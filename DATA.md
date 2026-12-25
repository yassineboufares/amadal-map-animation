# Map data and licences

The export window writes the right credit line for each film. Keep it in the picture or put it in your video description.

| Data | Source | Terms |
| --- | --- | --- |
| World satellite picture | NASA Blue Marble | Public domain, credit asked |
| Morocco satellite picture | Copernicus Sentinel-2, from the open AWS archive | Free, "Contains modified Copernicus Sentinel data" |
| Elevation | [AWS Terrain Tiles](https://registry.opendata.aws/terrain-tiles) | Open, credit asked |
| Borders, coasts, mountains, seas | Natural Earth | Public domain |
| Cities | GeoNames | CC BY 4.0 |
| Rivers, lakes, continents | Natural Earth | Public domain |
| Moroccan regions, provinces and prefectures | OpenStreetMap, through the `morocco-map` package | ODbL |
| Sharper online satellite, sea removed | [EOX Sentinel-2 cloudless 2016](https://cloudless.eox.at/license-non-commercial) | CC BY 4.0. The 2018 and later layers are non-commercial, so they are not used |
| Street style, 3D buildings, roads and railways for routes | [OpenFreeMap](https://openfreemap.org/tos/), OpenStreetMap | ODbL, no key, no uptime promise |

The public OpenStreetMap tile server is not used, because its [rules](https://operations.osmfoundation.org/policies/tiles/) forbid bulk and offline use. The two online services are free and shared: they are read only for the places a film shows, and the app falls back to its own files when they do not answer. A route reads each map tile once, then keeps the result in the project and in the browser. For heavy rendering, build an offline region instead.

## Rebuild the packs

- `pack_rasters.py`, `pack_small.py`: world satellite, terrain, elevation, clouds, night
- `build_places.mjs`: search index, borders, seas
- `build_more.mjs`: provinces, rivers, lakes, continents
- `region_pack.py`, `region_tiles.py`, `region_elevation.py`: a sharp region. Add its name to `REGIONS` in `src/engine/pack.ts`

Paths at the top of the scripts point at downloaded source files. Borders under dispute have three settings under Whole film in the scene panel. The default draws them as controlled today.

## Sound in exported films

Where a browser has no AAC encoder of its own, `@mediabunny/aac-encoder` (Mozilla Public License 2.0, source at https://github.com/Vanilagy/mediabunny) is loaded when an export with sound starts. It is used unchanged.
