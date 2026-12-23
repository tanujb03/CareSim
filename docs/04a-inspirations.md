# CareSim: Inspiration Study

| | |
|---|---|
| Version | 2.0 (replaces 1.0) |
| Written | 23 December 2026 |
| Status | **Approved by Tanuj:** the direction "a handmade home", and the final cut in section 2 |
| Rule | We borrow ideas, never artwork, code, text, fonts or characters. Where an inspiration conflicts with what CareSim needs, CareSim wins |
| Next | `04-design-system.md` is written from this file |

**How each one was seen.** *Seen* means I opened it and looked. *Partly seen* means I got past the loader but not through the whole thing. *Reported* means I know it only from published write-ups, so it must not be copied from in detail until someone has looked.

---

## 1. What we need from a look

| Need | Why |
|---|---|
| Unforgettable in ten seconds | Visitors decide quickly |
| Warm and human | It is about caring for someone's father |
| Clearly Indian, without clichés | It is made for Indian trainees and centres |
| Readable in English and Devanagari | Four tested languages |
| Calm on working screens | Trainers use it for hours |
| Light | Trainees use ordinary phones |
| Respectful | Dementia is not a game |

---

## 2. The cut

Each inspiration has one job. If two would do the same job, only the better one stays.

| Level | Inspiration | Its one job in CareSim |
|---|---|---|
| **Heavy** | **Messenger** (Abeto) | How a small living world behaves: light, residents, paper dialogue, sound by place, tiny download |
| **Heavy** | **Sleep Well Creatives** | The surface: cream paper, grain, few colours, elegant type beside plain type |
| **Heavy** | **Krishnanagar clay figures** (craft, not a website) | What our people look like: ordinary Indians at everyday work, closely observed |
| **Medium** | **The Secret Annex** | How to walk through a real home with respect |
| **Medium** | **Bruno Simon** | The opening: darkness, then one small pool of light |
| **Medium** | **Linear** | Trainer and centre screens: dense, but quiet |
| **Light** | **Lando Norris** | A line that draws itself, for the garland |
| **Light** | **Family** | Panels that grow out of what you pressed, for the Copilot and debrief |
| **Light** | **n8n** and **tldraw** | The scenario graph: steps you can open and follow; tools that stay out of the way |
| **Light** | **Before Your Eyes** (game) | Using your body, through a camera, as part of the story |

Everything else in section 5 is either already covered by one of these or does not fit.

---

## 3. Messenger, studied closely

https://messenger.abeto.co, by Abeto. Seen. It won Awwwards Developer Site of the Year for 2025. You deliver messages between people on a very small planet.

| What I saw | Detail | What CareSim does with it | Fit |
|---|---|---|---|
| Few colours | Teal runs through sky, walls and shadow. Yellow is saved for the button | Same discipline: teal walls, terracotta, and marigold saved for progress | Take |
| Flat colour with broken ink outlines | Lines look inked by hand and do not close perfectly | Not outlines, since ours is clay. But the same lesson: **imperfection is what makes it look made** | Adapt |
| Residents with their own lives | People play, work and wait whether or not you talk to them | The room lives without you: fan, curtain, radio, a neighbour's pressure cooker | Take |
| Speech on tilted paper | A paper box, slightly turned, with a coloured name tag | Mr. Joshi's lines on a strip of paper with a name tag | Take |
| Different sound in each place | A separate quiet recording for city, forest, beach and others, each under 100 KB | One recording per room, plus small sounds | Take |
| Paper-tile buttons at the edges | Four small icon tiles; the middle stays empty | Practice screen keeps its few controls at the edges | Take |
| Slanted wipe between scenes | Fast, playful | A door opening instead. Slower, and ours | Adapt |
| Chunky 3D title | Letters stand on the planet | The word "CareSim" in clay, once, on the landing page | Light |
| Very small | Reported 5.9 MB, 3.6 MB on phones; about 25 draw calls | Proof that a rich world can be light. We aim below 3 MB for the first room with code | Take as a target |
| Everything drawn in WebGL, even text | Consistent look | **Do not take.** Screen readers cannot read it, and Hindi and Marathi letters would not join correctly | Reject |
| Walking around with arrow keys | Third-person exploring | **Do not take.** The trainee should be talking, not driving | Reject |
| Cute mood | Light-hearted world | **Do not take.** Our subject needs more dignity | Reject |

---

## 4. The others in the cut

| Inspiration | Seen? | What I saw | What we take | What we leave |
|---|---|---|---|---|
| **Sleep Well Creatives** https://sleep-well-creatives.com | Seen | Cream `#FEF1D0` with grain over everything; almost one other colour; a narrow serif for feeling and a plain sans for information; one emblem used as loader, logo and guide | Paper, grain, restraint, the two-voice type, one travelling emblem (our marigold) | The spinning tunnel, which could make people dizzy |
| **Krishnanagar clay figures** https://collections.museumsvictoria.com.au/articles/2796 | Reported | Over 200 years of small, lifelike figures of ordinary people at work, from Ghurni in West Bengal | Real proportions, real clothes, worn hands, posture that tells a story. It also gives the style a genuine Indian root | The name. It is a protected Geographical Indication, so we say "inspired by" |
| **The Secret Annex** https://www.annefrank.org/en/anne-frank/secret-annex/ | Partly seen | Dim real rooms, a simple "Step inside", a quiet tone | Entering a home as a guest. Objects that hold memories. Silence | Photographic realism |
| **Bruno Simon** https://bruno-simon.com | Seen | Darkness, then a small lit circle holding a tiny finished scene; handwritten "Click to start" with an arrow | The opening pool of light; handwritten hints on the first visit only | Driving, and all game controls |
| **Linear** https://linear.app/now/behind-the-latest-design-refresh | Seen (their design write-up) | Their stated principle: navigation is dimmed so work stands out; fewer icons; softer, fewer dividing lines | Trainer queue and tables: dim navigation, few icons, few lines, keyboard shortcuts | Black theme and cool look |
| **Lando Norris** https://landonorris.com | Seen | His signature draws itself; the page changes mood between sections; two typefaces in one headline | The garland thread draws itself; page colour follows the time of day | Neon and speed |
| **Family** https://benji.org/family-values | Seen (the designer's essay) | "Trays" that expand and shrink as needed; features appear when relevant | Copilot opens out of its button and shrinks to a bar; debrief points open in place | Delight for its own sake on work screens |
| **n8n** https://n8n.io | Seen (home page) | Dotted canvas; the promise that you can open any step and see what it does | The scenario graph: press any step to see its rules in plain words | – |
| **tldraw** https://tldraw.com | Seen | An empty canvas; tools in one small bar at the bottom | Studio tools in one bar; the graph gets the space | Free drawing |
| **Before Your Eyes** | Reported | A story that moves on when your webcam sees you blink; won a BAFTA | Confidence that a body action can carry emotion. Ours is lowering yourself to someone's level | Involuntary control. Ours is always a choice, with a button |

---

## 5. Everything considered

| Inspiration | Seen? | Known for | Decision |
|---|---|---|---|
| Summer Afternoon https://summer-afternoon.vlucendo.com | Seen | Soft painted light, calm sound; same maker as Messenger | **Covered** by Messenger. Look again when tuning daylight |
| The Boat https://www.sbs.com.au/theboat/ | Partly seen | Ink, rain and sound; asks you to use headphones | **Covered.** Keep one idea: a short "best with sound" line |
| LUCERRÁ https://lucerra.co | Seen | A Mumbai studio; one glowing object in a red desert, tiny type | **Covered** by Bruno Simon. Shows the level of local studio work |
| Igloo Inc https://igloo.inc | Loader only | One material, done beautifully | **Covered** by our clay study |
| Oryzo | Loader only | A whole page about one simple object | **Dropped.** We have a person, not a product |
| Cartier Watches & Wonders | Reported | One small room for each item | **Later.** A model for the scenario library once there are eight rooms |
| Hubtown https://hubtown.co.in | Reported | An Indian property site at international level | **Dropped.** Luxury mood is wrong for us |
| Explore Primland | Reported | A painterly 3D landscape you travel through | **Dropped.** Large outdoor world |
| Shopify Editions | Reported | Many features told as one story | **Covered** by our "one day in the house" |
| These Memories Won't Last | Blocked: its security certificate is invalid | A web comic about a grandfather with Alzheimer's, where the page itself fades | **Idea only.** Words fading, for Through their eyes |
| Virtual Dementia Experience (Dementia Australia) | Reported | Training that shows dementia from inside | **Idea only.** Confirms Through their eyes has serious precedent |
| Somewhere in This Fog of Memory | Reported | Memory as a place | **Dropped.** Too abstract |
| Every Last Drop | Reported | One day told by scrolling | **Covered** by our own scroll |
| IVRESS, Iventions, 14islands | Reported | Polished 3D brand sites | **Dropped.** No job left for them |

---

## 6. Every need, and where its answer comes from

"Ours" means no inspiration does it, so it is original to CareSim.

### 6.1 Screens

| Screen | The moment | From |
|---|---|---|
| Landing | A pool of light opens on Mr. Joshi. He looks up. You speak | Bruno Simon, and ours |
| Landing, scrolling | One day passes in the house; page colour follows the sun | Sleep Well, Lando Norris, and ours |
| Sign-in | A door, slightly open, light behind it. It opens when you are in | Secret Annex, and ours |
| Trainee home | Your own door, with garlands of finished practice above it | Ours |
| Briefing | A note on the wall by the door: who he is, what to remember | Messenger's paper |
| Practice | The room warms or cools with every line. Controls only at the edges | Messenger, and ours |
| Debrief | The conversation as a garland; touch a flower to open that line | Lando Norris's line, Family's panels, and ours |
| Path not taken | A second, pale thread beside yours | Ours |
| Through their eyes | The camera turns and you are in his seat. Words fade as they are spoken | Fading-memory works, and ours |
| Studio | The scenario as a map you can open step by step; the swarm pours through it | n8n, tldraw, and ours |
| Trainer queue | Quiet paper cards. Only safety carries red | Linear, Sleep Well |
| Centre pages | Plain tables and simple charts. Fast | Linear |
| Copilot | A clay sparrow on the wall line; it flies across the real screen and taps with its beak | Family, and ours |
| Waiting | A diya flickers. Nothing spins | Sleep Well's emblem loader |
| Empty screens | A clay object that suits the page: an empty stool, a closed book | Messenger's small objects |
| Errors | The radio crackles. Plain words, one next step | Ours |

### 6.2 Qualities

| Quality | From | Our rule |
|---|---|---|
| Material | Krishnanagar figures | Fingerprints and small dents; never shiny plastic |
| Movement of clay | Stop-motion film | 12 poses a second for clay; everything else smooth |
| Movement of interface | Family | A thing grows from where you pressed and returns there |
| Light | Bruno Simon, Summer Afternoon | Light carries mood. One window, one lamp |
| Colour | Messenger, Sleep Well | Five colours. Marigold only for progress and the Copilot. Red only for safety |
| Type | Sleep Well | One voice for feeling, one for information |
| Sound | Messenger | One quiet recording per room. Off until the first press |
| Empty space | Secret Annex, Linear | Silence is allowed |
| Weight | Messenger | First room with its code: under 3 MB |

---

## 7. The approved direction: "a handmade home"

Everything looks shaped by hand from clay, set on warm paper, and lit by the time of day.

**Where it is used, and where it is not**

| Place | How much |
|---|---|
| Landing, practice, debrief, Through their eyes | Fully: 3D clay, paper, light and sound |
| Sign-in, trainee home, briefing, empty and waiting screens | One clay object or picture each |
| Studio | Paper and type, with small clay markers on the graph; full motion only in the swarm |
| Trainer queue, tables, settings | Paper colour, type and spacing only. No 3D, no grain behind small text |
| Copilot | Always clay: the sparrow, on every screen where it is allowed |

**First palette, from the draft room.** Replaced by the one in `04-design-system.md`, which Tanuj approved on Day 0.

| Name | Colour | Used for |
|---|---|---|
| Paper | `#FBF1DE` | Backgrounds |
| Ink | `#2A1B14` | Text |
| Wall teal | `#2F6E6A` | Trainer and centre accents, calm areas |
| Terracotta | `#B8552F` | Main actions |
| Marigold | `#E0A12F` | Progress and the Copilot |
| Towel red | `#C23B2A` | Safety only |

**Type to test.** All free, under the Open Font License, and confirmed available.

| Role | First choice | Why |
|---|---|---|
| Feeling: headlines, the patient's words | Tiro Devanagari Hindi and Tiro Devanagari Marathi, with their own Latin letters | A literary face, drawn separately for each language. Hindi and Marathi shape some letters differently |
| Information: everything else | Anek | One family across many Indian scripts, so Beta languages will match |
| Handwritten hints | Kalam | Handwriting in both scripts |

---

## 8. Risks

| Risk | Rule |
|---|---|
| Looks like a children's app | Adult proportions, real typography, restrained colour, no bouncing |
| Decorates illness | Mr. Joshi is dignified in every pose |
| Indian clichés | Everyday objects from real homes: steel tumbler, wall calendar, floor tiles, radio |
| Beautiful but slow | Size limits in the design document fail the build |
| Looks like Messenger | Different material, different camera, different subject, ordinary HTML text. Compared side by side before launch |
| Too many ideas at once | One job per inspiration, as in section 2 |

## Sources

| Fact | Source |
|---|---|
| Sleep Well Creatives, Cartier | https://www.utsubo.com/blog/best-threejs-websites-2026 |
| Awards for Bruno Simon and Lando Norris | https://futurists.in/10-best-award-winning-websites-of-2026/ |
| Page sizes for Messenger and others | https://dappasol.com/guides/immersive-website-examples/ |
| Krishnanagar figures and their protected name | https://www.thestatesman.com/cities/kolkata/krishnagar-clay-doll-bags-gi-tag-gives-much-needed-protection-to-ghurni-artisans-1503612631.html |
| Before Your Eyes | https://www.gamedeveloper.com/marketing/a-seven-year-blink-of-an-eye-before-your-eyes-s-dev-woes-deconstructed |
| Colours, fonts and behaviour marked *Seen* | The live pages, 23 December 2026 |
