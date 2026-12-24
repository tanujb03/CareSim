/**
 * English, complete. Every other language has the same keys: TypeScript fails when one is missing here or there.
 * Words come from the component READMEs and docs/05-screens. The few that are in neither were approved by the lead.
 */
export const en = {
  /** What a person reads when a call fails: what happened, then what to do. Every code of the API contract, section 7.2. */
  errors: {
    VALIDATION_FAILED: 'Something is missing or not filled in right. Look at the marked places.',
    UNSUPPORTED_MEDIA: 'This kind of file cannot be used here. Choose another one.',
    PAYLOAD_TOO_LARGE: 'This is too big to send. Make it shorter or smaller.',
    UNAUTHENTICATED: 'Your sign-in has ended. Sign in again.',
    BAD_CREDENTIALS: 'These do not match. Check both, then try again.',
    CODE_INVALID: 'This code does not work. It may be old or already used. Ask your centre for a new one.',
    SIGN_IN_LOCKED: 'Too many wrong tries. Wait a while, then try again.',
    CSRF_FAILED: 'This page was open for too long. Load it again.',
    EDGE_REQUIRED: 'Open CareSim from its own web address.',
    FORBIDDEN: 'Your role does not include this.',
    NOT_FOUND: 'We could not find this. It may have been removed.',
    SEPARATION_OF_DUTY: 'Someone else must judge this, because you wrote it or trained this person.',
    COPILOT_FORBIDDEN: 'Only you can do this step. Press the button yourself.',
    COPILOT_OFF: 'The Copilot rests during an independent visit.',
    CONFIRMATION_REQUIRED: 'Press the button yourself to confirm.',
    CONFIRMATION_INVALID: 'Too much time has passed, or something changed. Check it, then confirm again.',
    CONSENT_REQUIRED: 'This needs your permission first.',
    INVALID_STATE: 'This is not possible right now. Something may have changed. Load the page again.',
    EDIT_CONFLICT: 'Someone else changed this first. Compare, then save again.',
    ID_IN_USE: 'This was already saved with other contents. Load the page again.',
    EMAIL_IN_USE: 'This person already belongs to your centre.',
    PHOTO_NEEDED: 'Take the start photo first, or ask your trainer for a supervised session.',
    LAST_MANAGER: 'A centre needs at least one manager. Give someone else that role first.',
    HAS_OPEN_WORK: 'Some work is still open. Finish it or hand it over first.',
    CHECKER_FAILED: 'The scenario still has problems. Fix the marked ones first.',
    LANGUAGE_NOT_READY: 'This language is not ready yet. Choose another.',
    ATTEMPT_OPEN: 'You already have a visit open. Continue it, or finish it first.',
    ATTEMPT_LIMIT: 'You have used all your visits for this. Ask your trainer if you need another.',
    PRACTICE_CLOSED: 'Free practice is closed until your independent visit is done.',
    ASSIGNMENT_CLOSED: 'Your trainer has closed this.',
    SCENARIO_SUSPENDED: 'This scenario is paused. No new visits for now.',
    CLASS_CODE_INVALID: 'This class code does not work. Ask your trainer for the one shown now.',
    TURN_IN_PROGRESS: 'Your last message is still on its way. Wait a moment.',
    TURN_OUT_OF_ORDER: 'This page is behind. Load it again.',
    TURN_LOST: 'Your last message may not be saved. Look at the conversation, then go on.',
    DEVICE_MOVED: 'You continued on another device.',
    SCORES_FIRST: "Give your own scores first. Then you can see the AI's.",
    RATE_LIMITED: 'That was a lot at once. Wait a moment, then try again.',
    DEMO_LIMIT: "Today's demo visits are used up. Try the version without AI.",
    AI_BUSY: 'Practice is busy right now. Try again in a moment.',
    SPEECH_UNAVAILABLE: 'Voice is not working right now. Type instead.',
    DB_UNAVAILABLE: "We can't save right now. Try again in a moment.",
    INTERNAL: 'Something broke here, not on your side. Try again.',
  },
  shell: {
    brand: 'CareSim',
    visits: 'Visits',
    messages: 'Messages',
    me: 'Me',
  },
  waking: {
    title: 'Mr. Joshi’s house is waking up',
    body: 'About a minute. This happens when nobody has visited for a while.',
  },
  trouble: {
    quiet: 'The house has gone quiet',
    cannotReach: 'We can’t reach CareSim.',
    tryAgain: 'Try again',
    broken: 'Something broke here, not on your side',
    code: 'A code to tell us: {code}',
    notFound: 'There is no room here',
    notAllowedTrainers: 'This page belongs to trainers',
    notAllowedTrainees: 'This page belongs to trainees',
    opensAgain: 'Sign-in opens again at {time}.',
  },
  visits: {
    none: 'Nobody is expecting you today',
    garlands: 'Your finished visits hang in Garlands',
    onYourOwn: 'You can always practise with someone on your own. Only you will see it.',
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
