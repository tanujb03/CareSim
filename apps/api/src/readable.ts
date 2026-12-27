/**
 * In which language a trainee reads about a visit before it starts. Their own, if it is one of those they may do it in:
 * nobody has approved the others for this scenario. Else English, if that is one, and else the first that is.
 */
export const readableIn = (own: string, offered: readonly string[]): string =>
  [own, 'en'].find((language) => offered.includes(language)) ?? offered[0] ?? 'en';
