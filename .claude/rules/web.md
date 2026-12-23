---
paths:
  - "apps/web/**"
  - "packages/ui/**"
---
# Web app and components

Before building a screen: open its picture in `docs/05-screens/pictures/`, read its part in `docs/05-screens/README.md`, then its page in `docs/05-screens/html/` for structure and class names. Then `docs/04-design-system.md` for anything unclear.

- Match the picture. Copy the words exactly. Build every state the screen lists, not only the first.
- Use the components in `packages/ui`. They come from `docs/design/project/components/`, each with its own README. Do not invent a new look.
- The five materials have meanings: wall to look, dado to act, paper for what somebody said, clay to press, marigold for progress and the Copilot. Never use one for another.
- One clay button on a screen. The only exception is in the Button README.
- Look and move: whole living things only, no body parts, no blank or shadowed faces, nothing frightening.
- Small moving things (diya, door, sparrow) are strips of pictures, shown one at a time. Live 3D is only for the practice room.
- Everything works by keyboard, with a screen reader, at 200% zoom, with reduced motion, and in Hindi and Marathi.
- Text never waits for a font, a picture or 3D.
- Server data through TanStack Query, shared state through Zustand. Nothing private in browser storage on a shared phone.
- First load of a trainee page: at most 180 KB of compressed code. 3D, charts and the camera load separately.
