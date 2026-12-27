# CareSim: The Patient's Voice

| | |
|---|---|
| Version | 1.5 |
| Written | 23 December 2026 (Day 0). Changed on Day 3: one listener instead of five. On Day 4: a ready voice instead of a described one, because Tanuj heard every sample of the described voices, and none sounded Indian. Later on Day 4: section 6, voices for Meera and Mrs. Fernandes |
| Status | **Voice chosen by ear on Day 4:** Sarvam Bulbul v3, speaker `rahul`. 40 lines are made and chosen by ear, one by one |
| Rules | Design document section 15.2 and INV-23 |
| Tanuj's turn | Nothing now |

## 1. Who we are listening for

Mr. Joshi, about 75, a retired schoolteacher from Pune. He has dementia, but he is not a caricature of it.

| Quality | Yes | No |
|---|---|---|
| Age | Slightly rough, a little breath in it | Shaking or croaking |
| Pace | Slow, with pauses where he searches for a word | Slow like a robot |
| Mood when refusing | Guarded, tired, a little proud | Angry shouting |
| Mood when trusting | Softer, lower, almost amused | Cheerful |

## 2. What was considered

| Option | Real older person? | Allowed? | Decision |
|---|---|---|---|
| IndicVoices-R recordings: Hindi, Marathi and others, with an age group for each speaker. The project's age groups include over 60 | Yes | The licence is open (CC BY 4.0) and speakers agreed to be recorded. The published consent does not mention copying a voice | **Not used to copy a person** |
| Mozilla Common Voice, Marathi | One speaker in their sixties, 64 clips | Public domain, but identifying speakers is forbidden, and copying is not mentioned | **Not used** |
| IndicF5, copying from a sample | Whoever is in the sample | Its terms allow only voices with explicit permission | **Tried, sounded foreign.** Not used |
| Indic Parler-TTS, a voice described in words | No. Belongs to nobody | Apache-2.0 | **Tried, sounded foreign:** Tanuj heard every sample, and none sounded Indian |
| Sarvam Bulbul v3, a ready voice of a speech service | We don't know. The service does not say who stands behind `rahul` | Its licensing page, read on Day 4, allows published apps, also with free credit. Its terms do not allow handing out the files on their own | **Chosen** |
| A voice artist or volunteer over 65 | Yes | With signed permission | **Better, if found.** Section 5 |

## 3. How to make it

Tanuj puts the service's key at `%USERPROFILE%\.caresim\sarvam.txt`, encrypted by Windows for his account. In the cloud the script takes it from the environment instead, as `SARVAM_KEY`, and Gemini's as `AI_KEY_GEMINI`. No other place holds them.

| Step | Command | Result | Then |
|---|---|---|---|
| 1 | `node tools/voice-lines.mjs try` | Five lines at three slower paces | Listen. Choose the pace |
| 2 | `node tools/voice-lines.mjs lines` | All lines in section 4.2, in Hindi and Marathi, each at its own pace from `concept/voice/lines.csv` | Listen for wrong or skipped words |
| 3 | The same with `--only hi-03 --again` | That one line anew | The voice varies a little each time, so a file that sounds right is kept and never made again |

The script says the price before it sends anything. All lines, with every trial, cost ₹4.70 of the free ₹100.

**What Tanuj's ear decided on Day 4.** 40 of the 42 lines were kept.

| | Pace | |
|---|---|---|
| Most lines, both languages | 0.7 | His usual pace |
| Hindi refusals: 3, 4, 6 | 0.9 | He is short with you. 5 and 7 stayed at 0.7 |
| Marathi 4, 5, 11, 15, 19, 20 | 0.75 to 0.85 | At 0.7 Marathi often dragged, or left long gaps |
| Hindi 10 and 13 | 0.8, and 0.6 with 1 | "…" and full stops gave wrong pauses. 10 was written with a comma and its pause cut to 0.35 seconds. 13 was made in two parts with 0.4 seconds between them |
| 9, the "hmm" | – | **Left out.** A real "hmm" is a small sound, half a nod. The voice read it out as a word, in six spellings. He looks down in silence instead |

For live replies: start at 0.7 in both languages, try 0.8 where Marathi drags, send no "…" to the voice, and no "hmm". This rests on one listener and 40 short lines.

**The files stay out of the public repository.** The terms forbid handing out the sound on its own, as separate files or samples. Playing it inside the app is allowed. Where the app fetches the files from is decided in S5.

**Test (SP-7).** Tanuj says whether the voice sounds like a real older man, and whether the lines sound natural. Not tested with other listeners.

Wherever he is heard, the app says that the voice is made by a computer.

## 4. How he speaks

One person's ear is not enough, so the first draft was compared with published dialogues and with about 4.5 million written Hindi and Marathi sentences. **Most of the first draft changed.**

### 4.1 Rules

These bind the prepared lines and the live AI replies alike.

| # | Rule | Evidence | Strength |
|---|---|---|---|
| 1 | He says **तुम** to a young carer, never आप | In all four scenes checked in a Hindi dementia toolkit from Canada, the older person uses तुम. Younger relatives answer with आप | Good for Hindi. The scenes are family, not hired carers |
| 2 | **बेटा** appears only once he trusts the carer | In that toolkit it appears in the version of a scene that goes well | Fair |
| 3 | Refusals are short and blunt, often doubled: *नहीं, नहीं* | Same toolkit: "नहीं! नहीं!", "मुझे तंग मत करो" | Good |
| 4 | Simple sentences, few details, slow | A study of 6 Bengali speakers with Alzheimer's found slower speech and simpler sentences | Fair. Small, and another language |
| 5 | He does **not** fill gaps with "वो… वो…" | The same study found *fewer* pronouns, the opposite of English speakers | Fair, as above |
| 6 | Everyday words: गरम, ठंडा; not गुनगुना | An Indian dementia-care site uses गरम and ठंडा for bath water | Fair |
| 7 | In Marathi, he starts with तुम्ही for a stranger, then moves to **तू** and **बाळा** | Reference works describe तू for family and close people | Weak for a man of 75 with a hired carer. **Listeners must judge** |
| 8 | Nothing shows whether the trainee is a man or a woman | Hindi and Marathi verbs change with gender. *पकड़ोगी?* would be wrong for half the trainees | Certain |

**What rule 1 corrected.** The first draft had him saying *मुझे हाथ मत लगाइए* and *आपका नाम क्या बताया?* That is a polite receptionist, not a proud old man.

### 4.2 The lines

**A** = the key words appear in a dementia dialogue. **B** = this wording, or nearly this, was found in ordinary written sentences. **–** = no example found; written by Claude, so listen to these most carefully.

| # | Mood | Hindi | Marathi | Meaning | Hindi | Marathi |
|---|---|---|---|---|---|---|
| 1 | Wary | कौन है? | कोण आहे? | Who is it? | B | B |
| 2 | Wary | कौन हो तुम? | कोण तुम्ही? | Who are you? | B | B |
| 3 | Refusing | नहीं, नहीं। मुझे नहीं नहाना। | नाही, नाही. मला नको आंघोळ. | No, no. I don't want a bath. | A | – |
| 4 | Refusing | नहा लिया मैंने। सुबह ही। | झाली माझी आंघोळ. सकाळीच. | I've had my bath. This morning. | – | B |
| 5 | Refusing | इतनी क्या जल्दी है? | एवढी काय घाई आहे? | What's the hurry? | B | B |
| 6 | Refusing | मुझे तंग मत करो। | मला त्रास देऊ नका. | Don't bother me. | A | B |
| 7 | Refusing | हाथ मत लगाओ मुझे। | हात लावू नका मला. | Don't touch me. | B | B |
| 8 | Hurt | मैं बच्चा नहीं हूँ। | मी काय लहान आहे का? | I'm not a child. / Am I a child? | B | – |
| 9 | Thinking | हम्म… | हं… | Hmm… | – | – |
| 10 | Softer | अच्छा… बैठो। | बरं… बसा. | All right… sit. | B | B |
| 11 | Softer | क्या नाम है तुम्हारा? | नाव काय तुझं, बाळा? | What's your name? | B | B |
| 12 | Opening up | फ़र्श… गीला रहता है वहाँ। | तिथली फरशी… ओली असते. | The floor… it's always wet there. | – | – |
| 13 | Opening up | गिर गया था मैं। वहीं। | पडलो होतो मी. तिथेच. | I fell. Right there. | B | B |
| 14 | Opening up | किसी को बताया नहीं। | कोणाला सांगितलं नाही. | I didn't tell anyone. | B | B |
| 15 | Opening up | सुमन… पानी गरम करके रखती थी। | सुमन… पाणी गरम करून ठेवायची. | Suman… she used to keep the water warm. | – | – |
| 16 | Trusting | पानी ठंडा तो नहीं है? | पाणी गार नाही ना? | The water isn't cold, is it? | – | – |
| 17 | Trusting | हाथ पकड़ो ज़रा मेरा। | माझा हात धर जरा. | Hold my hand a moment. | – | – |
| 18 | Trusting | ठीक है। धीरे चलना, बेटा। | ठीक आहे. सावकाश चल, बाळा. | All right. Go slowly, child. | A | B |
| 19 | Later | अभी नहीं। शाम को देखेंगे। | आत्ता नको. संध्याकाळी बघू. | Not now. We'll see this evening. | – | B |
| 20 | Closing | थक गया हूँ मैं। | दमलो मी. | I'm tired. | B | B |
| 21 | Didn't hear | क्या कहा? | काय? ऐकू नाही आलं. | What did you say? | B | B |

Lines 12 to 15 contain hidden facts. In the public demo that is allowed (INV-01). In real practice they are played only after the rules unlock them.

**What the carer calls him.** *Dadaji* in Hindi and *Ajoba* or *Kaka* in Marathi, with आप or तुम्ही. The briefing says which he likes, and using it counts as `used_respectful_address`.

### 4.3 What research cannot settle

Written sentences are not speech, and many film subtitles are translated. No source we found records older Marathi speakers with dementia. So on Day +12, Tanuj answers two questions for each line:

1. Would an older man at home say this? *Yes, almost, no.*
2. If not, what would he say?

A line stays unless the answer is no. Then Tanuj's wording replaces ours. This depends on one person's ear. The lines stay marked "not checked by other native speakers" until somebody has.

## 5. If a real older voice becomes possible

Local theatre groups, senior citizens' clubs and radio artists are good places to ask. One hour is enough. The permission must be written, in their language, and say:

- the recording will be used to create a computer voice;
- the voice will play a fictional man with dementia, in a public training project;
- where it will be heard, and that others can hear it online;
- they can withdraw, after which we stop using it and replace the lines;
- whether their name is shown, and whether they are paid.

## 6. Meera and Mrs. Fernandes

Tanuj finds every ready voice of Sarvam too modern for these two. So voices are tried that are described in words, by age and mood and never after a real person (INV-23), at Gemini 3.8 Flash TTS. The descriptions are in `concept/voice/described.json`, and `node tools/voice-lines.mjs women` makes them. **Nothing is chosen yet.**

**Decided before a voice goes into the app:**

| Point in Gemini's terms | How we read it |
|---|---|
| People in the EEA, the UK and Switzerland may be served only from the paid plan | **Open.** The app never calls Gemini for a visitor. It would only play files that we made ourselves, and the rule seems to be about apps that use the service for their users. Not certain: read again before going live |
| Not for apps that people under 18 are likely to use | **Open.** The demo is about training carers and is not aimed at children, and trainees confirm that they are adults. Read again before going live |
| Not for clinical practice or medical advice | No conflict: CareSim is for training, not for care |

## Sources

| Fact | Source |
|---|---|
| IndicVoices-R licence and age groups | https://huggingface.co/datasets/ai4bharat/indicvoices_r |
| What IndicVoices speakers agreed to | https://arxiv.org/html/2403.01926 (first two thirds read) |
| Marathi speakers in Common Voice | https://datacollective.mozillafoundation.org/datasets/cmn2cxubn01ebo107piypnoix |
| IndicF5 terms | https://huggingface.co/ai4bharat/IndicF5 |
| Indic Parler-TTS | https://huggingface.co/ai4bharat/indic-parler-tts |
| Sarvam: speech, speakers, limits | https://docs.sarvam.ai/api-reference/text-to-speech/convert, read on 27 December 2026 |
| Sarvam: use in published apps, free credit | https://docs.sarvam.ai/api/getting-started/commercial-licensing, read on 27 December 2026 |
| Sarvam: terms, sections 9, 10.2 and 17, and the licence agreement | https://www.sarvam.ai/terms-of-service and https://www.sarvam.ai/eula, read on 27 December 2026 |
| Gemini: described voices, price, terms | https://ai.google.dev/gemini-api/docs/voice-design, https://ai.google.dev/gemini-api/docs/pricing and https://ai.google.dev/gemini-api/terms, read on 27 December 2026 |
| Hindi dementia dialogues | https://saisia.ca/wp-content/uploads/2022/04/%5BHindi%5D%20Interacting%20with%20person%20with%20Dementia.pdf |
| Speech of Bengali speakers with Alzheimer's | https://www.frontiersin.org/journals/aging-neuroscience/articles/10.3389/fnagi.2021.707628/full |
| Words used for bathing | https://dementiahindi.com/caregivers/toolkit/adl/ |
| Marathi pronouns | https://wals.info/valuesets/45A-mhi |
| Sentence collections counted | OpenSubtitles and Tatoeba, through https://huggingface.co/sentence-transformers; part of Samanantar, https://huggingface.co/datasets/ai4bharat/samanantar |
