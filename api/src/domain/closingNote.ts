// BR3.5: a closing note needs at least 3 letters or digits (any script).
const LETTER_OR_DIGIT = /[\p{L}\p{N}]/gu;

export const MIN_CLOSING_NOTE_CHARS = 3;

export function countLettersAndDigits(text: string): number {
  return text.match(LETTER_OR_DIGIT)?.length ?? 0;
}

export function isValidClosingNote(text: string): boolean {
  return countLettersAndDigits(text) >= MIN_CLOSING_NOTE_CHARS;
}
