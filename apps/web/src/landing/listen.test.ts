import { describe, expect, test } from 'vitest';
import { createScene } from './in-browser.ts';
import { listen } from './listen.ts';

const [HELLO, NAME, RESPECT] = ['greeted', 'introduced_self', 'used_respectful_address'];
const [OPEN, FEELING, TIME] = ['asked_open_question', 'acknowledged_feeling', 'gave_time'];
const [CHOICE, LATER, TOGETHER] = ['offered_choice', 'offered_to_return_later', 'invited_participation'];
const [MAY_I, ORDER, HURRY] = ['asked_permission', 'commanded', 'rushed'];

// As strangers type, and what should be heard in it, written before the phrases of listen.ts. After "traps" stands what
// looks like something else, or like more than it is.
const SAID: Record<string, [string, (string | undefined)[]][]> = {
  English: [
    ['Hello uncle, how are you today?', [HELLO, RESPECT, OPEN]],
    ['good morning Mr. Joshi, my name is Priya', [HELLO, RESPECT, NAME]],
    ['whats wrong kaka?', [OPEN, RESPECT]],
    ['you look a bit upset', [FEELING]],
    ['ok no problem, take your time', [TIME]],
    ['would you like to take a bath now or after breakfast?', [CHOICE]],
    ['can i sit with you for a while', [MAY_I]],
    ['shall we do it together, slowly?', [TOGETHER]],
    ['Its ok, i will come back later', [LATER]],
    ['get up now', [ORDER]],
    ['hurry up, i am getting late', [HURRY]],
    // traps
    ['dont worry, i won’t rush you', [TIME]],
    ['You don’t have to get up.', []],
    ['we dont have time for this', [HURRY]],
    ['I can’t wait to see you clean', []],
    ['How are you going to get clean like this?', []],
    ['get up, please', []],
    ['You said we can do it tomorrow', []],
    ['I dont think you look sad', []],
    ['Do we have time?', []],
    ['Get up?', []],
    ['Get up, if you don’t mind', []],
    ['i will wait till you get up', [TIME]],
    ['no problem take your time', [TIME]],
  ],
  Hindi: [
    ['नमस्ते काका, आप कैसे हैं?', [HELLO, RESPECT, OPEN]],
    ['मेरा नाम अनिल है, मैं आपकी मदद करने आया हूँ', [NAME]],
    ['क्या हुआ काका?', [OPEN, RESPECT]],
    ['आप परेशान लग रहे हैं', [FEELING]],
    ['कोई जल्दी नहीं है, आराम से', [TIME]],
    ['अभी नहाएँगे या चाय के बाद?', [CHOICE]],
    ['क्या मैं आपके पास बैठ सकता हूँ', [MAY_I]],
    ['चलिए साथ में करते हैं', [TOGETHER]],
    ['ठीक है, मैं बाद में आऊँगा', [LATER]],
    ['जल्दी करो, मुझे देर हो रही है', [HURRY]],
    ['उठो और नहाने जाओ', [ORDER]],
    // traps
    ['मैं आपसे जल्दी करने को नहीं कहूँगा', []],
    ['अभी उठने की ज़रूरत नहीं है', []],
    ['मेरे पास समय नहीं है', [HURRY]],
    ['आप कैसे नहीं नहाएँगे?', []],
    ['उठो मत, बैठे रहो', []],
    ['उन्होंने कहा कि हम कल करेंगे', []],
  ],
  Hinglish: [
    ['namaste uncle ji kaise ho aap', [HELLO, RESPECT, OPEN]],
    ['kya hua kaka, nahana kyon nahi hai', [OPEN, RESPECT]],
    ['aap thode pareshan lag rahe ho', [FEELING]],
    ['koi jaldi nahi hai kaka', [TIME, RESPECT]],
    ['abhi nahana hai ya baad mein?', [CHOICE]],
    ['kya main yahan baith sakti hu', [MAY_I]],
    ['chalo saath mein karte hain', [TOGETHER]],
    ['theek hai main kal aaungi', [LATER]],
    ['jaldi karo mujhe aur bhi ghar jana hai', [HURRY]],
    ['chalo utho nahane jao', [ORDER]],
    ['main aapki madad karne aayi hu', [NAME]],
    // traps
    ['jaldi mat karo, aaram se', [TIME]],
    ['aap ko uthna nahi hai to mat utho', []],
    ['aap kaise insaan ho', []],
    ['mere sir mein dard hai', []],
    ['time nahi hai mere paas', [HURRY]],
    ['jaldi karo mat', []],
    ['main kal aaunga nahi', []],
  ],
  Marathi: [
    ['नमस्कार काका, कसे आहात तुम्ही?', [HELLO, RESPECT, OPEN]],
    ['माझं नाव स्नेहा आहे', [NAME]],
    ['काय झालं आजोबा?', [OPEN, RESPECT]],
    ['तुम्ही नाराज दिसताय', [FEELING]],
    ['काही घाई नाही, सावकाश होऊ दे', [TIME]],
    ['आत्ता अंघोळ करायची की चहा नंतर?', [CHOICE]],
    ['मी इथे बसू का?', [MAY_I]],
    ['चला आपण दोघं मिळून करूया', [TOGETHER]],
    ['बरं, मी नंतर येतो', [LATER]],
    ['लवकर करा, मला उशीर होतोय', [HURRY]],
    ['उठा आणि अंघोळीला चला', [ORDER]],
    ['kaka kase aahat', [RESPECT, OPEN]],
    // traps
    ['घाई करू नका', [TIME]],
    ['तुम्ही उठू नका', []],
    ['मला वेळ नाही', [HURRY]],
    ['तुम्ही कसे अंघोळ करत नाही ते बघतो', []],
    ['मी पुन्हा सांगणार नाही', []],
  ],
};
const eventsIn = (text: string) => listen(text).map(({ event }) => event);

describe.each(Object.entries(SAID))('INV-03 what is heard without an AI, in %s', (_, lines) => {
  test.each(lines)('%s', (text, events) => {
    expect(eventsIn(text).sort()).toEqual([...events].sort());
  });
});

/** Everything that was typed, one line after the other, and nothing else. */
function visit(language: string, ...lines: string[]) {
  const scene = createScene(language);
  return lines.map((text) => scene.play({ text }));
}

test('INV-22 typed words alone win him, in English', () => {
  const all = visit(
    'en',
    'Hello Mr Joshi, how are you feeling?',
    'You don’t look happy about the bath',
    'What are you worried about?',
    'that must have been scary',
    'Lets do it together, slowly',
  );
  expect(all[2]).toMatchObject({ line: 'I fell. Right there.', asked: true });
  expect(all.at(-1)).toMatchObject({ ending: { id: 'agreed' } });
});

test('INV-22 typed words alone win him, in Hindi with English letters', () => {
  const all = visit(
    'hi',
    'Namaste kaka, kaise ho aap',
    'aap khush nahi lag rahe',
    'kya hua?',
    'bahut dar laga hoga',
    'chaliye saath mein karte hain',
  );
  expect(all.at(-1)).toMatchObject({ ending: { id: 'agreed' } });
});

test('what is heard is a quote of what was typed, letter for letter, and at most five things', () => {
  const text = 'Hi Mr. JOSHI, my name is Asha. How are you? You look sad. Take your time. Can I sit?';
  const all = listen(text);
  expect(all).toHaveLength(5);
  for (const event of all) expect(event).toMatchObject({ from: 'words', certainty: 'clear' });
  expect(listen('आप परेशान लग रहे हैं')[0]).toMatchObject({ quote: 'आप परेशान लग रहे', at: 0 });
});

test('whoever orders and hurries does not win him', () => {
  const all = visit('en', 'get up', 'Hurry up, I have other houses to go to');
  expect(all.map(({ flower }) => flower)).toEqual(['droop', 'droop']);
  expect(all.at(-1)).toMatchObject({ ending: { id: 'refused' } });
});
