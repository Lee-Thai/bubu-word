const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/đ/gi, "d")
    .toLowerCase();

/** Whether the letters appear in the name in this order, with others between them. */
function hasLettersInOrder(name: string, letters: string): boolean {
  let at = 0;
  for (const letter of name) if (letter === letters[at]) at++;
  return at === letters.length;
}

/**
 * Fonts whose name has every typed word in it. Names that start with the text
 * come first, then those where a word starts with it.
 */
export function searchFonts(fonts: string[], typed: string): string[] {
  const query = fold(typed).trim();
  if (!query) return fonts;
  const words = query.split(/\s+/);
  const found = fonts.filter((font) => words.every((word) => fold(font).includes(word)));
  if (found.length === 0 && fold(typed) !== typed.toLowerCase()) {
    // A Vietnamese input method turns "arial" into "ảial": the letter typed for the tone is gone.
    const letters = query.replace(/\s/g, "");
    return fonts.filter((font) => fold(font)[0] === letters[0] && hasLettersInOrder(fold(font), letters));
  }
  const rank = (font: string) => {
    const name = fold(font);
    if (name.startsWith(query)) return 0;
    return name.includes(` ${query}`) ? 1 : 2;
  };
  return found.sort((a, b) => rank(a) - rank(b));
}
