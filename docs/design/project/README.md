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

Everything in the house is built and lit in Blender from the scripts in `art/`. The set in **Clay** below is ready to use.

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
