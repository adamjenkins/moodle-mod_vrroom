# breathing.glb: where its shapes come from

**Lobes of the lungs**: 3D reference organ "lung, female", version 1.4, of the

> Human Reference Atlas (HuBMAP). Creators: Kristen Browne, Heidi Schlehlein.
> https://purl.humanatlas.io/ref-organ/lung-female/v1.4

Licence: Creative Commons Attribution 4.0 International (CC BY 4.0), https://creativecommons.org/licenses/by/4.0/, as stated in the
record of that version (read on 24 December 2026).

**Ribs, rib cartilages, breastbone, thoracic spine, diaphragm, heart, windpipe, main bronchi and airways**: from

> BodyParts3D 4.0, (c) The Database Center for Life Science, licensed under CC Attribution 4.0 International.
> https://dbarchive.biosciencedbc.jp/en/bodyparts3d/

(ribs FJ3334 to FJ3348, FJ3330 to FJ3332 and FJ3225 to FJ3236; cartilages FJ3333 to FJ3345 and FJ3239 to FJ3255; breastbone FMA7485;
spine FMA9140; diaphragm FJ3131; heart FMA7088; windpipe FJ2541; main bronchi FJ2539 and FJ2450; airways FMA26661 and FMA26662).

## Changes

- Units are metres; x is the person's left, y up, z the front. All meshes have fewer triangles than their sources.
- The lungs are another person's: their lobes were moved outward to the ribs and down to the diaphragm by smooth maps that keep the
  fissures and the notch for the heart, then drawn back from the chest wall by 3 mm (the gap, drawn too wide), and moved a little farther
  (up to 11 mm at single places) where they touched a rib, the heart or the diaphragm.
- The horizontal fissure of the right lung was cut anew: nearly level, meeting the front border at the height of the breastbone's end of
  the fourth rib cartilage (Gray, Anatomy, 1918, "The Lungs"). In the source, thus fitted, it fell steeply toward the middle. All lobes
  have smoothed edges.
- The skin on the chest wall (`pleura`) and the blue filling of the gap (`fluid`) are made from the outside of the lungs.
- The right dome of the diaphragm stands 1.5 cm above the left in this body; it was lowered to 1 cm.
- Everything but the spine, heart, windpipe and airways is cut at one plane from side to side; the front parts are meshes of their own.
- The cartilages of ribs 8, 9 and 10 are not in the source; they are drawn, each from the end of its rib to the one above.
- What the source's diaphragm has below the rib cartilages in front was cut off, and its edge laid against them.
- Pieces of airway that stood out of the cut face while their stem lay hidden behind it are cut off behind it.
- The heart is only its outside, slightly smoothed. Airways that reached to within 5 mm of the lung's surface or out of it are cut off
  there, and pieces that hung on nothing are left out.
- The main bronchi end 2.5 cm (right) and 5 cm (left) after the windpipe's fork; the rest of those pipes belongs to the branching
  airways.
- The C-shaped cartilages (`rings`) are drawn, 18 of them, on the outline of the windpipe.

## Movement (key shapes)

- `down`: the domes go down by 5.5 cm. How far a point goes follows from its height by one smooth curve, for the diaphragm, the lungs
  and the airways alike: all of it at the height of the domes, less and less above and below. The middle of the diaphragm and the heart on it go
  down by 3.7 cm: that share is a drawing choice. The edge of the diaphragm does not go down: it goes with the ribs and their
  cartilages (key shape `ribs`), and the further from it, the more a point follows the domes. The lungs follow the same field.
- The windpipe and the main bronchi don't follow that field. The whole windpipe slides down with its upper end: its fork by 5 mm in a quiet and
  12 mm in a deep breath, its upper end by 3 and 7 mm. The main bronchi go down with the fork; they neither turn nor get longer. Measured:
  windpipe 4.7 mm longer from fully out to fully in, main bronchi and the angle between them unchanged (Li and others 2020, PMID 33032277,
  abstract); fork 5.3 mm down in uncoached breathing and about twice that with coaching (osti.gov 21124357, abstract); upper windpipe 2.3 mm in
  quiet breathing (Tong and others 2019, PMC6879837). How far in a deep breath is a drawing choice. The branches and the lung around them take
  up the rest: the nearer to the diaphragm, the more they go with it. In front the lobes together follow a slightly smoothed movement.
- `ribs`: each rib turns about its head as in T. A. Wilson and others, Geometry and respiratory displacement of human ribs, J Appl Physiol
  62 (1987) 1872-1877 (two men lying down, from the end of a quiet breath out to full lungs): 11 degrees up and 13 outward for rib 3,
  falling to 7 and 10 for rib 7. Ribs 1 and 2 turn like rib 3, ribs 8 to 10 like rib 7, 11 and 12 less. Breastbone and cartilages go with the
  ends of the ribs; lungs and airways follow outward by a smooth map fitted to the ribs' movement.

At the sides and behind, the wall of the diaphragm was moved inward by up to 9 mm where a lower rib stood in it, at rest and in the deep breath.
