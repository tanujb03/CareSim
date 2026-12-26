// "Real patient details typed in: phone, ID and email patterns masked before saving or sending" (SDD 18).

/** Says nothing in any language. It is punctuation, so no word of it can ever be taken for a quote. */
const MASK = '•••••';

// A digit of any script, so ९८२० is found like 9820. Between two of them may be what people type there, and signs that
// nobody sees.
const NEXT = String.raw`[\s\p{Cf}().\-–]{0,3}\p{Nd}`;
/** From 10 digits: a phone number with or without its country, and an Aadhaar or ABHA number. */
const LONG_NUMBER = new RegExp(String.raw`\+?\p{Nd}(?:${NEXT}){9,}`, 'gu');
/** Such as 12-12-2026 or 1.5.26, as somebody says when something happened. */
const DATE = String.raw`\p{Nd}{1,2}[./\-–]\p{Nd}{1,2}[./\-–](?:\p{Nd}{4}|\p{Nd}{2})`;
const BEGINS_WITH_DATE = new RegExp(String.raw`^${DATE}(?!\p{Nd})`, 'u');
/** PAN, a voter's card and a passport: letters and digits in a fixed form. */
const CARD = /(?<![\p{L}\p{Nd}])(?:[a-z]{5}\p{Nd}{4}[a-z]|[a-z]{3}\p{Nd}{7}|[a-z]\p{Nd}{7})(?![\p{L}\p{Nd}])/giu;
const EMAIL = /[^\s@<>(),;:]+@[^\s@<>(),;:]+\.[^\s@<>(),;:]{2,}/gu;

const maskNumber = (found: string): string => {
  const [date] = BEGINS_WITH_DATE.exec(found) ?? [];
  // A date, and then perhaps a number of its own.
  return date === undefined ? MASK : date + found.slice(date.length).replace(LONG_NUMBER, MASK);
};

/** The same words, without a phone number, the number of an identity card or an email address in them. */
export const masked = (text: string): string =>
  text.replace(EMAIL, MASK).replace(CARD, MASK).replace(LONG_NUMBER, maskNumber);
