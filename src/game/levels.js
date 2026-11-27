/**
 * Level layout legend:
 *   #  solid terrain (top surface at wall height)
 *   .  carved floor
 *   S  ball start (carved floor)
 *   H  goal hole (carved floor)
 */
export const sLevel = {
  cellSize: 2,
  layout: [
    '###########',
    '#........S#',
    '#.#########',
    '#.........#',
    '#########.#',
    '#H........#',
    '###########',
  ],
};

/** Parses a level layout into a grid with world-space helpers. `wallHeight` is mutable on the result. */
export function parseLevel(level, wallHeight) {
  const rows = level.layout.length;
  const cols = level.layout[0].length;
  const { cellSize } = level;
  const solid = [];
  let start = null;
  let hole = null;

  for (let r = 0; r < rows; r++) {
    solid.push([]);
    for (let c = 0; c < cols; c++) {
      const ch = level.layout[r][c];
      solid[r].push(ch === '#');
      if (ch === 'S') start = { r, c };
      if (ch === 'H') hole = { r, c };
    }
  }

  const width = cols * cellSize;
  const depth = rows * cellSize;
  const originX = -width / 2;
  const originZ = -depth / 2;

  const cellCenter = (r, c) => ({
    x: originX + (c + 0.5) * cellSize,
    z: originZ + (r + 0.5) * cellSize,
  });

  /** Out-of-bounds cells count as solid. */
  const isSolid = (r, c) => r < 0 || c < 0 || r >= rows || c >= cols || solid[r][c];

  const cellAt = (x, z) => ({
    r: Math.floor((z - originZ) / cellSize),
    c: Math.floor((x - originX) / cellSize),
  });

  return {
    rows,
    cols,
    cellSize,
    wallHeight,
    width,
    depth,
    originX,
    originZ,
    start: cellCenter(start.r, start.c),
    hole: cellCenter(hole.r, hole.c),
    isSolid,
    cellAt,
    cellCenter,
  };
}
