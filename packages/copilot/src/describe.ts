import type { CopilotScreen } from '@caresim/contracts';
import { LIMITS, RAW_LENGTH_FACTOR } from '@caresim/contracts';
import type { ControlEntry } from '@caresim/ui';
import { type CONTROLS, findControl } from './list.ts';
import type { REVIEW } from './review.ts';
import type { STUDIO } from './studio.ts';

// What only the Copilot needs. Load it together with the Copilot, by its own address, "@caresim/copilot/describe":
// a page must stay under the limit of design section 20, and it needs none of this.

/** The controls that the Copilot may see. */
type OpenOf<List> = { [K in keyof List]: List[K] extends { readonly closed: true } ? never : K }[keyof List];
export type OpenControlName = OpenOf<typeof CONTROLS> | OpenOf<typeof STUDIO> | OpenOf<typeof REVIEW>;

/** What each control does, in one sentence (SDD 14.2). People see the label instead. One without a sentence does not compile. */
export const DESCRIBE = {
  'welcome.language': 'Changes the language of the whole app.',
  'welcome.continue': 'Goes on to what CareSim keeps.',

  'privacy.understood': 'Goes on to the visits.',

  'visits.practise': 'Opens free practice.',
  'visits.messages': 'Goes to the messages.',
  'visits.goIn': 'Opens the page to read before this visit.',
  'visits.continue': 'Goes on with this visit where it was left.',
  'visits.again': 'Opens the page to read before doing this visit once more.',

  'practise.language': 'Shows only visits in this language.',
  'practise.goIn': 'Opens the page to read before this visit.',

  'briefing.back': 'Goes back to the list.',
  'briefing.change': 'Shows the languages of this visit to choose from.',
  'briefing.language': 'Chooses the language to speak on this visit.',

  'messages.back': 'Goes back to the first page.',
  'messages.readAll': 'Marks every message as read.',
  'messages.open': 'Opens what a message is about.',

  'me.openLanguage': 'Shows the languages to choose from.',
  'me.language': 'Changes the language of the whole app.',
  'me.openTheme': 'Shows the choice between day and evening.',
  'me.theme': 'Chooses day, evening, or the same as the phone.',
  'me.sound': 'Turns sounds on or off.',
  'me.motion': 'Turns movement down.',
  'me.openRoom': 'Shows how detailed the room can be.',
  'me.room': 'Chooses how detailed the room is drawn.',
  'me.centre': 'Switches to another centre of this person.',
  'me.security': 'Opens the page for the PIN and the devices.',
  'me.autoSend': 'Sends spoken words without asking first.',

  'people.invite': 'Opens the page to invite people.',
  'people.search': 'Finds people by name, ID or email.',
  'people.view': 'Shows everyone, trainees, staff or those invited.',
  'people.row': 'One person. Opens what can be done with them.',
  'people.more': 'Opens what can be done with this person.',
  'people.showMore': 'Shows more people below.',
  'people.openRoles': 'Asks what this person should do here.',
  'people.role': 'Ticks one thing this person does here. Nothing is saved yet.',
  'people.setRoles': 'Changes what this person does here.',
  'people.keepRoles': 'Leaves what this person does as it is.',
  'people.openMove': 'Asks which batch this trainee should be in.',
  'people.from': 'Chooses the batch this trainee leaves. Nothing is saved yet.',
  'people.to': 'Chooses the batch this trainee comes into. Nothing is saved yet.',
  'people.move': 'Moves this trainee to the chosen batch.',
  'people.leaveBatch': 'Takes this trainee out of their old batch.',
  'people.keepBatch': 'Closes the question. Nothing more is changed.',
  'people.openRemove': 'Asks whether to remove this person.',
  'people.heir': 'Chooses who takes over their batches. Nothing is saved yet.',
  'people.remove': 'Removes this person from the centre.',
  'people.keep': 'Closes the question. Nobody is removed.',
  'people.settle': 'Chooses between what two managers saved. Nothing is saved yet.',

  'invite.back': 'Goes back to People.',
  'invite.kind': 'What the invited people will be.',
  'invite.batch': 'The batch they will belong to.',
  'invite.names': 'The names or email addresses, one on each line.',
  'invite.send': 'Invites everybody on the list.',
  'invite.toBatches': 'Goes to the batches, to make one first.',

  'assignments.new': 'Goes to the page for setting a visit.',
  'assignments.view': 'Shows the open visits, the drafts or the closed ones.',
  'assignments.row': 'One visit that was set. Chooses it.',
  'assignments.openOne': 'Opens the chosen visit, or goes on with the chosen draft.',
  'assignments.back': 'Goes back to all visits that were set.',

  'assignment.create.scenario': 'Which scenario the trainees practise. Nothing is saved yet.',
  'assignment.create.batch': 'For which batch, and whether for everyone in it or for some.',
  'assignment.create.dueDate': 'The last day of the visit.',
  'assignment.create.dueDate.calendar.earlier': 'Shows the month before.',
  'assignment.create.dueDate.calendar.later': 'Shows the month after.',
  'assignment.create.kind': 'Guided, with hints and any number of tries, or independent.',
  'assignment.create.language': 'Ticks one language that the visit may be done in.',
  'assignment.create.inputs': 'Whether they answer by voice, by typing, or as they like.',
  'assignment.create.tries': 'How many tries each trainee has. Only for independent visits.',
  'assignment.create.camera':
    'Whether the camera counts people. Only for independent visits, and each trainee must agree.',
  'assignment.create.inClass': 'The visit is done in class, with a code. Only for independent visits.',
  'assignment.create.settle': 'Two trainers changed the same thing. Chooses whose stays.',
  'assignment.create.open': 'Opens the visit to the trainees, and tells them.',
  'assignment.create.saveDraft': 'Saves the visit without showing it to the trainees.',
  'assignment.moreTime': 'Asks for a later last day for everybody.',
  'assignment.close': 'Closes the visit. Nobody can start it any more.',
  'assignment.reopen': 'Asks for a new last day, to open the visit again.',
  'assignment.review': 'Opens the finished visit of this person.',
  'assignment.lastDay': 'The new last day. Nothing is saved yet.',
  'assignment.lastDay.calendar.earlier': 'Shows the month before.',
  'assignment.lastDay.calendar.later': 'Shows the month after.',
  'assignment.tries': 'The new number of tries. Nothing is saved yet.',
  'assignment.saveMore': 'Saves the later day or the higher number of tries.',
  'assignment.saveReopen': 'Opens the visit again, until the chosen day.',
  'assignment.takeBack': 'Takes back what one trainee has more than the others.',
  'assignment.keep': 'Closes the box and changes nothing.',

  'batches.row': 'One batch. Shows it at the side.',
  'batches.open': 'Opens the page of this batch.',
  'batches.new': 'Starts a new batch. Nothing is saved yet.',
  'batches.name': 'The name of the batch.',
  'batches.course': 'The course of the batch.',
  'batches.trainer': 'Ticks one trainer of the batch.',
  'batches.create': 'Saves the new batch.',
  'batches.save': 'Saves the changes of this batch.',
  'batches.openArchive': 'Asks whether to archive this batch.',
  'batches.archive': 'Archives this batch. It cannot be brought back.',
  'batches.keep': 'Closes the question. The batch is not archived.',
  'batches.settle': 'Chooses between what two managers saved. Nothing is saved yet.',

  'batch.choose': 'Goes to another batch of this person.',
  'batch.change': 'Leads to the form of this batch: its name, its trainers and its course.',
  'batch.visits': 'Leads to the visits of this batch that wait, or that are reviewed.',
  'batch.goal':
    'Shows whose last visits missed this goal, those that a trainer reviewed and those that only the AI has read.',
  'batch.person': 'Shows the finished visits of this person, on the right.',
  'batch.visit': 'Opens this visit.',
  'batch.close': 'Closes what is open on the right.',

  'settings.name': 'The name of the centre.',
  'settings.language': 'Ticks one language of the centre.',
  'settings.keep': 'For how many months visits are kept.',
  'settings.tries': 'How many tries an independent visit has.',
  'settings.publish': 'Lets trainers publish ordinary scenarios without a reviewer.',
  'settings.save': 'Saves the settings of the centre.',
  'settings.settle': 'Chooses between what two managers saved. Nothing is saved yet.',

  'activity.who': 'Shows what one person changed.',
  'activity.from': 'The first day to show.',
  'activity.to': 'The last day to show.',
  'activity.row': 'One change. Shows what it was before and after.',
  'activity.showMore': 'Shows earlier changes below.',

  'nav.visits': 'Goes to the visits.',
  'nav.practise': 'Goes to the visits to practise on their own.',
  'nav.messages': 'Goes to the messages.',
  'nav.people': 'Goes to the people of the centre.',
  'nav.review': 'Goes to the visits that wait for a review.',
  'nav.try': 'Goes to the scenarios that somebody can try as a trainee would.',
  'nav.assignments': 'Goes to the visits that were set.',
  'nav.batches': 'Goes to the batches.',
  'nav.coverage': 'Goes to what the course asks, and which visits show it.',
  'nav.activity': 'Goes to what people changed.',
  'nav.settings': 'Goes to the settings of the centre.',
  'nav.me': 'Goes to the settings, PIN and devices of this person.',

  'trouble.tryAgain': 'Tries again to load this page.',
  'trouble.home': 'Goes back to the first page.',

  'nav.reviews': 'Goes to the scenarios that wait for this reviewer.',
  'nav.scenarios': 'Goes to the scenarios.',
  'queue.view': 'Shows the visits that wait, those reviewed, or all of them.',
  'queue.batch': 'Shows only the visits of this batch.',
  'queue.row': 'One finished visit. Chooses it.',
  'queue.openOne': 'Opens the chosen visit for its review.',
  'queue.several': 'Goes to the page for marking several visits as reviewed.',
  'group.ready': 'One visit that can be marked with the others. Opens it.',
  'group.alone': 'One visit that needs a decision of its own. Opens it.',
  'group.mark': 'Marks the listed visits as reviewed. Their trainees are told.',
  'review.change': 'Opens the box for changing the result of this goal. Nothing is sent yet.',
  'review.finish': 'Opens the box for ending this review. Nothing is sent yet.',
  'override.result': 'The result that the trainer gives this goal.',
  'override.why': 'Why the trainer gives another result. The trainee reads it.',
  'override.turns': 'The turns that show it.',
  'override.save': 'Changes the result of this goal. The first one stays beside it.',
  'override.keep': 'Closes the box. The result stays as it is.',
  'finish.strength': 'Ticks a goal as something the trainee does well.',
  'finish.note': 'A note that the trainee reads.',
  'finish.mark': 'Marks this visit as reviewed. The trainee is told.',
  'finish.later': 'Closes the box. The visit still waits.',
  'review.back': 'Goes back to the visits that wait for a review.',
  'review.next': 'Opens the next visit of the list. This one stays as it is.',
  'review.previous': 'Opens the visit before this one in the list.',
  'review.goTo': 'Goes to the turn that was not safe.',
  'review.turn': 'Chooses one turn of the conversation.',
  'review.comment': 'Opens the box for a comment. Nothing is sent yet.',
  'review.commentText': 'What the trainer wants to tell the trainee.',
  'review.commentSend': 'Saves the comment. The trainee reads it after the review.',
  'review.commentKeep': 'Closes the box. Nothing is sent.',

  'scenarios.new': 'Asks how a new scenario should begin.',
  'scenarios.search': 'Finds scenarios by name or goal.',
  'scenarios.view': 'Shows all scenarios, drafts, those in review or those published.',
  'scenarios.row': 'One scenario. Opens what can be done with it.',
  'scenarios.openOne': 'Opens this scenario to read or change it.',
  'scenarios.more': 'Opens what can be done with this scenario.',
  'scenarios.newVersion': 'Makes a new draft with the contents of the newest version.',
  'scenarios.askPause': 'Asks whether to pause this scenario.',
  'scenarios.askRestore': 'Asks whether to start this scenario again.',
  'scenarios.askRetire': 'Asks whether to retire this scenario.',
  'scenarios.askDiscard': 'Asks whether to throw away the draft.',
  'scenarios.why': 'The reason. Others read it.',
  'scenarios.pause': 'Pauses this scenario.',
  'scenarios.restore': 'Starts this scenario again.',
  'scenarios.retire': 'Retires this scenario for good.',
  'scenarios.discard': 'Throws away the draft for good.',
  'scenarios.keep': 'Closes the question. Nothing is changed.',
  'scenario.create.how': 'Chooses how the new scenario begins. Nothing is made yet.',
  'scenario.create.from': 'Chooses the scenario to begin with. Nothing is made yet.',
  'scenario.create.name': 'The name of the new scenario.',
  'scenario.create.make': 'Makes the draft and opens it.',
  'scenario.create.leave': 'Closes the question. Nothing is made.',

  'reviews.row': 'One version that waits for a decision.',
  'reviews.openOne': 'Opens the version that waits, to read it and decide.',
  'decide.back': 'Goes to the scenarios that wait.',
  'decide.readAll': 'Opens the whole version to read.',
  'decide.doubts': 'Opens what the checker found to think about.',
  'decide.tryIn': 'The language in which this version is tried.',
  'try.language': 'Chooses the language of the visit to try.',
  'decide.decision': 'Whether it is safe to teach, or goes back to its author.',
  'decide.why': 'The reason for the decision. The author reads it.',
  'decide.do': 'Saves the decision. Only a person can press it.',
  'publish.do': 'Publishes this version for good. Only a person can press it.',
  'publish.later': 'Goes back to the scenarios. Nothing is published.',
  'publish.set': 'Goes to setting a visit for a batch.',
  'publish.readAll': 'Opens the whole version to read.',
  'publish.doubts': 'Opens what the checker found to think about.',
  'coverage.course': 'Chooses the version of the course that this page is about.',
  'coverage.source': 'Opens the official document of the course.',
  'coverage.add': 'Opens the box for a new goal of the centre.',
  'coverage.change': 'Opens the box for the words of one goal of the centre.',
  'coverage.text': 'The words of a goal of the centre. Nothing is saved before the button is pressed.',
  'coverage.save': 'Saves the new words of this goal.',
  'coverage.make': 'Adds the goal to the centre.',
  'coverage.settle': 'Chooses between the words of two people for the same goal. Nothing is saved yet.',
  'coverage.leave': 'Closes the box. Nothing changes.',
  'studio.back': 'Goes back to the scenarios.',
  'studio.part': 'Shows another part of this scenario.',
  'studio.send': 'Asks what the content reviewer should look at, before anything is sent.',
  'studio.sendNote': 'What the reviewer should look at. It may stay empty.',
  'studio.sendNow': 'Sends this version to a content reviewer. Nobody can change it until it comes back.',
  'studio.sendLeave': 'Closes the box. Nothing is sent.',
  'studio.toDecide': 'Goes to the page where a content reviewer decides on this version.',
  'studio.toPublish': 'Goes to the page where a person can publish this version.',
  'studio.finding': 'Shows the code of this finding.',
  'studio.finding.fix': 'Goes to the place that mends this finding.',
  'studio.finding.watch': 'Shows beside it how this finding happens.',
  'studio.play': 'Plays the steps to the fault, one after the other.',
  'studio.newVersion': 'Makes a new draft with the contents of this version.',
  'studio.addPerson': 'Adds a person to this scenario.',
  'studio.person.name': 'The name of this person. Saves by itself.',
  'studio.person.age': 'The age of this person. Saves by itself.',
  'studio.person.speech': 'How this person speaks. Saves by itself.',
  'studio.person.figure': 'What this person looks like. Saves by itself.',
  'studio.person.language': 'Ticks one language that this person speaks. Saves by itself.',
  'studio.words.which': 'Chooses which words of the scenario stand in the table.',
  'studio.goal.row': 'One goal of this scenario. Shows what a trainee does to reach it.',
  'studio.goal.add': 'Asks which goal to add.',
  'studio.goal.from': 'Chooses whether the goal comes from the course or from the centre. Nothing is added yet.',
  'studio.goal.which': 'Chooses the goal. Nothing is added yet.',
  'studio.goal.text': 'The words of a new goal of the centre.',
  'studio.goal.do': 'Adds the goal to this scenario.',
  'studio.goal.leave': 'Closes the question. Nothing is added.',
  'studio.goal.shows': 'Something a trainee does. Ticked: it shows this goal. Saves by itself.',
  'studio.goal.more': 'Adds something else that shows this goal. Saves by itself.',
  'studio.goal.source': 'Opens the course on the page of those who wrote it.',
  'studio.goal.drop': 'Removes the goal from this scenario. The goal itself stays.',
  'studio.goal.undo': 'Brings back the goal that was just removed.',
} as const satisfies Record<OpenControlName, string>;

/** One control as the Copilot is shown it (API 3). */
export type ShownControl = CopilotScreen['controls'][number];

const letters = new Intl.Segmenter();
/** Counts letters as a person sees them, like the limits do. */
export function shorten(text: string, limit: number): string {
  if (text.length <= limit) return text;
  const seen = Array.from(letters.segment(text.slice(0, limit * RAW_LENGTH_FACTOR)), ({ segment }) => segment);
  return seen.slice(0, limit).join('');
}

const show = ({ id, label, kind, risk, value, disabledWhy }: ControlEntry, describe: string): ShownControl => ({
  id,
  label: shorten(label, LIMITS.controlLabel),
  kind: kind === 'list item' ? 'list_item' : kind,
  risk,
  state: {
    ...(value === undefined ? {} : { value: shorten(value, LIMITS.controlValue) }),
    disabled: Boolean(disabledWhy),
    ...(disabledWhy ? { why: shorten(disabledWhy, LIMITS.controlValue) } : {}),
  },
  describe: shorten(describe, LIMITS.controlValue),
});

/** These controls for the Copilot. What is closed to it is left out, and so is what the list does not name. */
export const shownControls = (entries: readonly ControlEntry[]): ShownControl[] =>
  entries.flatMap((entry) => {
    const found = findControl(entry.id);
    if (!found || found.entry.closed) return [];
    // An open control always has its sentence, by the type above. Without one it is not shown.
    const sentence: string | undefined = Reflect.get(DESCRIBE, found.name);
    return sentence === undefined ? [] : [show(entry, sentence)];
  });
