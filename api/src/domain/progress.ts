import type { Progress } from './entities';

// BR2.3 / C2: percent = floor(completed * 100 / total), and 0 when total is 0.
export function computeProgress(milestones: readonly { completed: boolean }[]): Progress {
  const total = milestones.length;
  const completed = milestones.filter((milestone) => milestone.completed).length;
  const percent = total === 0 ? 0 : Math.floor((completed * 100) / total);
  return { completed, total, percent };
}
