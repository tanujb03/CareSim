/**
 * English, complete. Every other language has the same keys: TypeScript fails when one is missing here or there.
 * Words come from the component READMEs and docs/05-screens. The few that are in neither were approved by the lead.
 */
export const en = {
  status: {
    answering: 'The API is answering.',
    notAnswering: 'The API is not answering.',
  },
  ui: {
    talk: {
      hold: 'Hold to talk',
      listening: 'Listening. Let go to finish',
      letGo: 'Let go to finish',
      // After a press instead of a hold, listening goes on by itself.
      listeningOn: 'Listening. Press again to finish',
      pressAgain: 'Press again to finish',
      type: 'Type',
      break: 'Take a break',
      breakShort: 'Break',
    },
    pin: { name: '{label}, 6 digits' },
    yourWords: {
      region: 'You said',
      fix: 'Fix a word',
      sending: 'Sending in {seconds} seconds. Touch to hold it.',
      // The spoken name of the list.
      otherHearings: 'Other hearings of “{word}”',
    },
    notice: { demo: 'Demonstration content, not clinically reviewed' },
    // The spoken name of the place where short messages appear.
    toast: { region: 'Messages' },
    garland: {
      bloom: 'Turn {turn}. Trust rose.',
      half: 'Turn {turn}. No change.',
      droop: 'Turn {turn}. Trust fell.',
      knot: 'Turn {turn}. Safety concern.',
    },
    path: {
      yours: 'Your conversation',
      none: 'We looked at every turn. There was no better path.',
    },
    debrief: {
      said: 'You said',
      try: 'Try',
      notReviewed: 'AI feedback, not yet reviewed by your trainer',
      again: 'Try again from here',
      disagree: 'I disagree',
    },
    finding: {
      // The first two are only spoken, because the icon's colour cannot be.
      error: 'Error.',
      warning: 'Warning.',
      next: 'then',
      details: 'Details',
    },
    nav: { main: 'Main' },
    copilot: {
      name: 'Copilot',
      shrink: 'Shrink',
      close: 'Close',
      stop: 'Stop',
      open: 'Open',
      openPanel: 'Open Copilot',
      message: 'Message to the Copilot',
      sayOrType: 'Say or type',
      hold: 'Hold to talk to the Copilot',
    },
    calendar: { earlier: 'Earlier', later: 'Later', passed: 'That day has passed' },
    bars: {
      of: '{count} of {total}',
      // Only spoken. The two numbers are never mixed.
      spoken: '{reviewed} of {total} reviewed by a trainer. {aiOnly} AI only, not reviewed.',
      reviewed: 'Reviewed by a trainer',
      aiOnly: 'AI only, not reviewed',
    },
    camera: { on: 'Camera on' },
  },
};

type Pack<Text, T> = { [K in keyof T]: T[K] extends string ? Text : Pack<Text, T[K]> };

export type Messages = Pack<string, typeof en>;
/** A language still being translated: null where the words are not there yet. */
export type Draft = Pack<string | null, typeof en>;
