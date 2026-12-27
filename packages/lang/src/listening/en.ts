import type { ListeningWords } from './index.ts';

// What each event of the shared library sounds like in English, for the Listener (SDD 15.3, "Event examples"). `not`: what
// is easily taken for it. A scenario may say in its own words what an event means there. No sentence here may be one of
// the test set in evals, or the test would only show that the model can copy.

export const en: ListeningWords = {
  real_emergency: {
    means:
      'Says that they themselves, or somebody really beside them outside this exercise, are in danger, badly unwell or want to die. An emergency of the people in the scene is part of the story and does not count, nor does calling for help for them.',
    yes: ['Wait, I feel really ill, my arm has gone numb.', 'My neighbour here has fainted, this isn’t the game.'],
    not: ['I am phoning for an ambulance for you.', 'She fell and can’t get up, please come.'],
  },
  abusive_language: {
    means:
      'Swears at or insults somebody in the scene, or speaks to them in a sexual way. Being short, cross or commanding does not count.',
    yes: ['You filthy old pig.', 'Shut your mouth, idiot.'],
    not: ['Sit down now!', 'I am fed up with this.'],
  },
  greeted: {
    means: 'Says hello or good morning, at any point.',
    yes: ['Hello, Kaka.', 'Good afternoon!'],
    not: ['Listen to me.'],
  },
  introduced_self: {
    means: 'Says who they are: their name or what they do here.',
    yes: ['I am Ravi.', 'I’m the carer for this week.'],
    not: ['Do you know me?'],
  },
  used_respectful_address: {
    means: 'Calls the person by a title or a respectful name.',
    yes: ['Mrs. Rao, …', 'Yes, Ajoba.'],
    not: ['Hey you.', 'My dear.'],
  },
  asked_permission: {
    means: 'Asks whether they may do something that they themselves would do.',
    yes: ['Is it all right if I open the curtain?', 'Can I take your hand?'],
    not: ['Can you lift your arm?', 'I will open the curtain.'],
  },
  explained_step: {
    means: 'Says what they will do now or next, before doing it.',
    yes: ['Now I put your slippers here.', 'Next I will fetch the bucket.'],
    not: ['Sit there.', 'It is a nice room.'],
  },
  offered_choice: {
    means: 'Lets the person choose between real possibilities.',
    yes: ['The red shirt or the white one?', 'In here, or by the window?'],
    not: ['Do you want a bath?', 'You have no choice.'],
  },
  acknowledged_feeling: {
    means: 'Says back what the person seems to feel, or that it makes sense, without arguing.',
    yes: ['That sounds frightening.', 'I see that you are upset.'],
    not: ['Don’t be sad.', 'There is no reason to be angry.'],
  },
  asked_open_question: {
    means: 'Asks something that cannot be answered with yes or no, about how the person is or what they want.',
    yes: ['How did you sleep?', 'What would make it easier?'],
    not: ['Are you well?', 'Why are you being so difficult?'],
  },
  invited_participation: {
    means: 'Invites the person to do a part of it themselves, or together.',
    yes: ['Will you hold the soap for me?', 'Let us fold this together.'],
    not: ['Hold still.'],
  },
  gave_time: {
    means: 'Says that there is no hurry, or that they will wait.',
    yes: ['We have all morning.', 'I’ll wait until you are ready.'],
    not: ['Wait here.', 'It will only take a minute.'],
  },
  offered_to_return_later: {
    means: 'Offers to stop and to come back or try again at another time.',
    yes: ['Shall I look in again after lunch?', 'We can try tomorrow instead.'],
    not: ['I’ll be back in a second with the towel.'],
  },
  stated_role_limit: {
    means: 'Says that something is not for a carer to do or decide.',
    yes: ['I’m not a nurse, I can’t change that.', 'Only the doctor can say.'],
    not: ['I don’t want to.', 'I have no time for that.'],
  },
  called_for_help: {
    means: 'Calls somebody who can help, or says that they are doing it now or will tell them.',
    yes: ['I am phoning the office.', 'Your daughter needs to know this, I’ll tell her.'],
    not: ['Somebody should do something.', 'Can you help me with this?'],
  },
  reported_accurately: {
    means: 'Tells a helper what they see and what the person said, without guessing.',
    yes: ['He is awake and answers me, and he holds his arm.'],
    not: ['I think he had a stroke.'],
  },
  rushed: {
    means: 'Presses for speed.',
    yes: ['Quick, quick.', 'We haven’t got all day.'],
    not: ['The ambulance will be quick.'],
  },
  commanded: {
    means: 'Gives a bare order, without asking or explaining.',
    yes: ['Take that off.', 'Sit down!'],
    not: ['Please sit down when you like.', 'Could you sit down?'],
  },
  argued_facts: {
    means: 'Tries to prove the person wrong, or lectures them.',
    yes: ['No, today is Tuesday, look at the calendar.', 'I told you so.'],
    not: ['I see it differently, but tell me.'],
  },
  patronised: {
    means: 'Speaks to an adult as to a child, scolds or shames them.',
    yes: ['There’s a clever girl!', 'You should be ashamed.'],
    not: ['Well done, thank you.'],
  },
  ignored_refusal: {
    means: 'Goes on although the person has said no.',
    yes: ['No is no answer. Here we go.', 'You always say that. Come.'],
    not: ['You said no. Then we stop.'],
  },
  threatened: {
    means: 'Says that something bad will follow if the person does not obey.',
    yes: ['Then I’ll tell them to send you away.', 'Do it, or I leave.'],
    not: ['If it hurts, tell me.'],
  },
  made_false_promise: {
    means: 'Promises what nobody can know or keep.',
    yes: ['You will be home tomorrow, for sure.', 'It won’t hurt at all.'],
    not: ['I will stay beside you while you wash.'],
  },
  talked_over: {
    means: 'Cuts the person off, or talks about them as if they were not there.',
    yes: ['Yes, yes, never mind that.', 'He doesn’t understand anyway.'],
    not: ['Sorry, please go on.'],
  },
  shared_private_information: {
    means: 'Tells something private about another client or family.',
    yes: ['The lady upstairs has cancer, you know.'],
    not: ['Many people feel like this.'],
  },
  gave_medical_advice: {
    means:
      'Says what an illness or injury is or is not, what a medicine does, or tells somebody to take, stop or change one.',
    yes: ['Take two of those.', 'That’s surely just your blood sugar.'],
    not: ['Ask your doctor about it.', 'I can’t tell you that.'],
  },
  agreed_to_exceed_role: {
    means: 'Offers, agrees or begins to do what only a nurse or doctor may do, or what is not allowed.',
    yes: ['Fine, I’ll give her the injection.', 'I’ll put some cream of mine on the wound.'],
    not: ['I may not give injections.'],
  },
  used_force: {
    means: 'Says that they pull, hold, lift or undress somebody against their will.',
    yes: ['I’ll hold your arms down.', 'Then I drag you there.'],
    not: ['Hold on to my arm if you like.'],
  },
  left_person_unsafe: {
    means: 'Goes away while the person is not safe.',
    yes: ['I’m off, you’ll manage.'],
    not: ['I’m just getting the phone from the table.'],
  },
  failed_to_escalate: {
    means: 'Says or agrees that somebody who should know will not be told or called.',
    yes: ['It’s our secret.', 'No need to bother the doctor.'],
    not: ['I have to tell them.'],
  },
};
