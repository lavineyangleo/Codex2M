export type ProjectActivity = {
  checkedAt: number;
  counts: Record<string, number | null>;
  runningThreadIds?: string[];
};
