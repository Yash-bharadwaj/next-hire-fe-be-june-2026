/** Where every card of the org hierarchy goes. All sizes in pixels. */
export const CARD_WIDTH = 236;
export const CARD_HEIGHT = 92;
const GAP_X = 24;
const GAP_Y = 64;
const STACK_GAP_Y = 24;
/** Left of stacked cards, for the line that leads to them. */
const RAIL = 24;
/**
 * More people than this without a team in view are stacked in columns, which keeps the chart narrow.
 * Right below the top, the leaders stand side by side for longer.
 */
const MOST_SIDE_BY_SIDE = 1;
const MOST_BELOW_THE_TOP = 5;
const LEAST_IN_COLUMN = 4;
const MOST_COLUMNS = 4;

interface Point {
  x: number;
  y: number;
}

export interface Line {
  from: string;
  to: string;
  path: string;
}

export interface OrgLayout {
  width: number;
  positions: Map<string, Point>;
  lines: Line[];
}

interface Block {
  width: number;
  place: (x: number, y: number) => void;
}

/** A line along these points with rounded corners. */
const roundedPath = (points: Point[], radius = 10): string => {
  const parts = points.map((point, index) => {
    const [before, after] = [points[index - 1], points[index + 1]];
    if (!before) return `M ${point.x} ${point.y}`;
    if (!after) return `L ${point.x} ${point.y}`;
    const towards = (other: Point) => {
      const distance = Math.hypot(other.x - point.x, other.y - point.y);
      const share = distance ? Math.min(radius, distance / 2) / distance : 0;
      return `${point.x + (other.x - point.x) * share} ${point.y + (other.y - point.y) * share}`;
    };
    return `L ${towards(before)} Q ${point.x} ${point.y} ${towards(after)}`;
  });
  return parts.join(" ");
};

const inColumns = (ids: string[]): string[][] => {
  const rows = Math.max(LEAST_IN_COLUMN, Math.ceil(ids.length / MOST_COLUMNS));
  return Array.from({ length: Math.ceil(ids.length / rows) }, (_, index) =>
    ids.slice(index * rows, (index + 1) * rows),
  );
};

/**
 * Puts every manager above the middle of their team, with no two cards on top
 * of each other. `teamOf` gives the people to show below someone, so nobody for
 * a team that is closed.
 */
export const layOutOrg = (tops: string[], teamOf: (id: string) => string[]): OrgLayout => {
  const positions = new Map<string, Point>();
  const lines: Line[] = [];

  const sideBySide = (blocks: Block[]): Block => ({
    width: blocks.reduce((sum, { width }) => sum + width + GAP_X, -GAP_X),
    place: (x, y) => {
      let at = x;
      for (const block of blocks) {
        block.place(at, y);
        at += block.width + GAP_X;
      }
    },
  });

  const stack = (ids: string[]): Block => ({
    width: RAIL + CARD_WIDTH,
    place: (x, y) =>
      ids.forEach((id, index) => positions.set(id, { x: x + RAIL, y: y + index * (CARD_HEIGHT + STACK_GAP_Y) })),
  });

  const measure = (id: string, mostSideBySide = MOST_SIDE_BY_SIDE): Block => {
    const team = teamOf(id);
    if (team.length === 0) return { width: CARD_WIDTH, place: (x, y) => positions.set(id, { x, y }) };

    const leaders = team.filter((one) => teamOf(one).length > 0);
    const others = team.filter((one) => !leaders.includes(one));
    const isStacked = others.length > mostSideBySide;
    const below = sideBySide([
      ...leaders.map((one) => measure(one)),
      ...(isStacked ? inColumns(others).map(stack) : others.map((one) => measure(one))),
    ]);
    const width = Math.max(CARD_WIDTH, below.width);
    return {
      width,
      place: (x, y) => {
        const middle = x + width / 2;
        positions.set(id, { x: middle - CARD_WIDTH / 2, y });
        below.place(x + (width - below.width) / 2, y + CARD_HEIGHT + GAP_Y);
        const start = { x: middle, y: y + CARD_HEIGHT };
        const turn = start.y + GAP_Y / 2;
        for (const one of team) {
          const card = positions.get(one)!;
          const isBeside = isStacked && others.includes(one);
          const rail = card.x - RAIL / 2;
          const side = card.y + CARD_HEIGHT / 2;
          const top = card.x + CARD_WIDTH / 2;
          const points = isBeside
            ? [start, { x: middle, y: turn }, { x: rail, y: turn }, { x: rail, y: side }, { x: card.x, y: side }]
            : [start, { x: middle, y: turn }, { x: top, y: turn }, { x: top, y: card.y }];
          lines.push({ from: id, to: one, path: roundedPath(points) });
        }
      },
    };
  };

  const chart = sideBySide(tops.map((id) => measure(id, MOST_BELOW_THE_TOP)));
  chart.place(0, 0);
  return { width: chart.width, positions, lines };
};
