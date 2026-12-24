---
paths:
  - "packages/scene/**"
  - "art/**"
---
# The clay home

Read design section 12.1 and design system part 4. Finished pictures are in `docs/design/art/renders/`; they are the standard. Scripts that made them are in `docs/design/art/`.

- Figures, camera, light and interface move at the full frame rate. Only blinks, breath and the clay's surface change 12 times a second.
- Budget for one room: 1.5 MB, 110,000 triangles drawn, 60 draw calls. Mr. Joshi has 40,000; his shadow draws him a second time. Measure and print the numbers.
- Three.js stays on 0.187.
- Every scene has the three quality levels. Low is still pictures and must look finished.
- Mr. Joshi's wary face is worried, not cross. Never a skull-like or angry face. Look at him close, far, and in both moods before you finish.
- No words in 3D. They are ordinary HTML on top.
- Asset scripts must give the same file every time. Keep the script with the asset.
- Nothing from outside without its licence noted in `docs/04b-libraries-and-resources.md`.
