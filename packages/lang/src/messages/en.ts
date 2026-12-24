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
  // Messages, one for each kind (screen Notifications). A chapter that sends a new kind adds its words here.
  message: {
    visit_reviewed: '{trainer} reviewed your visit',
    visit_ready: 'A new visit is ready',
  },
  /**
   * Read and approved by Tanuj on Day 1. Not legal advice. What a person agrees to, one purpose at a time, and what stops
   * when they take it back. The facts are those of design sections 13, 15, 16.3 and 18, and of the screen CameraConsent.
   * When a sentence changes, its version in consents.ts goes up, and everybody is asked again.
   */
  consent: {
    draft: 'Draft, not legal advice.',
    voice: {
      text: 'When you hold to talk, what you say is sent to a speech service run by another company, which turns it into text. CareSim keeps the text. It never keeps a recording of your voice.',
      stops: 'Talking on a visit and to the Copilot. You can still type.',
    },
    movement_camera: {
      text: 'The camera notices when you come down to the level of the person you visit, or lean in, and the view follows your head. This is worked out on your phone. No picture leaves it, only what you did, such as “came down to his level”.',
      stops: 'The camera following how you move. The buttons still do the same.',
    },
    presence_check: {
      text: 'On some visits that you do alone, your trainer asks for the camera. It counts how many people are in front of the phone. The counting happens on your phone. Your trainer gets counts and times, like “nobody visible, 40 seconds”. No video, no sound, no face recognition.',
      stops: 'Visits that ask for the camera. You do those in class with a code.',
    },
    start_photo: {
      text: 'On some visits that you do alone, your trainer asks for one photo at the start, and one more each time you move to another phone. Only your trainer sees it. It is deleted once your trainer has reviewed the visit, and after 30 days at the latest.',
      stops: 'Visits that ask for a start photo. You do those in class with a code.',
    },
    share_strengths: {
      text: 'A care supervisor whom you choose sees the strengths your trainer has approved and how many visits you finished, until the day you choose. They never see what you said, any score, or anything your trainer has not approved.',
      stops: 'Care supervisors seeing your strengths.',
    },
  },
};

type Pack<Text, T> = { [K in keyof T]: T[K] extends string ? Text : Pack<Text, T[K]> };

export type Messages = Pack<string, typeof en>;
/** A language still being translated: null where the words are not there yet. */
export type Draft = Pack<string | null, typeof en>;
