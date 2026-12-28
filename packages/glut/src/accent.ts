/**
 * The color of a kind of thing, such as projects or people. It goes together with an icon and a word and says nothing
 * about a state: for those there are tones (`ok`, `warn`, `danger`).
 */
export const ACCENTS = ["ember", "petrol", "blue", "violet", "magenta", "olive", "slate"] as const;
export type Accent = (typeof ACCENTS)[number];

export const accentClass = (accent: Accent | undefined) => accent && `g-accent--${accent}`;
