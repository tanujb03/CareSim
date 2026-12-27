# CareSim: Design System

| | |
|---|---|
| Document | 04, Design System |
| Version | **1.5, locked.** Approved by Tanuj. Changes are listed at the end |
| Written | 23 December 2026 (Day 0), by Claude |
| Built from | `04a-inspirations.md`, approved by Tanuj, and the room itself |
| Authority | For how things look, move, sound and read. For what they do, `02-system-design.md` wins |
| Files | Everything is in `design/`. `tokens.json` is the source for every value; `tokens.css` is made from it |

**For AI agents.** Use tokens by name; never type a colour, size or time by hand. Use the classes in `design/project/components/bundle.css` as the reference for `packages/ui`. If a component is missing, stop and ask.

**What changed from the first palette, and why.** The inspiration study suggested cream pages, serif headlines and terracotta buttons. In Claude's judgement that combination is now so common on AI-made websites that it would make CareSim look like one of them. The room already had something more its own: the two-colour painted wall seen in many Indian homes. The page is now that wall. Paper and grain, taken from Sleep Well Creatives, stay, but only where somebody speaks or writes. **This departs from what Tanuj saw in the study. He approved the change on Day 0.**

---

# Part 1. The book

CareSim looks like a room in a Maharashtrian home: a limewashed wall above, a glossy painted *dado* below, and a white line between them. Everything on screen is made of something you could touch in that room. The materials are not decoration. **Each one tells people what a thing is.**

## The five materials

| Material | Means | Where |
|---|---|---|
| **Wall** (`wall`, `wall-soft`) | The page. Look, read, think | Upper part of every screen |
| **Dado** (`dado`), with the `wall-line` | Act here | Talk bar and lower navigation on phones; side navigation on laptops |
| **Paper** (`paper`) | Somebody said or wrote this | The patient's lines, feedback, trainer comments |
| **Clay** (`btn`, and the pictures) | Press me, or this is part of the house | The main button; the sparrow; doors, flowers, objects |
| **Marigold on a thread** (`marigold`) | How far you have come, and the Copilot's garland | Garland, toran, talk button while listening |

Working screens for trainers and managers keep the wall, the dado and the type, and drop the rest. They use `wall-soft` and `slate`, with no texture, no tilt and no clay except the main button.

**If you are unsure what something should be made of, ask:** Is it said by a person? Paper. Is it pressed? Clay. Is it progress? Marigold. Is it anything else? Plain text on the wall.

## Layout

| Screen | Wall | Dado |
|---|---|---|
| Phone, practice | The room, then the patient's strip of paper over its lower part | Talk bar, 136px, always reachable by thumb |
| Phone, other pages | One column, 16px margins | At most four places |
| Laptop, practice | The room fills the wall | Talk bar, 104px |
| Laptop, trainer | Content up to 1,120px wide, left aligned, 48px margin | Side navigation, 232px |

- Align left. Only the talk button is centred, because it is found by feel.
- One big line (`sign`) and one clay button on each trainee screen.
- Leave the wall empty where nothing is needed. Silence is part of this subject.
- Text lines stop at 68 characters.
- The dado meets the wall once on a screen. Never stack two.

## Colour

- Teal does most of the work. `wall`, `dado` and `ink` are one family, taken from the painted walls of the room.
- `marigold` is spent only on progress and the Copilot. If a screen has no progress, it has no marigold.
- `bucket` blue is for links, selection and focus.
- `kumkum` red is for safety, and for actions that cannot be undone. It always comes with an icon and a word.
- Nothing depends on colour alone: every state also has a shape or a word.
- **Day** is the default. **Evening** is the same room after dark, with lamp light. Paper stays light in the evening, as it would.

## Type

| Voice | Family | Use |
|---|---|---|
| The app speaking | Anek | Headlines, buttons, tables, everything the product says. Headlines are heavy, like hand-painted shop signs |
| A person speaking | Tiro | **Only** words a person said or wrote. Never a headline, never a button |
| A hint | Kalam | First visit only, one at a time |

- Set `lang` on every piece of text. Hindi and Marathi use different Tiro files, because some letters are drawn differently.
- **Never add letter spacing to Hindi or Marathi.** It breaks the line that joins the letters.
- Devanagari needs more height: `body` gets a 30px line instead of 26px.
- No capitals for whole words, in any language. Sentence case everywhere.
- Weights for Devanagari are 400 and 700 only.
- Nothing is smaller than 14px.

## Motion

| Rule | Detail |
|---|---|
| Clay moves "on twos" | 12 poses a second for the sparrow and flowers, 8 for the lamp. Figures: large movements at the full rate; blinks, breath and the clay's surface 12 times a second |
| Everything else is smooth | Panels, paper and light use `ease-rest` |
| Things come from where you pressed | A panel grows out of its button and goes back into it |
| Light changes slowly | `time-mood`, 1.5 seconds, after every turn |
| Doors have weight | `ease-door` |
| Working screens | At most 150ms, and never something to wait for |
| Nothing moves by itself | Except the living room itself, and the lamp while waiting |
| Reduced motion | Clay holds its pose, panels appear, light changes with a short fade |

## Sound

| Sound | When | Length |
|---|---|---|
| Room | Behind practice: fan, distant traffic, birds, a pressure cooker now and then | Loop of 60 seconds or more |
| Paper | A spoken line arrives | 0.3 s |
| Thumb on clay | The main button, trainee screens only | 0.1 s |
| Flower on thread | A turn is added to the garland, in the debrief | 0.2 s |
| Latch and hinge | Going in to a visit | 1.2 s |

All sound is off until the first press, drops by 12 decibels when anyone speaks, and is never the only sign of anything. Working screens are silent.

## Pictures

Everything in the house is built and lit in Blender from the scripts in `design/art/`. The set made so far is in `design/project/assets/Clay/`.

- **Light comes from the upper left**, warm, like the window in the room. Shadows on the page fall the same way.
- **Whole and alive.** Never show a hand, face or any part of a person without the person. Nothing cut off by anything but the edge of the picture.
- **Never frightening.** No figure in shadow, no blurred or blank face, no backlit shape, no reaching hands, no dark veil over a person. Every face has eyes and an expression. Before any new person is added, ask: would this be unsettling at midnight on a phone?
- People have adult proportions: a head is about a fifth of a seated body. Real clothes, real wrinkles, hands that have worked.
- Surfaces show fingers: soft edges, small dents, fine skin and knit. Never shiny plastic, never perfectly smooth.
- Objects are ones found in such a home: steel tins, a radio, a *godhadi* quilt, cement tiles, a bucket and mug.
- Dignity first. The patient is never the joke, never helpless, never sweet.
- Do not mix in stock illustration, emoji or photographs.

## Icons

Lucide, 24px grid, 2px line, round ends, drawn at 22px beside `body` and 18px beside `small`. An icon always has a word, except close, shrink and the talk button, which have spoken names. No emoji.

## Words

| Do | Not |
|---|---|
| "You gave an order" | "Poor communication detected" |
| "That day has passed. Choose today or later." | "Invalid date" |
| "Mr. Joshi's house is waking up. About a minute." | "Loading…" |
| "Go in" | "Launch simulation" |
| "Publish", then "Published" | "Submit", then "Success!" |

- Speak to trainees as *you* in English, आप in Hindi and तुम्ही in Marathi. (Mr. Joshi himself says तुम.)
- Say what happened, then what to do. No "Oops", no exclamation marks, no praise for ordinary actions.
- Call an attempt a **visit** when speaking to trainees. Never "simulation", "module" or "level".

## Access

- Text meets 4.5:1 on every ground its token names, in both themes. Main text meets 7:1.
- Focus is a solid 3px ring, `bucket` on walls and `focus-on-dado` on the dado, 3px away from the control.
- Anything pressed is at least 48px on trainee screens and 36px with a mouse on trainer screens (44px by finger).
- Every screen works by keyboard, at 200% zoom, without 3D, sound, camera or colour.

## Avoid

- Cream pages with a serif headline and a terracotta button. It is the look of half the web, and not this house.
- Paper or flowers used as ornament.
- Two clay buttons side by side.
- Pills, gradients, glass, glow, floating cards.
- Tilting anything except the patient's strip of paper.

---

# Part 2. Tokens

## Colour

| Name | Day | Evening | Use |
|---|---|---|---|
| `wall` | `#D3E6DA` | `#17403F` | The page itself: a limewashed wall. Everything rests on it. Text on it: ink, ink-soft, dado, marigold-ink, bucket, kumkum. |
| `wall-soft` | `#EBF3EE` | `#1D4A48` | The same wall in full daylight. Page background of trainer and centre screens, where people read for hours. |
| `slate` | `#FFFFFF` | `#235654` | Large reading areas on working screens: tables, editors, long forms. Plain, without texture. |
| `dado` | `#0F4A48` | `#0A2928` | The glossy lower half of the wall. Where people act: the talk bar, bottom navigation, side navigation. |
| `action` | `#0F4A48` | `#EDF6F1` | Fill of the main clay button on a wall. One on each screen. Text on it: on-action. |
| `on-action` | `#FFFFFF` | `#10302F` | Text on action. |
| `dado-deep` | `#0A3533` | `#061C1B` | The shaded edge of dado and of clay buttons. |
| `wall-line` | `#FFFFFF` | `#8FB5AC` | The painted line where wall meets dado. Always 4px, always there, nowhere else. |
| `paper` | `#FFFCF3` | `#ECE2CB` | Anything someone said or wrote: a spoken line, a note, a trainer comment. Text on it: on-paper, on-paper-soft. |
| `ink` | `#10302F` | `#EDF6F1` | Main text on wall, wall-soft and slate. |
| `ink-soft` | `#3E5C59` | `#B4CFC8` | Secondary text on wall, wall-soft and slate. Never smaller than the small style. |
| `on-paper` | `#10302F` | `#10302F` | Main text on paper. Paper stays light in the evening, so this never changes. |
| `on-paper-soft` | `#3E5C59` | `#3D5552` | Secondary text on paper. |
| `on-dado` | `#EAF5EF` | `#EAF5EF` | Text and icons on dado and on the main button. |
| `on-dado-soft` | `#A9C9C1` | `#A9C9C1` | Secondary text on dado. |
| `edge` | `#5F7E78` | `#7FA59D` | Borders of fields and paper buttons on every ground. The only border colour outside paper. |
| `edge-on-paper` | `#5F7E78` | `#6A7F76` | The same border, on paper. |
| `hairline` | `#BCD3C8` | `#2F6361` | Row lines in tables. Decorative only: never the only sign of anything. |
| `chalk` | `#FFFFFF` | `#EDF6F1` | The main button when it sits on dado, with on-paper text. |
| `marigold` | `#F5A800` | `#FFBE3D` | Progress, and the Copilot. Nothing else. A fill, never text on a wall. Text on it: on-paper. |
| `marigold-ink` | `#7A4700` | `#FFD487` | Words about progress, on wall, wall-soft, slate. |
| `bucket` | `#1C5AA6` | `#9CC7FF` | The blue of the plastic bucket: links, selection and the focus ring, on every light or evening ground. |
| `bucket-on-paper` | `#1C5AA6` | `#1C5AA6` | Links on paper, in both themes. |
| `thread` | `#B3142B` | `#E0475D` | The cotton thread of a garland. Decorative. |
| `bucket-soft` | `#D9E7F7` | `#24506B` | Background of a selected row. Text on it: ink. |
| `focus-on-dado` | `#9CC7FF` | `#9CC7FF` | The focus ring on dado, in both themes. |
| `kumkum` | `#B3142B` | `#FFA9B0` | Safety, and actions that cannot be undone. Always with an icon and a word. Text on wall, wall-soft, slate and kumkum-soft. |
| `kumkum-fill` | `#B3142B` | `#B3142B` | Fill of a button that cannot be undone. Text on it: white (on-kumkum). |
| `on-kumkum` | `#FFFFFF` | `#FFFFFF` | Text on kumkum-fill. |
| `kumkum-soft` | `#FBE6E4` | `#4A2B31` | Ground behind a safety message. Text on it: kumkum and ink. |

**Checked by script:** 80 pairs, in both themes. All meet the minimum set for them.

## Type

| Style | Family | Size and line | Weight | Use |
|---|---|---|---|---|
| `sign` | Anek | 56px / 56px | 800 | The landing page and the one big line of a trainee screen. One per screen. 40px on phones. |
| `title` | Anek | 32px / 36px | 750 | Name of a screen. |
| `heading` | Anek | 22px / 28px | 700 | A section inside a screen; dialog titles. |
| `body` | Anek | 17px / 26px | 430 | Reading text on trainee screens. At most 68 characters a line. |
| `label` | Anek | 17px / 22px | 650 | Buttons, field names, table headings on trainee screens. |
| `work` | Anek | 15px / 22px | 430 | Text on trainer and centre screens. |
| `work-label` | Anek | 15px / 20px | 650 | Buttons and headings on trainer and centre screens. |
| `small` | Anek | 14px / 20px | 450 | The smallest text allowed anywhere. Times, counts, help under a field. |
| `spoken` | Tiro | 28px / 40px | 400 | The patient’s words, on paper, during practice. 24px on phones. |
| `quote` | Tiro | 20px / 30px | 400 | Words someone said, shown again: in the debrief, a review, a comment. |
| `hint` | Kalam | 20px / 28px | 400 | First visit only, pointing at one thing. Never for information people need twice. |

## Space

| Name | Value (day) | Use |
|---|---|---|
| `space-1` | `4px` | Between an icon and its word; the wall line. |
| `space-2` | `8px` | Inside small controls; between related lines. |
| `space-3` | `12px` | Field padding; gap between buttons. |
| `space-4` | `16px` | Paper padding on phones; screen margin on phones. |
| `space-6` | `24px` | Paper padding; between groups. |
| `space-8` | `32px` | Between sections on working screens; screen margin on tablets. |
| `space-12` | `48px` | Between sections on trainee screens; screen margin on laptops. |
| `space-18` | `72px` | Above and below the one big line. |
| `target` | `48px` | Smallest height and width of anything pressed on trainee screens. |
| `target-work` | `36px` | Smallest height on trainer screens with a mouse. 44px when the pointer is a finger. |
| `dado-phone` | `136px` | Height of the talk bar on a phone. |
| `dado-side` | `232px` | Width of the dado as side navigation on laptops. |

## Corners

| Name | Value (day) | Use |
|---|---|---|
| `radius-wall` | `0px` | Wall, dado, tables, full-width areas. Buildings have corners. |
| `radius-paper` | `2px` | Paper. Cut with scissors. |
| `radius-field` | `5px` | Fields and paper buttons. |
| `radius-clay` | `18px` | Clay buttons. bundle.css makes the four corners slightly unequal. |
| `radius-round` | `999px` | The talk button, switches, count badges. |

## Shadow

| Name | Value (day) | Use |
|---|---|---|
| `shadow-paper` | `0 1px 0 rgba(16,48,47,0.18), 3px 8px 14px -6px rgba(16,48,47,0.30)` | Paper resting on the wall. Light always comes from the upper left, as from the window in the room. |
| `shadow-clay` | `inset 0 2px 0 rgba(255,255,255,0.22), inset 0 -4px 0 rgba(0,0,0,0.26), 2px 6px 9px -3px rgba(16,48,47,0.45)` | A clay button at rest: lit edge above, thick edge below. |
| `shadow-clay-pressed` | `inset 0 3px 5px rgba(0,0,0,0.35)` | The same button under a thumb. |
| `shadow-lifted` | `0 2px 0 rgba(16,48,47,0.12), 6px 20px 36px -10px rgba(16,48,47,0.45)` | Dialogs, menus and the Copilot panel. Only one lifted thing at a time. |

## Time

| Name | Value (day) | Use |
|---|---|---|
| `time-press` | `90ms` | A thumb going into clay; colour changes. |
| `time-quick` | `150ms` | Menus, rows, tabs. |
| `time-open` | `280ms` | Dialogs, panels, a flower opening its line. |
| `time-place` | `600ms` | Paper arriving; a flower joining the thread. |
| `time-mood` | `1500ms` | Light in the room after a turn. |
| `time-frame` | `83ms` | One clay pose: 12 a second. |

## Easing

| Name | Value (day) | Use |
|---|---|---|
| `ease-rest` | `cubic-bezier(0.2, 0.7, 0.2, 1)` | Things that arrive and settle. |
| `ease-door` | `cubic-bezier(0.62, 0.05, 0.1, 1)` | The door, and changes of screen. Slow to start, like something with weight. |
| `ease-leave` | `cubic-bezier(0.5, 0, 0.9, 0.4)` | Things that go away. |

**In Tailwind,** `packages/ui` will map these with `@theme inline`, for example `--color-wall: var(--wall)`. Tailwind's own colours, shadows and corner sizes are switched off, so only ours can be used.

---

# Part 3. Components

Each has a live example and its rules in `design/project/components/<Name>/`. The examples are HTML and CSS. The working React versions are built in stage S1.

| Group | Component | In one line |
|---|---|---|
| Pressing | `Button` | A press of the thumb into clay. |
|  | `Talk` | The talk bar. |
| Entering | `Field` | Name above, help below, one column on phones. |
|  | `Choice` | Pick one, pick several, or turn on and off. |
| Speaking | `SpokenLine` | What the patient says, on a strip of paper. |
|  | `BodyCue` | What the patient's body does, in words. |
|  | `YourWords` | What the app heard, before it is sent. |
| Progress | `Garland` | The conversation as a string of marigolds, one for each turn. |
|  | `DebriefPoint` | One thing to work on. |
|  | `PathNotTaken` | The same moment, with the better choice. |
|  | `Door` | A visit waiting for a trainee. |
| Working | `Table` | Trainer and centre lists. |
|  | `Tag` | A state, as an icon and a word. |
|  | `Navigation` | On laptops the dado turns into the left side: 232px, with the wall line on its right edge. |
|  | `StageNode` | One moment in a scenario, on the studio's map. |
|  | `Finding` | Something the checker found. |
| Copilot | `Copilot` | The Copilot is a clay house sparrow with a marigold garland. |
|  | `CopilotSparrow` | The visible cursor. |
| Telling | `Notice` | Something the person must know now, in the place it matters. |
|  | `Dialog` | Used only for actions that need a person's click, listed in design section 14.5. |
|  | `Toast` | Confirms something finished. |
|  | `Waiting` | A clay lamp with three flames, swapped 6 times a second like stop-motion. |
|  | `Empty` | A place with nothing in it yet: one clay object from the house, what will appear, and the way to start. |

**Drawn with the screens, in `05-screens/html/screens.css`:** menu, sheet for phones, date picker, search, camera light, bars, scenario map, and the ledge where the Copilot rests on laptops. **Not designed yet:** audio player for "listen again".

---

# Part 4. The clay house: quality standard

Tanuj asked for better pictures than the first draft. The ones in `design/art/renders/` are the standard, approved on Day 0. Anything made in 3D later is compared with them side by side.

## What changed

| | First draft | Now |
|---|---|---|
| Mr. Joshi | A very large head, ball hands | Adult proportions, wrinkles, eyelids, knuckles and nails, combed hair, spectacles |
| Clothes | Smooth tubes | Pressed folds at elbow, lap and knee; a knitted sweater with ribbed edges |
| Feeling | Mostly pose and light | Brows, eyelids, mouth, shoulders, hands and gaze change too |
| Room | Plain walls and flat tiles | Uneven plaster, patterned cement tiles, a godhadi quilt, steel tins, a radio |
| Light | Soft light | Low sun through the window bars, falling on the wall behind him |

## How a piece is made

| Step | How | In `sculpt.py` |
|---|---|---|
| 1. Build | Soft forms along a skeleton | `ball`, `limb`, `curve`, `tube` |
| 2. Fuse | Joined into one skin, like clay | `fuse` |
| 3. Press | Lines, folds and wrinkles pushed into the surface | `press` |
| 4. Make uneven | Small lumps, so nothing is perfect | `lumps` |
| 5. Finish | Clay material with fine grain and fingerprints | `clay` |
| 6. Compare | Same camera, next to the standard | `home.py` |

## Bringing it to a phone: proven on one phone

These are still pictures. The room behind them has about 1.5 million faces, far too many for a phone. So detail moved from shape into pictures. Built in S1-12.

| Part | Method | Limit |
|---|---|---|
| Room | Light baked twice, wary and trusting, into two pictures. The mood number blends between them | 45,000 triangles; two 1024px light pictures |
| Mr. Joshi | Fine wrinkles, folds and knit baked into one surface picture; one moving light and a soft shadow | 40,000 triangles; one 1024px set |
| Small objects | Shared picture sheet | Counted with the room |
| Phones that cannot keep up | These same renders as still pictures, with cross-fades | Measured at 29 to 90 KB each for the four views |

The totals stay inside section 12.1 of the system design: 110,000 triangles drawn, counting his shadow, and 1.5 MB a room. On a Motorola G77 Power it ran at 89 frames a second. No weaker phone was tried. **The moving version looks somewhat simpler than these stills:** less skin grain, plainer metal, no soft focus.

## Still to be made

| For | Pieces |
|---|---|
| S1 | Mr. Joshi with a skeleton and 14 poses; the room, baked |
| S2 | The rest of the sparrow's moves: turning, hopping, carrying |
| S3 | Mouth shapes; the daughter and her kitchen; the fall scene |
| S5 and S6 | Remaining rooms and people; the view from his seat |

---

# Part 5. Checks

## Done on Day 0

| Check | Result |
|---|---|
| Contrast of the named pairs, by `design/build/build_tokens.py` | Pass |
| Claude looked at all 23 components in day and evening, 900px wide | Faults found and fixed: an unreadable link on paper in the evening, a missing error border, an untidy wall texture |
| The system in use | The 90 screens in `05-screens/` |
| Rebuilding the tokens and components with the scripts in `design/build/` | Gives the same files |
| Size of all 16 clay pictures together | About 116 KB |
| Size of fonts | English 72 KB. Hindi or Marathi about 287 KB more, loaded only for that language |

## Planned, to be built in stage S1

| Check | Will fail the build |
|---|---|
| Lint rule against colours, sizes and times typed by hand | Yes |
| Screenshots of every component in two themes and three languages | Yes, if changed without approval |
| 200% zoom and 360px width | Yes |
| Keyboard, screen reader names and reduced motion | Yes |
| Sizes of fonts and pictures | Yes |

**Not checked yet:** more than one real phone, real screen readers, Marathi in every component, and anyone's opinion but Claude's.

---

# Change log

| Version | Day | Change | Reason | Approved by |
|---|---|---|---|---|
| 1.0 | Day 0 | First version | – | Tanuj |
| 1.5 | Day 4 | The sparrow stands beside a control at the very top of a page, and may stand beside a critical button | Its head was cut off there. At a critical button it covered part of the question that somebody must read before pressing | Agreed by the lead |
| 1.4 | Day 1 | Figures move at the full rate; only blinks, breath and the clay's surface stay on twos. Part 4 is proven on one phone, with 40,000 triangles for Mr. Joshi | Tanuj compared three rates on his phone and chose this one | Tanuj, with the lead |
| 1.3 | Day 1 | Marathi names its own Tiro file first. Talk says "Let go to finish" and "Press again to finish"; Break stays while listening goes on after a quick press, and is short on phones | The Hindi letters were used for Marathi; the words differed from the screen PracticeListening; a break must always be within reach | Tanuj |
| 1.2 | Day 0 | The Copilot's hand is replaced by a sparrow. The carer in Through their eyes is redrawn in daylight. Suman's photograph has a face. The lamp and the open door now move. A rule against body parts and frightening pictures | Tanuj's review | Tanuj |
| 1.1 | Day 0 | Round choices no longer stretch inside a field on working screens; the first cell of a chosen table row is coloured too. Two pictures of the carer added for Through their eyes | Faults found while drawing the screens. No rule, colour or word changed | Claude, within the approved design |
