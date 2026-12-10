import type { HoleDefinition, TeeBox } from './db';
import type { LocalCourse } from './local/types';
import type { HoleMeta } from '~/bets/engine/types';

export interface CourseTeeOption {
  id: string;
  name: string;
  color: string;
  swatchHex: string;
  totalYardage: number;
  totalPar: number;
  holesCount: number;
  holes: HoleMeta[];
}

export const STANDARD_TEES: Array<{ name: string; color: string; swatchHex: string }> = [
  { name: 'Black', color: 'black', swatchHex: '#1E293B' },
  { name: 'Blue', color: 'blue', swatchHex: '#2563EB' },
  { name: 'White', color: 'white', swatchHex: '#F8FAFC' },
  { name: 'Gold', color: 'gold', swatchHex: '#EAB308' },
  { name: 'Red', color: 'red', swatchHex: '#DC2626' },
];

export function teeColorToHex(color?: string): string {
  const c = (color || '').trim().toLowerCase();
  if (c.startsWith('#')) return c;
  switch (c) {
    case 'black':
    case 'tips':
    case 'championship':
      return '#1E293B';
    case 'blue':
      return '#2563EB';
    case 'white':
      return '#F8FAFC';
    case 'gold':
    case 'yellow':
    case 'senior':
      return '#EAB308';
    case 'red':
    case 'forward':
      return '#DC2626';
    case 'green':
      return '#16A34A';
    case 'silver':
    case 'gray':
    case 'grey':
      return '#94A3B8';
    default:
      return '#2EC97E';
  }
}

/**
 * Extracts all playable Tee sets from a hydrated LocalCourse, computing
 * per-hole par, stroke index (handicap), and yardage for each tee.
 */
export function extractCourseTees(
  course: LocalCourse | null | undefined,
  maxHoles: number = 18,
): CourseTeeOption[] {
  const defs = [...(course?.holeDefinitions ?? [])]
    .filter((h): h is Partial<HoleDefinition> & { holeNumber: number } => Boolean(h.holeNumber))
    .sort((a, b) => a.holeNumber - b.holeNumber)
    .slice(0, maxHoles);

  if (defs.length === 0) return [];

  // Collect all distinct tee names/colors present across the course's hole definitions
  const teeKeys: Array<{ key: string; name: string; color: string }> = [];
  const seen = new Set<string>();

  for (const hd of defs) {
    const boxes: TeeBox[] = hd.tee_boxes ?? [];
    for (const tb of boxes) {
      const name = (tb.name || tb.color || 'Standard').trim();
      const key = name.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        teeKeys.push({ key, name, color: tb.color || name.toLowerCase() });
      }
    }
  }

  // If the course has hole definitions (pars & stroke indexes) but no named tee_boxes yet,
  // expose a clean "Standard" tee card so par & stroke index still auto-populate!
  if (teeKeys.length === 0) {
    const holes: HoleMeta[] = defs.map((hd, idx) => ({
      holeNumber: hd.holeNumber ?? idx + 1,
      par: hd.par ?? 4,
      handicap: hd.handicap && hd.handicap >= 1 && hd.handicap <= 18 ? hd.handicap : ((idx % 18) + 1),
    }));
    const totalPar = holes.reduce((acc, h) => acc + h.par, 0);
    return [
      {
        id: 'standard',
        name: 'Standard',
        color: 'white',
        swatchHex: teeColorToHex('white'),
        totalYardage: 0,
        totalPar,
        holesCount: holes.length,
        holes,
      },
    ];
  }

  // Build full tee option per distinct tee set
  return teeKeys
    .map((tk) => {
      let totalYardage = 0;
      const holes: HoleMeta[] = defs.map((hd, idx) => {
        const boxes: TeeBox[] = hd.tee_boxes ?? [];
        const matched = boxes.find(
          (b) => (b.name || b.color || '').trim().toLowerCase() === tk.key,
        );
        const yardage = matched?.yardage ? Math.round(Number(matched.yardage)) : undefined;
        if (yardage) totalYardage += yardage;

        const teePar = (matched as any)?.par;
        const teeHcp = (matched as any)?.handicap;

        const par = Number(teePar ?? hd.par ?? 4);
        const rawHcp = Number(teeHcp ?? hd.handicap ?? ((idx % 18) + 1));
        const handicap = rawHcp >= 1 && rawHcp <= 18 ? rawHcp : ((idx % 18) + 1);

        return {
          holeNumber: hd.holeNumber ?? idx + 1,
          par,
          handicap,
          yardage,
        };
      });

      const totalPar = holes.reduce((acc, h) => acc + h.par, 0);
      return {
        id: tk.key,
        name: tk.name,
        color: tk.color,
        swatchHex: teeColorToHex(tk.color),
        totalYardage,
        totalPar,
        holesCount: holes.length,
        holes,
      };
    })
    .sort((a, b) => b.totalYardage - a.totalYardage);
}
