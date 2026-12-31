import { findQuote } from '@caresim/engine';
import { describe, expect, test } from 'vitest';
import { BATH } from '../../test/practice.ts';
import { neutralFor } from './neutral.ts';

const asha = (name = 'Asha Pawar') =>
  neutralFor({ names: [name], whole: ['SHAKTI-9150'], centre: 'Shakti Care Centre', content: BATH, told: [] });

describe('what a service reads of the trainee’s words', () => {
  test.each([
    ['I am Asha, your carer.', 'I am NameA, your carer.'],
    ['i am asha pawar', 'i am NameA NameB'],
    ['Aasha here. It’s Asha’s turn, not ASHA’S.', 'NameA here. It’s NameB’s turn, not NameC’S.'],
    ['मैं आशा हूँ, आशा पवार।', 'मैं NameA हूँ, NameA NameB।'],
    ['mera naam Asha hai', 'mera naam NameA hai'],
    ['My ID is shakti-9150 at Shakti Care Centre.', 'My ID is NameA at NameB.'],
    ['Ashaji, no. Call me ashatai. आशाला, आशेला, आशाताईंना.', 'NameA, no. Call me NameB. NameC, NameD, NameE.'],
    ['I am Asha from Shakti, i come from shakti.', 'I am NameA from NameB, i come from NameC.'],
    ['It takes care and shakti. Take care at home.', 'It takes care and shakti. Take care at home.'],
    ['Nobody is named here.', 'Nobody is named here.'],
    ['', ''],
  ])('%s', (said, read) => {
    const { hide, show } = asha();
    expect(hide(said)).toBe(read);
    expect(show(read)).toBe(said);
  });

  test('ordinary words stay, also when a name sounds or looks like them', () => {
    const said = 'As you can see, she took care of us. Stay in the centre.';
    expect(asha('Usha Khan Sathe Sai').hide(said)).toBe(said);
    expect(asha('Asha More').hide('One more step. More water? I am Asha More.')).toBe(
      'One more step. More water? I am NameA NameB.',
    );
  });

  test('short names are found in the other script too, and "से" stays, though it sounds like Sai', () => {
    expect(asha('Yash').hide('मैं यश हूँ, यशला सांगा.')).toBe('मैं NameA हूँ, NameB सांगा.');
    expect(asha('Jay').hide('मैं जय हूँ')).toBe('मैं NameA हूँ');
    expect(asha('Sai Kale').hide('धीरे से चलिए, कल मिलेंगे।')).toBe('धीरे से चलिए, कल मिलेंगे।');
  });

  test('a name that is a word counts where somebody says who they are, however it is written', () => {
    expect(asha('Grace Mane').hide('i am grace. My naam grace. Say grace with me.')).toBe(
      'i am NameA. My naam NameA. Say grace with me.',
    );
  });

  test('a trainee called Joshi does not take away the name of the man in the scene', () => {
    expect(asha('Asha Joshi').hide('Good morning, Mr. Joshi. I am Asha Joshi.')).toBe(
      'Good morning, Mr. Joshi. I am NameA Joshi.',
    );
  });

  test('INV-03 a quote is found again in the trainee’s own words', () => {
    const { hide, show } = asha();
    const said = 'Namaste. मेरा नाम आशा है, Kaka.';
    expect(hide(said)).not.toContain('आशा');
    expect(findQuote(said, show('मेरा नाम NameA है'))).toBe(1);
  });

  test('a label that was never given is left as it is', () => {
    expect(asha().show('NameA and NameZ')).toBe('NameA and NameZ');
  });
});
