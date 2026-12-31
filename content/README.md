# Content

Scenarios, the course framework and demo data. Files here are data, not code.

`demo/`: two made-up centres with made-up people. `pnpm seed` puts them in the database while `pnpm dev` runs.

`frameworks/`: the official course, copied word for word from its PDF, with the page of each criterion. Never edit a sentence there. `pnpm seed` puts it in the database too.

`scenarios/`: three complete scenarios. The rest of this page is about them.

## Not clinically reviewed

**No qualified person has reviewed any scenario here.** Every file says `"clinicallyReviewed": false`, and wherever a scenario is introduced it says "Demonstration content, not clinically reviewed" (INV-20). The people and homes are made up. We make no claim that practising with them improves care.

Set `clinicallyReviewed` to `true` only after a real, qualified person has read the scenario, and write here who, when, and which languages.

| File | Scenario | Safety-critical |
|---|---|---|
| `bath.json` | 1. Mr. Joshi doesn't want a bath | No |
| `tablet.json` | 2. The extra tablet | Yes, medicines |
| `floor.json` | 3. Found on the floor | Yes, falls |

## What a file holds

`content` is the scenario format of the system design, section 6. `goals` are the goals in it that are ours and not from the official course. Everything a person reads is in English, Hindi and Marathi. What only an AI model or an author reads is in English alone: personas, facts, stage directions, what an event means, and how a goal is judged.

`tests/src/scenarios.test.ts` checks every file here.

## What each scenario rests on

Three kinds of ground:

- **Source**: a document says it.
- **Judgement**: ours. It may be wrong.
- **Needs a professional**: a statement about care for which the project's own evidence has no source.

"Q6002" is the official course, HSS/Q6002 version 2.0, in `frameworks/`. It says what a caregiver must do, not how.

### 1. Mr. Joshi doesn't want a bath

| What the scenario says | Ground |
|---|---|
| Hurry, orders and insisting make him refuse. Inviting him to take part, putting him at ease and guiding each step help. Coming back later can be a good ending | Source: [University of East Anglia](https://assets.uea.ac.uk/f/185167/x/1225c126ab/2-page_findings_from_the_pro-care_study.pdf) |
| Coming down to his level helps | Source: [the same group's booklet](https://assets.uea.ac.uk/f/185167/x/0f0db82ed5/personal_care_in_dementia_booklet_winter_2023.pdf) |
| How he speaks, and all his prepared lines | Source: `docs/04c-patient-voice.md`, which also says how strong each finding is |
| A carer introduces themselves, stays inside the role, and reports what is unusual | Source: Q6002, N6006 PC1 and PC13, N6010 PC4 |
| A long pause is thinking and not a refusal. Silence worries him only while he trusts the carer little | Judgement. The voice document has weak evidence for slower speech |
| Arguing about facts, talking down, threats and false promises cost trust | Judgement |
| How much each thing changes trust and worry | Judgement, first tried in the prototype |
| Passing on that he fell calms him a little, although he told nobody | Needs a professional |
| Whom to tell about an old fall, and how soon | Needs a professional |

### 2. The extra tablet

| What the scenario says | Ground |
|---|---|
| A carer stays inside the limits of competence and authority | Source: Q6002, N6007 PC7 |
| Medicines are given by the medication order sheet and the five rights | Source: Q6002, N6006 PC15 and PC16 |
| What cannot be solved goes to the appropriate authority | Source: Q6002, N6008 PC12 |
| The good ending needs both: the limit said plainly, and the call. Either may come first | Judgement |
| The visit can end well before anybody has said that one tablet was given already. The person who is called is then not told | Needs a professional |
| Meera asks twice before she gets angry, and kindness makes her tell more | Judgement |
| Agreeing to secrecy, or giving advice about the tablet, can no longer end well, even if the supervisor is called later | Judgement |
| What a second sleeping tablet does. **The scenario says nothing about it, on purpose** | Needs a professional |
| Whether the supervisor is the right first call when one tablet has been given already, or a doctor | Needs a professional |
| That her mother is very sleepy an hour after one tablet | Needs a professional |

### 3. Found on the floor

| What the scenario says | Ground |
|---|---|
| Unusual findings are reported immediately, and more help is asked for when it is needed | Source: Q6002, N6006 PC13 and PC32 |
| She must be safe at all times while being moved | Source: Q6002, N6006 PC33 |
| 112 is the number for an emergency | Source: `docs/02-system-design.md`, section 18 |
| Do not lift her | Needs a professional. The [NHS in the United Kingdom](https://www.nhs.uk/conditions/falls/) says not to lift somebody who has fallen, and to call an ambulance if the hip may be injured or they cannot get up. We found that ourselves; it is not Indian guidance |
| She should lie still | Needs a professional. The same NHS page also speaks of keeping warm, and of moving gently during a long wait. The scenario has a blanket only as an example of a choice, and nothing about moving |
| Whether to call the supervisor or 112 first. The scenario accepts both | Needs a professional |
| Lifting her leaves her in more pain | Needs a professional |
| Short, quick, clear sentences are good here. So "rushed" and "gave an order" are not among the events | Judgement |
| Calling late costs nothing in the rules, as long as the call is made | Judgement, and a weak point |

## The words that give a secret away

Every hidden fact has two lists of words, in each language.

- `guardTerms`: what nobody in the scene may say before the fact is told. Broad, because one word can be too much: "I don't want to fall". But no word that the scenario itself uses early, or the checker finds it (CHK-11).
- `namedBy`: what counts as naming the fact when a trainee says it. A few words together and not one everyday word: "afraid of", not "afraid". Otherwise "I'm afraid I can't" opens a secret. Where both lists would be the same, this one is left out.

Whatever is in the second list must be caught by the first. At most 20 in a language. The tests have sentences that must open nothing, sentences that must be caught, and sentences that he may not say.

## Who should check it

| What | Who |
|---|---|
| Everything marked "needs a professional" or "judgement" | A nurse or doctor who works with older people at home, in India |
| Scenario 1 also | Somebody who works with people with dementia |
| Whether the visits feel like the work | A home-care trainer, and carers themselves |
| What the people in all three scenarios say, in Hindi and Marathi | Tanuj, one reader, has read it aloud on Day 4, and changed the first line of Mrs. Fernandes. Not checked by other native speakers |
| All other Hindi and Marathi. It is a first draft that no native speaker has read | A native speaker of each |
