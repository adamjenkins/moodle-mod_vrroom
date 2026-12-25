# heart.glb: where the shapes come from

Made by script from the sources below, changed to fit measured sizes. All of them are CC BY 4.0
(https://creativecommons.org/licenses/by/4.0/), read at the source on 24 December 2026.

| Source | Used for | Changed |
|---|---|---|
| BodyParts3D 4.0. BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International, https://dbarchive.biosciencedbc.jp/en/bodyparts3d/desc.html | The shapes: the hollow spaces of the four chambers, the outside of the ventricles, the left auricle, the courses of the great vessels, coronary arteries and cardiac veins | Bent to fit the average heart below; atria scaled to the volumes used here; walls and vessels rebuilt with measured thickness and widths; smoothed |
| Rodero et al. 2021, "Virtual cohort of extreme and average four-chamber heart meshes from statistical shape model", https://doi.org/10.5281/zenodo.4593739: the average of 19 hearts from CT scans of patients in whom no heart disease was found | The proportions: what the shapes above were fitted to. None of its surfaces is in the file | - |

## Drawn from measurements, not taken from a scan

- The valves' leaflets and the tendinous chords (they are not in this file; `heart/valves.js` makes them on the rings).
- The papillary muscles, the moderator band, the septal band and the ridges on the inner walls.
- The oval fossa, the front part of the great cardiac vein, the conduction system.
- The sheet of fibrous tissue between the mitral and the aortic ring (about 2 mm), the thin fibrous part of the wall between the
  ventricles and a small fibrous cover beside the mitral ring (1.5 mm each).

## Chosen

- The number and places of the ridges and chords; the angles at which the right ventricle's muscles stand.
- The most common pattern of the coronary vessels, with the posterior interventricular artery from the right one.
- Both sides' valves move together.
- Joins where the source's vessels stop short of each other: up to 16 mm in the arteries (side branches of the circumflex artery), up
  to 20 mm in the veins (right marginal vein). A branch is joined only to the vessel it is named after.
- The course of the circumflex artery and the great cardiac vein under the left auricle: the shortest way over the ventricle that keeps
  clear of the auricle's hollow. The vein crosses over the artery there. Near the apex the rear artery ends just short of the front one.
- The course of the aorta's arch and descending part and of the left pulmonary artery: turning the heart to its average axis had carried
  them along, so they are led back to the left (arch about 60 degrees to the frontal plane, published 58 +- 8).
- The strand of the right bundle branch along the moderator band.
- How far the tricuspid valve's leaflets lie back: 15 degrees less while the ventricle is emptied, so that they stay clear of its wall.

## Left out

- The small front veins of the right ventricle, which open straight into the right atrium; the oblique vein of the left atrium; the
  branches to the two nodes and into the wall between the ventricles.

## Calculated

- The file's shape at rest is the heart just before the atria contract. The key shapes `filled`, `emptied` and `opening`
  carry it to the other volumes; the muscle's volume is kept. They follow from measured volumes, the rings' travel and the
  ventricles' turning; they are not recorded from a beating heart.
- The base's small early turn the other way (about 2 degrees) is in the model's numbers, not in the key shapes.

The meshes named `space...` are the hollow spaces of the four chambers. The tests measure them; they are never drawn.
