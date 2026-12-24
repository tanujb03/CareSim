// @vitest-environment happy-dom
import { LANGUAGES, loadMessages } from '@caresim/lang';
import { CopilotPanel, Garland, PinField, UI_WORDS, useWords } from '@caresim/ui';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { Words } from './words.tsx';

afterEach(cleanup);

const control = { id: 'a', risk: 'safe' as const, describe: 'An example' };
// Everything any component puts into a sentence.
const values = { label: 'PIN', seconds: 1.5, word: 'paani', turn: 5, count: 3, total: 9, reviewed: 2, aiOnly: 1 };

function All() {
  const say = useWords();
  return UI_WORDS.map((word) => <p key={word}>{say(word, values)}</p>);
}

test.each(LANGUAGES)('every word of the components can be said in %s', async (language) => {
  const { container } = render(
    <Words language={language} messages={await loadMessages(language)}>
      <All />
    </Words>,
  );
  const said = [...container.querySelectorAll('p')].map((p) => p.textContent ?? '');
  expect(said).toHaveLength(UI_WORDS.length);
  // A word that cannot be found or filled in is shown as its key, or keeps its brackets.
  for (const [i, text] of said.entries()) expect(text, UI_WORDS[i]).not.toMatch(/^ui\.|[{}]|^$/);
});

test('the garland reads "Turn 5. Trust fell.", and the PIN "PIN, 6 digits"', async () => {
  render(
    <Words language="en" messages={await loadMessages('en')}>
      <Garland
        label="Your conversation"
        flowers={['half', 'droop', 'bloom', 'half', 'droop']}
        control={control}
        onOpen={() => {}}
      />
      <PinField label="PIN" control={control} value="" onChange={() => {}} />
      <CopilotPanel
        controls={{ shrink: control, close: control, message: control, talk: control }}
        steps={[]}
        listening="off"
        loudness={() => 0}
        onListening={() => {}}
        onSend={() => {}}
        onShrink={() => {}}
        onClose={() => {}}
      />
    </Words>,
  );
  expect(screen.getByRole('button', { name: 'Turn 5. Trust fell.' })).toBeTruthy();
  expect(screen.getByLabelText('PIN, 6 digits')).toBeTruthy();
  expect(screen.getByRole('textbox', { name: 'Message to the Copilot' })).toBeTruthy();
});
