/** What a report found. Used by both the browser and the server. */
export type Cell = {
  /** The number to show, or null if there isn't one. */
  value: number | null;
  num: number;
  den: number | null;
  /** The group is too small to show. */
  isHidden: boolean;
};

export type Person = {
  id: string;
  name: string;
  grade: string;
  school: string;
  num: number;
  den: number | null;
  /** Where they come in the list. Below 0 is behind, for credits. */
  place: number;
};

export type Result = {
  /** The bars, or the points along a line. */
  cats: { key: string; label: string }[];
  /** The lines, or the parts of each bar. */
  series: { key: string; label: string }[];
  /** By series, then by bar. */
  cells: Cell[][];
  /** For reports that are a list of students. */
  people?: Person[];
  /** How many numbers were hidden because the group is small. */
  hidden: number;
  /** How many bars or students didn't fit. */
  left: number;
  leftSeries?: number;
  /** The year it's compared with. */
  lastYear?: string;
  /** Whether the last bar is a forecast. */
  forecast?: boolean;
};

export const isEmpty = ({ cats, people }: Result) =>
  people ? people.length === 0 : cats.length === 0;
