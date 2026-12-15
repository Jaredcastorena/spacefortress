# Asset sources

SPACEFORTRESS project material is distributed under the [MIT License](LICENSE).

## Current visuals and data

The game builds its original SVG artwork from local modules. Each part uses the project license.

- [Ground, ores, planets and star field](src/terrain-art.js) share the map's isometric hex projection.
- [Structures and vehicles](src/structure-art.js) share the same models between the map, the [construction catalog](src/build-catalog.js) and placement previews.
- [Alien crew, animals and plants](src/sprites.js) include working, growth and carcass variants. Portraits use the same crew anatomy as the map.
- [Interface glyphs and stock tokens](src/interface-art.js), the [colony insignia](index.html) and the [laboratory palette](src/lab-art.js) use SVG geometry.
- The [sprite cache](src/vector-art.js) decodes SVG fragments at runtime. The [map](src/render.js) and [lab](src/elements-app.js) use Canvas to composite art and draw live information such as flow routes, amounts, temperature and selections.

The [surface illustration](docs/images/spacefortress.svg) is a standalone SVG from the map renderer, seed 74219 at tick 0. It omits the browser controls. This illustration and historical PNG screenshots are documentation only. Runtime art needs no external images, fonts, libraries or model downloads.

The compressed files in [tests/fixtures](tests/fixtures/) contain game-generated test states. Their accompanying provenance records describe capture methods and source hashes.

## References and external tools

Named games, tools and asset packs in the documentation are design or workflow references. Dwarf Fortress, the Space Station 13/14 family and Unitystation are design references; Pixelorama, LibreSprite and Kenney packs are external tool or asset options. Their code, binaries and assets are not bundled. SPACEFORTRESS is an independent project with no affiliation to those projects.

See [graphics and tools](docs/graphics-and-tools.md) and [station simulation references](docs/station-systems-reference.md) for the research record. Future third-party assets must include their source, license and required notices alongside the imported files.
