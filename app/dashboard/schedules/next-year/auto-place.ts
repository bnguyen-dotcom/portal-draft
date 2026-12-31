import { hasPeriods } from "../../../lib/attendance-kinds";

export type OpenClass = {
  id: string;
  /** Null for elementary classrooms, like the period. */
  course: string | null;
  period: number | null;
  /** For elementary classrooms. */
  grades: string[];
  seats: number | null;
};

export type StudentToPlace = {
  id: string;
  /** Next year's grade. */
  grade: string;
  repeats: boolean;
  /** This year's classes with a period, then any from earlier years. */
  took: string[];
  before: string[];
  /** Next year's classes they already have. */
  places: string[];
};

/** What a student in the district takes this year, and took before that. */
export type Path = {
  grade: string;
  now: string[];
  last: string[];
  /** Any earlier year, last year too. */
  before: string[];
};

/** A class most students go on to is needed. Others fill the free periods. */
const NEEDED = 0.6;
/** With fewer students than this to go by, the whole grade decides. */
const ENOUGH = 8;
const ROUNDS = 8;

const add = (counts: Map<string, number>, key: string) =>
  counts.set(key, (counts.get(key) ?? 0) + 1);
const pairOf = (a: string, b: string) => (a < b ? `${a}\n${b}` : `${b}\n${a}`);

/** Learns from this year which classes follow which, grade by grade. */
function learn(paths: Path[]) {
  const grades = new Map<
    string,
    {
      students: number;
      now: Map<string, number>;
      last: Map<string, number>;
      after: Map<string, number>;
      together: Map<string, number>;
      again: Map<string, number>;
    }
  >();
  for (const { grade, now, last, before } of paths) {
    const seen = grades.get(grade) ?? {
      students: 0,
      now: new Map(),
      last: new Map(),
      after: new Map(),
      together: new Map(),
      again: new Map(),
    };
    grades.set(grade, seen);
    seen.students += 1;
    for (const course of last) add(seen.last, course);
    now.forEach((course, index) => {
      add(seen.now, course);
      if (before.includes(course)) add(seen.again, course);
      for (const earlier of last) add(seen.after, `${earlier}\n${course}`);
      for (const other of now.slice(index + 1)) {
        add(seen.together, pairOf(course, other));
      }
    });
  }
  return {
    /** How likely a student is to take this class, from 0 to 1. */
    chance({ grade, took, repeats }: StudentToPlace, course: string) {
      const seen = grades.get(grade);
      const usual = seen ? (seen.now.get(course) ?? 0) / seen.students : 0;
      if (repeats && took.length > 0) {
        return took.includes(course) ? 1 : usual / 2;
      }
      const known = took.filter(
        (item) => (seen?.last.get(item) ?? 0) >= ENOUGH,
      );
      if (!seen || known.length === 0) return usual;
      return Math.max(
        ...known.map(
          (item) =>
            (seen.after.get(`${item}\n${course}`) ?? 0) / seen.last.get(item)!,
        ),
      );
    },
    /**
     * Classes students in this grade have often had before: band, or US
     * History, which middle and high schools both teach.
     */
    canRepeat(grade: string, course: string) {
      const seen = grades.get(grade);
      const again = seen?.again.get(course) ?? 0;
      return again >= 2 && again / seen!.now.get(course)! >= 0.2;
    },
    /** Classes nobody takes together, like English 11 and AP English. */
    isEither(grade: string, a: string, b: string) {
      const seen = grades.get(grade);
      if (!seen || seen.together.has(pairOf(a, b))) return false;
      const expected =
        ((seen.now.get(a) ?? 0) * (seen.now.get(b) ?? 0)) / seen.students;
      return expected >= 3;
    },
  };
}

type Learned = ReturnType<typeof learn>;

/** Finds classes for one student's free periods. */
function fill(
  student: StudentToPlace,
  classes: OpenClass[],
  periods: number[],
  learned: Learned,
  taken: ReadonlyMap<string, number>,
) {
  const own = classes.filter(({ id }) => student.places.includes(id));
  const free = new Set(
    periods.filter((period) => !own.some((item) => item.period === period)),
  );
  const chosen = own.flatMap(({ course }) => (course ? [course] : []));
  const fits = (course: string, others: string[]) =>
    !others.some(
      (other) =>
        other === course || learned.isEither(student.grade, course, other),
    );
  const openness = ({ id, seats }: OpenClass) =>
    seats === null
      ? 1 / (1 + (taken.get(id) ?? 0) / 30)
      : (seats - (taken.get(id) ?? 0)) / seats;
  const open = classes.filter(
    (item) => item.period !== null && item.course && openness(item) > 0,
  );

  const had = new Set([...student.took, ...student.before]);
  const wanted = [...new Set(open.map((item) => item.course!))]
    .filter(
      (course) =>
        !had.has(course) ||
        student.repeats ||
        learned.canRepeat(student.grade, course),
    )
    .map((course) => ({ course, chance: learned.chance(student, course) }))
    .filter(({ chance }) => chance > 0)
    .sort((a, b) => b.chance - a.chance);

  const needed: string[] = [];
  for (const { course, chance } of wanted) {
    if (chance < NEEDED || needed.length === free.size) break;
    if (fits(course, [...chosen, ...needed])) needed.push(course);
  }
  const options = needed.map((course) =>
    open.filter((item) => item.course === course && free.has(item.period!)),
  );

  // Try every way to fit the needed classes, and keep the one with the most
  // of them and the emptiest rooms.
  let best: OpenClass[] = [];
  let bestScore = -1;
  function search(index: number, picked: OpenClass[], score: number) {
    if (score + (options.length - index) * 101 <= bestScore) return;
    if (index === options.length) {
      best = picked;
      bestScore = score;
      return;
    }
    for (const item of options[index]) {
      if (picked.some(({ period }) => period === item.period)) continue;
      search(index + 1, [...picked, item], score + 100 + openness(item));
    }
    search(index + 1, picked, score);
  }
  search(0, [], 0);

  const picked = [...best];
  for (const item of picked) free.delete(item.period!);
  // Then the periods with the fewest choices first.
  while (free.size > 0) {
    const courses = [...chosen, ...picked.map((item) => item.course!)];
    const choices = [...free].map((period) => ({
      period,
      items: open.flatMap((item) => {
        const chance =
          wanted.find(({ course }) => course === item.course)?.chance ?? 0;
        return item.period === period &&
          chance > 0 &&
          fits(item.course!, courses)
          ? [{ item, score: chance * (0.3 + openness(item)) }]
          : [];
      }),
    }));
    choices.sort((a, b) => a.items.length - b.items.length);
    const [{ period, items }] = choices;
    free.delete(period);
    items.sort((a, b) => b.score - a.score);
    if (items.length > 0) picked.push(items[0].item);
  }
  return picked;
}

export type Placed = { student: string; planned: string };

/**
 * Suggests classes for a school's students, without moving anyone who already
 * has one or going over a class's seats. Some periods can stay empty.
 */
export function autoPlace(
  classes: OpenClass[],
  students: StudentToPlace[],
  paths: Path[],
): Placed[] {
  const start = new Map<string, number>();
  for (const { places } of students) {
    for (const id of places) add(start, id);
  }

  // Elementary: whichever of the grade's classrooms has the fewest students.
  const rooms = classes.filter((item) => item.period === null);
  const placed: Placed[] = [];
  for (const student of students) {
    if (hasPeriods(student.grade)) continue;
    if (rooms.some(({ id }) => student.places.includes(id))) continue;
    const [room] = rooms
      .filter(
        ({ id, grades, seats }) =>
          grades.includes(student.grade) &&
          (start.get(id) ?? 0) < (seats ?? Infinity),
      )
      .sort((a, b) => (start.get(a.id) ?? 0) - (start.get(b.id) ?? 0));
    if (!room) continue;
    add(start, room.id);
    placed.push({ student: student.id, planned: room.id });
  }

  const byPeriod = classes.filter((item) => item.period !== null);
  const periods = [...new Set(byPeriod.map((item) => item.period!))].sort(
    (a, b) => a - b,
  );
  if (periods.length === 0) return placed;
  const learned = learn(paths);
  let order = students.filter(({ grade }) => hasPeriods(grade));
  let best: { gaps: number; placed: Placed[] } | null = null;
  for (let round = 0; round < ROUNDS; round += 1) {
    const taken = new Map(start);
    const result: Placed[] = [];
    const stuck = new Set<string>();
    let gaps = 0;
    for (const student of order) {
      const picked = fill(student, byPeriod, periods, learned, taken);
      for (const { id } of picked) {
        add(taken, id);
        result.push({ student: student.id, planned: id });
      }
      const has = byPeriod.filter(({ id }) => student.places.includes(id));
      const missing = periods.length - has.length - picked.length;
      if (missing > 0) stuck.add(student.id);
      gaps += missing;
    }
    if (!best || gaps < best.gaps) best = { gaps, placed: result };
    if (gaps === 0) break;
    // Next time, those who missed out choose first.
    order = [
      ...order.filter(({ id }) => stuck.has(id)),
      ...order.filter(({ id }) => !stuck.has(id)),
    ];
  }
  return [...placed, ...(best?.placed ?? [])];
}
