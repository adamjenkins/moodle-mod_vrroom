# ear.glb: where its shapes come from

**Ear canal, eardrum, malleus, incus, stapes, round window, scala tympani, scala vestibuli with vestibule and semicircular
canals, cochleo-vestibular nerve**: the ear ALPHA of

> Sieber D, Erfurt P, John S, Ribeiro Dos Santos G, Schurzig D, Sørensen MS, Lenarz T. The OpenEar library of 3D models of the
> human temporal bone based on computed tomography and micro-slicing. 2019. https://doi.org/10.5281/zenodo.1473724

Licence: Creative Commons Attribution 4.0 International (CC BY 4.0), https://creativecommons.org/licenses/by/4.0/, as stated in the
record (read on 24 December 2026). Paper: https://doi.org/10.1038/sdata.2018.297

**Outer ear**: FJ2811 (External ear, FMA52781), the right one of the two, from

> BodyParts3D 4.0, (c) The Database Center for Life Science, licensed under CC Attribution 4.0 International.
> https://dbarchive.biosciencedbc.jp/en/bodyparts3d/

## Changes

- Turned as a whole from the scan's directions to the body's; units are mm, the origin is the middle of the eardrum.
- The surface of scala vestibuli, vestibule and semicircular canals was one piece; it is split into three.
- Eardrum and round window have a key shape each for their movement.
- The eardrum's edge is ragged in the scan. Its outer quarter was drawn to a smooth line round it (moved by up to 0.7 mm); a ring is
  drawn on that line. The point, the slope and the middle of the eardrum are as scanned.
- Of the ear canal the scan has 11 mm along its middle. The outer 14 mm (`canalouter`) are drawn, after Gray's description, to 25 mm.
- The outer ear of the other person is moved to the outer end of the ear canal. Its hole, a low slot, was widened to the canal's oval, the
  hollow round it moved with it; its surface was divided more finely and the hard edge of its flat back, where it was cut from the head,
  was rounded.
- Nothing else was smoothed, moved or left out. Bone, carotid artery, facial nerve and chorda tympani are not included; the auditory
  tube is not in the source.
