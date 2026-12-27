/** Shows a school's range of grades, such as "K–5". */
export function formatGrades(lowest: string | null, highest: string | null) {
  if (lowest && highest && lowest !== highest) return `${lowest}–${highest}`;
  return lowest ?? highest ?? "—";
}
