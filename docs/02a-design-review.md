# CareSim: How the System Design Was Verified

| | |
|---|---|
| Document checked | `02-system-design.md`, from version 1.0-rc1 to 1.1. Also `03-api-contract.md`, now 1.0 |
| Date | 23 December 2026 |
| Done by | Claude, delegated by Tanuj |
| Evidence | `verification/`: the prototype code and its printed results |

**Method.** Reading a design finds unclear sentences. Building it finds wrong ones. So the riskiest parts were built exactly as written, attacked, corrected and built again. Then the whole document was reread for contradictions, and compared with the spec and the problem map.

**Result.** 64 corrections: 11 found by building, 24 by reading and measuring, 9 by writing the API contract, and 20 by testing that contract. Four of them would have been serious: a scenario that could be won by tricks (1, 2), a database rule that blocked real users (8), and a sign-in lock that could be used against a classmate (19).

---

## 1. Found by building

| # | What was wrong | How it showed | Correction | Section |
|---|---|---|---|---|
| 1 | Saying "I'll come back later" as the very first line won scenario 1 | The checker's shortest winning path had one step | Needs trust of 6; otherwise "left too soon". New check CHK-16 | 6, 8 |
| 2 | Repeating one polite phrase 8 times gave full trust | Tried every event 8 times; three of them worked | Ceilings and floors on additions. New check CHK-17 | 7, 8 |
| 3 | "Repeat until no rule applies" never ends if a rule's condition stays true | False error on a correct scenario | "Until nothing changes" | 7.3 |
| 4 | Unclear whether automatic rules run after each event or after the whole turn | Two readings gave different results | After each event | 7.3 |
| 5 | The checker could not finish scenarios the format allowed | Over 400,000 situations with three numbers | Ignore what no rule checks; compact storage; clear limit. Scenario 1 fell from 61,824 situations to 736 | 8 |
| 6 | A trainee could be marked silent because the AI was unsure | Followed an "uncertain" event through the steps | Silence is only recorded if nothing was uncertain | 7.3 |
| 7 | The path not taken always recommended the same thing | Ran it on three different conversations | Compare each mistake with its counterpart; no repeats; may say "nothing better" | 6, 12.4 |
| 8 | "One open attempt" also blocked a second free scenario | The database refused it | `openKey` | 16.2 |
| 9 | The example in the path not taken was impossible under the rules | Recalculated | Replaced by a real one | 12.4 |
| 10 | A quote check written for English letters accepts anything in Hindi | Compared two versions on eight lines in Latin, Hindi and Marathi | Exact method specified; empty quotes refused | 10.3, INV-03 |
| 11 | What the browser should do after `TURN_LOST` was missing | A device move in the middle of a turn | Always fetch the current state first | 9.1 |

---

## 2. Found by measuring

| # | What was wrong | Measurement | Correction | Section |
|---|---|---|---|---|
| 12 | Default password settings are too slow for the free server | 136 ms of processor time per sign-in here, so an estimated 1.4 s on a tenth of a processor; 25 trainees arriving together would queue | Lighter settings: 22 ms here, about 0.2 s there | 3.1 |
| 13 | Memory on the free server was an open question | 163 MB at rest, 246 MB at peak, of 512 MB | Recorded. Confirm on the real server | 22, SP-6 |
| 14 | No limit for fonts, although Indian fonts are large | 92 to 97 KB for each Devanagari file | Limits per language | 20 |
| 15 | Turn size was a guess | 2.4 KB for a full Hindi turn | Estimate confirmed | 16.2 |
| 16 | Libraries for the clay look, sound and interface were missing | All built together in one app without errors | Added, with sizes | 3.1 |

---

## 3. Found by rereading

| # | What was wrong | Correction | Section |
|---|---|---|---|
| 17 | Behind Vercel, all visitors look like one address, so limits per visitor would hit everyone | The web app adds the real address with a shared secret. Tested locally, including a forged header | 17.1 |
| 18 | The API could be called directly, skipping the web app | Refused without that secret | 17.1 |
| 19 | Anyone could lock a classmate out with 5 wrong PINs | Lock per device; higher daily limit per ID | 17.1 |
| 20 | Two centres could issue the same trainee ID | The ID starts with the centre's code | 17.1 |
| 21 | Timers do not run while the free server sleeps | Worked out on reading. New rule INV-21 | 5.3, 22 |
| 22 | One guest's demo could affect another's | Private copy for each visit. New rule INV-22 | 17.1 |
| 23 | "Audio is never stored" contradicted our prepared voice lines | Reworded to users' voices | INV-15 |
| 24 | "No facts in the browser" contradicted the studio, where trainers write them | Reworded to trainees' browsers | INV-01 |
| 25 | If the trainee names the hidden fact first, the character could not repeat their word | New event `named_hidden_fact` | 6, 10.3 |
| 26 | Exact trust numbers were sent to the browser during an attempt | Five broad steps only | 9.2, 12.1 |
| 27 | Life cycles and the permission table disagreed on who can suspend or retire | Made equal | 5.1, 17.2 |
| 28 | Nobody was given export, sharing, assessor access or account deletion | Added to the table | 17.2 |
| 29 | Not stated whether a safety stop uses up an attempt | It never does | 5.3 |
| 30 | Not stated what happens if you finish or quit mid-turn | Specified | 9.1 |
| 31 | An attempt idle for 30 minutes could still accept a turn | The claim checks the time | 9.1 |
| 32 | Deleting free practice after 90 days would empty the trainee's garland wall | Shape is kept, words are not | 16.3 |
| 33 | Some poor and unsafe events had no better counterpart | Table completed. New check CHK-19 | 6, 8 |
| 34 | An ending could be good without being the lesson | One ending is marked `main`. New check CHK-18 | 6, 8 |
| 35 | Critical actions differed between the spec, problem map and design | One list in all three | 14.5 |

---

## 4. What passed without change

| Part | Test | Result |
|---|---|---|
| Saving a turn | Same turn sent 20 times at once | Saved once; the rest are told to wait; a retry gets the same answer |
| | 20 different turns at once | One saved |
| | Server crash, then retry | Saved once, after the claim runs out |
| | AI slower than the claim, with a retry | Saved once |
| One active device | Moved in the middle of a turn | The old device's turn is discarded |
| | Two devices moving together | One wins |
| History | 60 attempts with random delays, moves and overlaps | No gaps, copies or forks |
| Checker | More than 141,000 random moves | None left its map |
| Swarm | 2,000 trainees | About 10 ms. Skilled, rushed and rude profiles ended as expected |
| Streaming through the web app | Four messages, 400 ms apart | Arrived one by one, cookies intact |

The turn tests used a real MongoDB replica set, not a stand-in.

---

## 5. Found while writing the API contract

A script compared every route with the permission table, the life cycles and the critical actions. Whatever had no home was a gap.

| # | What was missing | Correction | Section |
|---|---|---|---|
| 36 | Trainers were allowed to preview scenarios, but no kind of attempt existed for it | New kind `preview`, kept 7 days | 5.3, 16 |
| 37 | Not stated what happens when you sit down without speaking | A turn without words: he reacts at once, no AI is called | 9.4 |
| 38 | Nowhere to store what an assessor or care supervisor may see | New `grants` collection | 16.2 |
| 39 | "Mark as reviewed" was treated as critical in one place and missing from the list | Added, with "restore a scenario" | 14.5 |
| 40 | A confirmation code covered the action, but not its contents | The code also carries a fingerprint of the contents | 14.5 |
| 41 | A slow connection could create the same thing twice | The browser chooses the ID; a repeat returns the first result | 16.1 |
| 42 | Nobody was given centre goals, the audit log, or restoring a scenario | Added to the permission table | 17.2 |
| 43 | Reviewers could preview, but not see the result of their own preview | Added | 17.2 |
| 44 | Prepared lines and live replies would have come from two different voices | One reference voice for both, and a rule against copying real people without permission | 15.2, INV-23 |

---

## 6. Found by testing the API contract

Twelve complete journeys were traced: every value a page sends must come from something it already received, or from the person. Then a server was built from the route list and attacked with 2,052 calls.

| # | What was wrong | Correction |
|---|---|---|
| 45 | Unclear what a confirmation code is tied to | The exact path |
| 46 | If a new centre's first manager lost the invitation, nobody could send another | New route for the operator |
| 47 | Unwanted drafts could never be removed | A never-approved draft can be discarded |
| 48 | No way to give one trainee more time or another attempt | `exceptions` on an assignment |
| 49 | A manager had to choose attempts for an assessor, but could not get their IDs | Progress now returns them, without content |
| 50 | A trainee could share with a supervisor, but never see a list of supervisors | Returned with the sharing page |
| 51 | A trainer could not find attempts already reviewed, or those of one trainee | Filters added |
| 52 | The briefing and content warning arrived only after starting | Shown before |
| 53 | A guest did not know which scenario is the demo | Returned with the guest session |
| 54 | Nudges existed in the design but never reached the page | Sent with each turn, as body movement only |
| 55 | The Copilot could be heard only in theory: no route carried its voice | `audio` event added |
| 56 | Closing a tab blocked a guest or trainer from starting again | A new preview or demo replaces the old one |
| 57 | Reopening a closed tab looked like switching devices | Recorded separately, and not a signal |
| 58 | Nothing made the start photo necessary | The first turn waits for it |
| 59 | A class of 25 on one Wi-Fi would have been blocked while signing in | Address limits count only wrong tries |
| 60 | A stranger could still lock a trainee out by trying all day | A known phone keeps its own count |
| 61 | If a critical answer was lost, sending again looked like a failure | Never resend; fetch the item and look |
| 62 | Two shapes had no `id`, though later steps needed it | Added |
| 63 | A stored fingerprint could have revealed a PIN | Stored only in a keyed form |
| 64 | Signing in had no protection against other websites | The sending website is checked |

| Test of the server | Calls checked | Result |
|---|---|---|
| Seven roles on each route | 861 | As the tables say |
| Guest, stranger, and calls that skip the web app | 369 | As the tables say |
| Another centre's items | 68 | Look exactly like items that do not exist |
| From another website, or without anti-forgery | 154 | Refused |
| Critical routes, attacked five ways | 115 | Refused |
| Copilot on closed routes | 52 | Refused |
| Old or missing device key | 18 | Refused |

**What this does not show.** The test server has the checks but not the real work behind each route. It proves the rules can be followed and leave no gap between them, not that the final code will follow them. The same tests run again on the real server.

---

## 7. What is still not proven

Honest limits of this review.

| Not proven | Why | When |
|---|---|---|
| Quality of the AI models in each language | Needs provider keys | SP-3, stage S3 |
| Speech quality in Hindi, Hinglish and Marathi | Needs real recordings | SP-2, stage S5 |
| Clay figure on a real mid-range phone | Needs the phone and a moving figure | SP-1, stage S1 |
| Behaviour on the real Vercel, Render and Atlas | Tested on a local machine only | Stage S1 |
| Camera movement | Not built | SP-4, stage S5 |
| Copilot success rate | Not built | SP-5, stage S4 |
| Clinical soundness of scenarios | Needs a professional | After stage S3 |

Each has a fallback in section 24 of the design document, so none can stop the project.
