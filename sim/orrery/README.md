# Sun, Earth and Moon (vrroomsim_orrery)

A simulation module for mod_vrroom: the Sun, the Earth and the Moon in the Space room, run from the room's shared
clock. Every motion runs at its real rate, and eclipses fall on their real dates (1800 to 2200). The panel offers
year, month and day views, follow views, a heat map, shadow lines, a diagram view without perspective, season
markers and the axis's length.

## Credits

The maps are NASA's. They ship in `textures/`, listed in the plugin's `thirdpartylibs.xml` (at its root); `textures/README.md` says how each was
made from its source.

- **Earth:** *Blue Marble: Next Generation*, produced by Reto Stöckli, NASA Earth Observatory (NASA Goddard Space
  Flight Center). April 2004 base map, `world.200404.3x5400x2700.jpg`,
  https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/. The page asks: "Anyone using or
  republishing Blue Marble: Next Generation please credit NASA Earth Observatory."
- **Moon:** *CGI Moon Kit*, NASA's Scientific Visualization Studio (visualizer Ernie Wright; scientist Noah Petro,
  NASA/GSFC; LROC WAC colour mosaic collected by Arizona State University). `lroc_color_2k.jpg`,
  https://svs.gsfc.nasa.gov/4720/. The page asks: "Please give credit for this item to: NASA's Scientific
  Visualization Studio."
- **Terms:** NASA content, including texture maps, is generally not subject to copyright in the United States. NASA
  should be acknowledged as the source, and use must not imply NASA's endorsement (NASA Images and Media Usage
  Guidelines, https://www.nasa.gov/nasa-brand-center/images-and-media/). The Scientific Visualization Studio's content
  "is in the public domain (unless otherwise noted)" (https://svs.gsfc.nasa.gov/help/). Neither map is marked as a
  third party's copyright. All the pages were read on 2026-12-13.

The exhibit's description in the room shows the same credit: NASA Earth Observatory (Blue Marble: Next Generation,
Reto Stöckli) and NASA's Scientific Visualization Studio (CGI Moon Kit, LRO).

The astronomy follows Jean Meeus, *Astronomical Algorithms* (2nd ed.), for the Sun and the Moon, and Espenak and
Meeus, *Five Millennium Canon*, for ΔT. These are formulas, not copied code.
