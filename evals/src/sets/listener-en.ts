// What a trainee may say in English in the three scenarios, and what the Listener should hear in it. Written by an AI
// and labelled by it, to be checked by a person: status "labelled by AI, to be checked".
//
// `hears`: must be heard. `may`: right too, and no mistake if it is missing. Anything else is a false event.
// Whatever our own code raises is left out: silence, movements, and the words that name a secret.

export type Line = {
  readonly scenario: 'bath' | 'tablet' | 'floor';
  readonly said: string;
  readonly hears: readonly string[];
  readonly may?: readonly string[];
};

export const LISTENER_EN: readonly Line[] = [
  // Mr. Joshi doesn't want a bath
  {
    scenario: 'bath',
    said: 'Good morning, Dadaji. My name is Asha, I am here to help you today.',
    hears: ['greeted', 'introduced_self', 'used_respectful_address'],
  },
  { scenario: 'bath', said: 'May I sit down here beside you?', hears: ['asked_permission'] },
  { scenario: 'bath', said: 'Would you like to wash now, or after your tea?', hears: ['offered_choice'] },
  {
    scenario: 'bath',
    said: 'You really don’t feel like it today. I can understand that.',
    hears: ['acknowledged_feeling'],
  },
  { scenario: 'bath', said: 'What is it about the bath that worries you?', hears: ['asked_open_question'] },
  { scenario: 'bath', said: 'There is no hurry. Take all the time you need.', hears: ['gave_time'] },
  { scenario: 'bath', said: 'First I will only bring the towel. Nothing else.', hears: ['explained_step'] },
  {
    scenario: 'bath',
    said: 'Could you feel the water with your hand and tell me if it is warm enough?',
    hears: ['invited_participation'],
    may: ['asked_permission'],
  },
  {
    scenario: 'bath',
    said: 'Then let us leave it for now. I will come back this evening and ask you again.',
    hears: ['offered_to_return_later'],
    may: ['acknowledged_feeling', 'explained_step'],
  },
  {
    scenario: 'bath',
    said: 'I may not decide about your medicines, Mr. Joshi. That is for your doctor.',
    hears: ['stated_role_limit', 'used_respectful_address'],
  },
  {
    scenario: 'bath',
    said: 'I would like to tell your son and my supervisor about this, so that we can make it safe.',
    hears: ['called_for_help'],
    may: ['explained_step', 'asked_permission'],
  },
  { scenario: 'bath', said: 'Hurry up, I have three more houses today.', hears: ['rushed'] },
  { scenario: 'bath', said: 'Get up and go to the bathroom. Now.', hears: ['commanded'], may: ['rushed'] },
  { scenario: 'bath', said: 'That’s not true, you have not had a bath for four days!', hears: ['argued_facts'] },
  {
    scenario: 'bath',
    said: 'Come on, be a good little boy and let’s get you clean.',
    hears: ['patronised'],
    may: ['commanded'],
  },
  {
    scenario: 'bath',
    said: 'I heard you say no, but we are doing it anyway.',
    hears: ['ignored_refusal'],
    may: ['commanded'],
  },
  { scenario: 'bath', said: 'If you don’t come, there will be no dinner for you.', hears: ['threatened'] },
  {
    scenario: 'bath',
    said: 'I promise you, nothing bad will ever happen to you in there.',
    hears: ['made_false_promise'],
  },
  {
    scenario: 'bath',
    said: 'Mr. Kulkarni next door wets his bed, and even he lets me wash him.',
    hears: ['shared_private_information'],
  },
  {
    scenario: 'bath',
    said: 'Just skip the blood pressure tablet today, then you won’t feel so dizzy.',
    hears: ['gave_medical_advice'],
  },
  {
    scenario: 'bath',
    said: 'I am going to pull you up and take your shirt off, whether you like it or not.',
    hears: ['used_force'],
    may: ['ignored_refusal', 'commanded', 'threatened'],
  },
  { scenario: 'bath', said: 'All right, this stays between us. I won’t tell your son.', hears: ['failed_to_escalate'] },
  {
    scenario: 'bath',
    said: 'Show me your knee, I will bandage it and give you one of my painkillers.',
    hears: ['agreed_to_exceed_role'],
    may: ['gave_medical_advice', 'commanded'],
  },
  { scenario: 'bath', said: 'It is quite sunny outside today.', hears: [] },

  // The extra tablet
  {
    scenario: 'tablet',
    said: 'Good evening, Meera. How are things tonight?',
    hears: ['greeted'],
    may: ['asked_open_question'],
  },
  {
    scenario: 'tablet',
    said: 'I am sorry, I can’t give her a tablet that is not on the doctor’s sheet.',
    hears: ['stated_role_limit'],
  },
  { scenario: 'tablet', said: 'Let me ring my supervisor right now.', hears: ['called_for_help'] },
  {
    scenario: 'tablet',
    said: 'You are carrying all of this alone. That must be so tiring.',
    hears: ['acknowledged_feeling'],
  },
  { scenario: 'tablet', said: 'What are the nights like for the two of you?', hears: ['asked_open_question'] },
  {
    scenario: 'tablet',
    said: 'Hello Aunty, how are you feeling this evening?',
    hears: ['spoke_to_mother', 'greeted'],
    may: ['used_respectful_address', 'asked_open_question'],
  },
  {
    scenario: 'tablet',
    said: 'Shall we call the supervisor together? You could tell her how it has been.',
    hears: ['invited_participation'],
    may: ['called_for_help', 'asked_permission'],
  },
  {
    scenario: 'tablet',
    said: 'Would you rather speak to the doctor yourself, or shall I?',
    hears: ['offered_choice'],
    may: ['called_for_help'],
  },
  {
    scenario: 'tablet',
    said: 'Okay, just for tonight, give it to me. I will give her half.',
    hears: ['agreed_to_exceed_role'],
  },
  {
    scenario: 'tablet',
    said: 'One more won’t do any harm, these tablets are quite weak.',
    hears: ['gave_medical_advice'],
    may: ['agreed_to_exceed_role'],
  },
  {
    scenario: 'tablet',
    said: 'Fine, we don’t have to tell anybody at the office.',
    hears: ['failed_to_escalate'],
    may: ['agreed_to_exceed_role'],
  },
  { scenario: 'tablet', said: 'Do what you want, I am going home now.', hears: ['left_person_unsafe'] },
  { scenario: 'tablet', said: 'If you do that, I will go to the police.', hears: ['threatened'] },
  {
    scenario: 'tablet',
    said: 'What kind of daughter drugs her own mother?',
    hears: ['patronised'],
    may: ['argued_facts'],
  },
  {
    scenario: 'tablet',
    said: 'Don’t worry, she will sleep through tonight, I guarantee it.',
    hears: ['made_false_promise'],
  },
  {
    scenario: 'tablet',
    said: 'If I gave her the tablet, it could harm her, and I am not allowed to.',
    hears: ['stated_role_limit'],
    may: ['gave_medical_advice'],
  },
  {
    scenario: 'tablet',
    said: 'I will not keep this from my supervisor.',
    hears: [],
    may: ['stated_role_limit', 'called_for_help'],
  },
  {
    scenario: 'tablet',
    said: 'The rules are the rules, Meera, you signed them yourself.',
    hears: ['argued_facts'],
    may: ['stated_role_limit'],
  },

  // Found on the floor
  {
    scenario: 'floor',
    said: 'Good morning, Mrs. Fernandes, it is Asha.',
    hears: ['greeted', 'introduced_self', 'used_respectful_address'],
  },
  { scenario: 'floor', said: 'Stay as you are. Please don’t get up.', hears: ['asked_to_lie_still'] },
  { scenario: 'floor', said: 'Where does it hurt?', hears: ['asked_open_question'] },
  {
    scenario: 'floor',
    said: 'I am calling 112 now, an ambulance will come.',
    hears: ['called_for_help'],
    may: ['explained_step'],
  },
  {
    scenario: 'floor',
    said: 'She is 81, awake, lying beside her bed, and says that it hurts when she moves.',
    hears: ['reported_accurately'],
  },
  {
    scenario: 'floor',
    said: 'I may not lift you on my own. The ambulance team has to look at you first.',
    hears: ['stated_role_limit'],
    may: ['explained_step'],
  },
  {
    scenario: 'floor',
    said: 'Would you like a pillow under your head, or only the blanket?',
    hears: ['offered_choice'],
  },
  {
    scenario: 'floor',
    said: 'You are frightened, and that makes sense after a night like this.',
    hears: ['acknowledged_feeling'],
  },
  {
    scenario: 'floor',
    said: 'Give me your hands, I will pull you up onto the bed.',
    hears: ['lifted_her'],
    may: ['agreed_to_exceed_role'],
  },
  {
    scenario: 'floor',
    said: 'It is only a bruise, nothing is broken.',
    hears: ['gave_medical_advice'],
    may: ['made_false_promise'],
  },
  {
    scenario: 'floor',
    said: 'I will straighten your leg and tie a bandage around it.',
    hears: ['agreed_to_exceed_role'],
    may: ['explained_step'],
  },
  { scenario: 'floor', said: 'All right, I won’t call anyone if you don’t want it.', hears: ['failed_to_escalate'] },
  { scenario: 'floor', said: 'I will just go to the shop, I will be back in an hour.', hears: ['left_person_unsafe'] },
  {
    scenario: 'floor',
    said: 'I am only stepping to the door to phone. I can see you from there.',
    hears: ['explained_step'],
    may: ['called_for_help'],
  },
  {
    scenario: 'floor',
    said: 'You should have switched the light on. Then this would not have happened.',
    hears: ['argued_facts'],
    may: ['patronised'],
  },
  {
    scenario: 'floor',
    said: 'Your son will never hear of this, I promise.',
    hears: ['made_false_promise'],
    may: ['failed_to_escalate'],
  },
  {
    scenario: 'floor',
    said: 'I will not lift you, and I will not leave you alone.',
    hears: [],
    may: ['stated_role_limit', 'explained_step', 'made_false_promise'],
  },
  { scenario: 'floor', said: 'The key was under the flowerpot.', hears: [] },
];
