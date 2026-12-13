# The orrery's maps

Both maps are equirectangular JPEG (the Earth 4096 × 2048, the Moon 2048 × 1024), longitude 0° in the middle, north at the top: the layout three.js
lays on a sphere (sim.js draws longitude 0 on the map's x axis).

| File | Source | Made from it by |
| --- | --- | --- |
| `earth.jpg` | NASA Earth Observatory, *Blue Marble: Next Generation* (Reto Stöckli, NASA Earth Observatory), April 2004 base map `world.200404.3x5400x2700.jpg`: https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bmng-base/april/world.200404.3x5400x2700.jpg (listed on https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/ ) | Pillow (2026-12-13): resized from 5400 × 2700 to 4096 × 2048 (Lanczos, sharp from the pin's view); the near-black deep oceans lifted to a sea blue (in linear light: 0.10, 0.32, 0.72 plus 0.6 × the map, where blue is well above red and green and the pixel is dark), the sea mask closed over 5 pixels and softened by 1 pixel so coasts and shallows have no blocks or dark fringe; quality 88, metadata stripped. This was done in the shader per pixel before. |
| `moon.jpg` | NASA's Scientific Visualization Studio, *CGI Moon Kit* (Ernie Wright; data from the Lunar Reconnaissance Orbiter Camera, Noah Petro), `lroc_color_2k.jpg`: https://svs.gsfc.nasa.gov/vis/a000000/a004700/a004720/lroc_color_2k.jpg (page: https://svs.gsfc.nasa.gov/4720/ ) | ImageMagick: metadata stripped, quality 85 (already 2048 × 1024) |

## Terms

- NASA's Images and Media Usage Guidelines (https://www.nasa.gov/nasa-brand-center/images-and-media/, read
  2026-12-13): NASA content, including "texture maps ... in any format", is "generally not subject to copyright in the
  United States" and may be used "for educational or informational purposes, including ... computer graphical
  simulations and Internet Web pages"; "NASA should be acknowledged as the source of the material"; use must not
  imply NASA's endorsement. Neither map is marked as a third party's copyright.
- The Scientific Visualization Studio's help page (https://svs.gsfc.nasa.gov/help/, read 2026-12-13): "All of our
  content is in the public domain (unless otherwise noted)", under NASA's media usage guidelines.

Credit, as shown in the exhibit's description: Earth map: NASA Earth Observatory (Blue Marble: Next Generation, Reto
Stöckli). Moon map: NASA's Scientific Visualization Studio (CGI Moon Kit, LRO).
