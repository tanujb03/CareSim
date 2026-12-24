/** Staff sign in with an email and a password, trainees with an ID and a PIN (SDD 17.1). */
export const isEmail = (typed: string): boolean => typed.includes('@');

/** The ID is on a card in capitals, and phones like to begin with small letters. */
export const tidyLogin = (typed: string): string => {
  const login = typed.trim();
  return isEmail(login) ? login : login.toUpperCase();
};
