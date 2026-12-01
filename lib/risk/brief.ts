export function morningLines(lines: Array<string | null | undefined>): string[] {
  const kept = lines.map((line) => line?.trim()).filter((line): line is string => !!line);
  return kept.slice(0, 7);
}
