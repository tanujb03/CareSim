# CareSim: Libraries and Free Resources

| | |
|---|---|
| Version | 1.0 |
| Written | 23 December 2026 |
| Purpose | Everything found that could make CareSim look or feel remarkable, and the decision on each |
| Authority | The final list is `02-system-design.md` section 3. This file explains how it was reached |

**How a library gets in.** It must do a job in our spec, be free to use in a public product, work with our versions, and be worth its size. Being impressive is not enough.

**Sizes** are compressed kilobytes, measured by building each one alone, without React, Three.js or GSAP. The chosen ones marked *built* were compiled together in one Next.js 16.5 app with Three.js 0.187 and React 19.3, with no errors and no known vulnerabilities.

---

## 1. Chosen

| Library | Version | Licence | Size | Job | Checked |
|---|---|---|---|---|---|
| Three.js, React Three Fiber, Drei, Postprocessing | 0.187, 9.8, 10.7, 3.2 | MIT | Up to 500 KB, loaded separately | The clay home | Built |
| three-custom-shader-material | 6.4 | MIT | 4 | Puts our clay surface on Blender models, keeping light and shadow | Built, with a 12-poses-a-second test shader |
| claymation, claycore (**ideas and small parts, adapted**) | 1.2, no release | MIT | Our own code | Fingerprints, surface shift, stop-motion clock. See section 2 | Read and compared |
| wawa-lipsync | 0.0.2, pinned | MIT | 2 | Mouth moves with sound, in any language | Built. Quality to be tested in SP-1 |
| howler | 2.2 | MIT | 10 | Room sound and effects | Built |
| Motion | 15.0 | MIT | 39 | Interface transitions | Built |
| GSAP and Lenis | 3.15, 1.3 | GSAP's own free licence; MIT | Lenis 7 | Landing scroll only | Built |
| rough-notation | 0.5 | MIT | 4 | Hand-drawn underline on the exact quote in the debrief | Built |
| perfect-freehand | 1.2 | MIT | 2 | The garland's thread, thick and thin like real string | Built |
| React Flow and dagre | 13.1, 3.1 | MIT | 86 and 17 | Scenario graph, tidied automatically | Built |
| Radix UI | 1.9 | MIT | 41 for four parts | Dialogs, menus and tooltips that work by keyboard | Built |
| Sonner | 2.0 | MIT | 10 | Short messages | Built |
| TanStack Query, Zustand | 5.108, 5.1 | MIT | 10, 1 | Server data; small shared state | Built |
| Recharts | 3.11 | MIT | 129 | Centre charts. Loaded only there | Built |
| Comlink | 4.4 | Apache-2.0 | 2 | Checker and swarm off the main thread | Built |
| MediaPipe Tasks Vision | 1.5 | Apache-2.0 | Loaded only with consent | Camera | Not yet |

---

## 2. The clay look

Two open projects do almost exactly what we want.

| | claymation | claycore |
|---|---|---|
| Maker | fournarin | Kunal Siyag |
| Licence | MIT | MIT |
| Method | Builds shapes from formulas; can export models | A clay material with thumbprints and tool marks |
| Best idea | Models sculpted entirely in code | A pose clock at 12 a second, and surface that shifts with each pose |
| Three.js version | About 0.162 | 0.170 |
| Published package | Yes | No |

**Decision:** neither is installed. Both target older Three.js versions, and we already build our figures in Blender. We write one small clay material and one pose clock for our own models, learning from both, and keep their licence notices beside any adapted code. This also keeps it small and fully understood.

---

## 3. Kept in reserve

Good, but not needed yet. Each has a clear trigger.

| Library | Licence | Size | Use it if |
|---|---|---|---|
| Paperlab: real 3D paper that folds and peels | Apache-2.0 on npm; its website now sells a paid version | 196 | The debrief's opening needs a real folding letter, and simple CSS folding looks poor |
| Paper Shaders | Apache-2.0 | 31 | A still grain picture is not good enough for paper |
| cmdk | MIT | 21 | Staff ask for a command menu. The Copilot may make it unnecessary |
| Motion Primitives, Magic UI, Animate UI, Kokonut UI, Cult UI | MIT, some with a no-resale clause | Copied per part | One interface detail is quicker to adapt than to write. Restyle fully; no part may look like its demo |
| three-mesh-bvh | MIT | – | Pressing objects in the room becomes slow |
| detect-gpu | MIT | – | Our own 2-second speed test proves unreliable |
| troika-three-text | MIT | – | Never for speech. Only for decorative Latin text in 3D |
| Rive, dotLottie | MIT | – | A designer supplies files in those formats |
| Leva, r3f-perf | MIT | Development only | Tuning light and speed. Install during the art track |

---

## 4. Rejected

| Library | Why |
|---|---|
| CopilotKit | More than doubled the page size, with 9 high-severity warnings. Tanuj approved dropping it |
| TalkingHead | Realistic avatars. We chose clay |
| Rapier physics | Nothing in the room needs to fall or bounce |
| React Bits, Aceternity | Very recognisable. The same effects appear on many sites |
| canvas-confetti | Celebrating is the wrong tone here. We have marigolds |
| Smooth cursor trails for users | Slows real work. Only the Copilot's sparrow has a trail |
| Three.js 0.188 | Does not install with the current Postprocessing library |
| Anything needing WebGPU | Not on every phone our trainees use |

---

## 5. Free artwork and sound

| Source | Licence | Use for | Rule |
|---|---|---|---|
| Poly Haven, ambientCG | CC0 | Clay, plaster, cloth and floor textures; light references | Resize to 1K before baking |
| Kenney, Quaternius | CC0 | Placeholder objects while building | Replace before launch; the style is recognisable |
| The Base Mesh | CC0 | Starting shapes for figures and hands | Reshape by script |
| MakeHuman / MPFB | CC0 bodies | Correct human proportions | Reference only, then simplify to clay |
| Mixamo | Free for commercial use; needs an Adobe account | Movement reference: sitting, turning away, reaching | Tanuj downloads by hand. Do not share the raw files publicly |
| Poly Pizza | Mostly CC BY | Rare objects | Credit every item |
| Freesound | Different for each file | Ceiling fan, pressure cooker, radio, birds, traffic | CC0 files only |
| Sonniss game audio bundles | Free for commercial use | Cloth, paper and footsteps | Do not republish raw files |
| Sarvam Bulbul v3, a speech service. Read on 27 December 2026 | Ours to use in the app, also with free credit. Not to be handed out as files on their own | Mr. Joshi's prepared lines | Files stay out of the public repository. Say that the voice is made by a computer. ₹3 for 1,000 characters, ₹100 free. `04c-patient-voice.md`, section 3 |
| Gemini 3.8 Flash TTS, voices described in words. Read on 27 December 2026 | Google claims no ownership of what it makes, and its pages do not forbid playing or storing it. They do not allow it in so many words either | Trying voices for Meera and Mrs. Fernandes | Free without a card, 3 lines a minute and about 10 a day. Google may read and use what is sent, so only made-up lines. Apps for adults only; not in clinical practice; people in the EEA, the UK and Switzerland may be served only from the paid plan. Say that the voice is made by a computer. Files stay out of the public repository |

**Every outside file is listed in `art/CREDITS.md`** with source, licence and date. A test fails if a file in the art folder is missing from the list.

**Best made by us:** a steel tumbler, wall calendar, floor tiles and switchboard. Free Indian household models are rare, and these details are what make the home real.

---

## 6. Fonts

All under the Open Font License.

| Font | Normal file size | Decision |
|---|---|---|
| Tiro Devanagari Hindi, Tiro Devanagari Marathi | 97 KB and 96 KB, plus 26 KB Latin | Feeling voice |
| Anek | Two fixed weights: 92 KB each in Devanagari. The adjustable version is 252 KB, or 216 KB cut to the weights we need. Latin 44 KB | Information voice. Use two fixed weights for Devanagari and the adjustable file for Latin |
| Kalam | 107 KB Devanagari, 22 KB Latin | Hints only, loaded late |
| Mukta, Baloo 2, Rozha One | – | Fallbacks if Anek or Tiro fail in testing |

---

## 7. Where the "crazy" really comes from

| Moment | What makes it work | Library's share |
|---|---|---|
| Mr. Joshi looks up | Pose, timing and light | Small |
| The room warms as he trusts you | Our rules engine driving light and colour | Small |
| 2,000 trainees pour through the map | Our engine and one point shader | Medium |
| The garland draws itself | perfect-freehand and Motion | Medium |
| The Copilot's sparrow | Our control list | Small |

Libraries save time on parts nobody remembers. The parts people remember are ours.
