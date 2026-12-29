const COLORS: Record<string, string> = { "#": "line", o: "paper", "*": "accent" };

export interface PixelArtProps {
  /**
   * The picture line by line, a character for each pixel: `#` is the outline, `o` the paper, `*` the accent;
   * anything else stays transparent.
   */
  rows: readonly string[];
  /** How large a pixel is on the screen. */
  scale?: number;
}

/** A small picture out of visible pixels, for a `WorkbenchIcon`. It is decoration: the text next to it names it. */
export function PixelArt({ rows, scale = 3 }: PixelArtProps) {
  const width = Math.max(...rows.map((row) => row.length));
  return (
    <svg
      className="g-pixels"
      viewBox={`0 0 ${width} ${rows.length}`}
      width={width * scale}
      height={rows.length * scale}
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      {rows.flatMap((row, y) =>
        // Neighbors of one color are one shape.
        [...row.matchAll(/#+|o+|\*+/g)].map(({ 0: run, index }) => (
          <rect
            key={`${index} ${y}`}
            className={`g-pixels__${COLORS[run[0]!]}`}
            x={index}
            y={y}
            width={run.length}
            height={1}
          />
        )),
      )}
    </svg>
  );
}

/** A notepad with ticks. */
export const ChecklistArt = ({ scale }: Pick<PixelArtProps, "scale">) => <PixelArt rows={CHECKLIST} scale={scale} />;

/** Three people. */
export const PeopleArt = ({ scale }: Pick<PixelArtProps, "scale">) => <PixelArt rows={PEOPLE} scale={scale} />;

/** Folders that lie on each other. */
export const FoldersArt = ({ scale }: Pick<PixelArtProps, "scale">) => <PixelArt rows={FOLDERS} scale={scale} />;

/** A flag on a hill. */
export const FlagArt = ({ scale }: Pick<PixelArtProps, "scale">) => <PixelArt rows={FLAG} scale={scale} />;

const CHECKLIST = [
  "....#..#..#..#..#..#....",
  "..####################..",
  "..#oo#oo#oo#oo#oo#oo##..",
  "..#oooooooooooooooooo#..",
  "..#ooooo**ooooooooooo##.",
  "..#oooo**oooooooooooo##.",
  "..#**o**oo#########oo##.",
  "..#o***oooooooooooooo##.",
  "..#oo*ooooooooooooooo##.",
  "..#ooooo**ooooooooooo##.",
  "..#oooo**oooooooooooo##.",
  "..#**o**oo#######oooo##.",
  "..#o***oooooooooooooo##.",
  "..#oo*ooooooooooooooo##.",
  "..#oooooooooooooooooo##.",
  "..#o####oo########ooo##.",
  "..#o#oo#ooooooooooooo##.",
  "..#o####ooooooooooooo##.",
  "..#oooooooooooooooooo##.",
  "..#####################.",
  "....###################.",
];

const PEOPLE = [
  "............######............",
  "...........#oooooo#...........",
  "....####..#oooooooo#..####....",
  "...#oooo#.#oo#oo#oo#.#oooo#...",
  "..#oooooo##oooooooo##oooooo#..",
  "..#o#oo#o##oo#oo#oo##o#oo#o#..",
  "..#oooooo#.#oo##oo#.#oooooo#..",
  "..#oo##oo#..#oooo#..#oo##oo#..",
  "...#oooo#....####....#oooo#...",
  "....####..##########..####....",
  "..######.#**********#.######..",
  ".#oooooo#************#oooooo#.",
  "#ooooooo#************#ooooooo#",
  "#ooooooo#**#******#**#ooooooo#",
  "#oo#oooo#**#******#**#oooo#oo#",
  "#oo#oooo#**#******#**#oooo#oo#",
  "#oo#oooo#**#******#**#oooo#oo#",
  "##############################",
];

const FOLDERS = [
  "........########............",
  "........#oooooo#............",
  "........#oooooo#############",
  "....########ooooooooooooooo#",
  "....#oooooo#ooooooooooooooo#",
  "....#oooooo#############ooo#",
  "########ooooooooooooooo#ooo#",
  "#******#ooooooooooooooo#ooo#",
  "#******#############ooo#ooo#",
  "#******************#ooo#ooo#",
  "#******************#ooo#ooo#",
  "#***############***#ooo#ooo#",
  "#***#oooooooooo#***#ooo#ooo#",
  "#***#o########o#***#ooo#ooo#",
  "#***#oooooooooo#***#ooo#####",
  "#***#oooooooooo#***#ooo#....",
  "#***############***#ooo#....",
  "#******************#####....",
  "#******************#........",
  "#******************#........",
  "####################........",
];

const FLAG = [
  "......###...............",
  "......#o#####........###",
  "......#o#****##....##**#",
  "......#o#******####****#",
  "......#o#**************#",
  "......#o#**************#",
  "......#o#**************#",
  "......#o#**************#",
  "......#o#**************#",
  "......#o#**************#",
  "......#o#####********###",
  "......#o#....##****##...",
  "......#o#......####.....",
  "......#o#...............",
  "......#o#...............",
  "......#o#...............",
  "....###o#######.........",
  "..##ooo#ooooooo##.......",
  ".#ooooooooooooooo#......",
  "#ooooooooooooooooo#.....",
  "###################.....",
];
