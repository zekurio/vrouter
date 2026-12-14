// Counts as the usage page writes them, in the reader's locale.
export const number = (n: number) => n.toLocaleString();
export const plural = (n: number, noun: string) =>
  `${number(n)} ${noun}${n === 1 ? "" : "s"}`;
