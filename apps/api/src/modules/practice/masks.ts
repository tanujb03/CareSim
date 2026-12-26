// "Real patient details typed in: phone, ID and email patterns masked before saving or sending" (SDD 18).

/** Says nothing in any language. It is punctuation, so no word of it can ever be taken for a quote. */
const MASK = '•••••';

// A digit of any script, so ९८२० is found like 9820. Between two of them may be what people type there, and signs that
// nobody sees.
const NEXT = String.raw`[\s\p{Cf}().\-–]{0,3}\p{Nd}`;
/** From 10 digits: a phone number with or without its country, and an Aadhaar or ABHA number. */
const LONG_NUMBER = new RegExp(String.raw`\+?\p{Nd}(?:${NEXT}){9,}`, 'gu');
/** Such as 12-12-2026 or 1.5.26, as somebody says when something happened. A longer row of such parts is no date. */
const BEGINS_LIKE_DATE = /^(\p{Nd}{1,2})[./\-–](\p{Nd}{1,2})[./\-–](\p{Nd}{4}|\p{Nd}{2})(?![./\-–]?\p{Nd})/u;
/** PAN, a voter's card and a passport: letters and digits in a fixed form. */
const CARD = /(?<![\p{L}\p{Nd}])(?:[a-z]{5}\p{Nd}{4}[a-z]|[a-z]{3}\p{Nd}{7}|[a-z]\p{Nd}{7})(?![\p{L}\p{Nd}])/giu;
const EMAIL = /[^\s@<>(),;:]+@[^\s@<>(),;:]+\.[^\s@<>(),;:]{2,}/gu;

/** The number that digits of any script make. In each script the ten digits follow one another. */
const numberIn = (digits: string): number =>
  [...digits].reduce((sum, digit) => {
    let zero = digit.codePointAt(0) ?? 0;
    while (/\p{Nd}/u.test(String.fromCodePoint(zero - 1)) && (digit.codePointAt(0) ?? 0) - zero < 9) zero--;
    return sum * 10 + ((digit.codePointAt(0) ?? 0) - zero);
  }, 0);

/** The date a number begins with, if there is such a day and such a month. */
function dateAt(found: string): string | undefined {
  const [date, day = '', month = ''] = BEGINS_LIKE_DATE.exec(found) ?? [];
  const isDate = numberIn(day) >= 1 && numberIn(day) <= 31 && numberIn(month) >= 1 && numberIn(month) <= 12;
  return date !== undefined && isDate ? date : undefined;
}

const maskNumber = (found: string): string => {
  const date = dateAt(found);
  // A date, and then perhaps a number of its own.
  return date === undefined ? MASK : date + found.slice(date.length).replace(LONG_NUMBER, MASK);
};

/** The same words, without a phone number, the number of an identity card or an email address in them. */
export const masked = (text: string): string =>
  text.replace(EMAIL, MASK).replace(CARD, MASK).replace(LONG_NUMBER, maskNumber);
