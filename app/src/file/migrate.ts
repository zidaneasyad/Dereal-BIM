import type { FormatMigration, Settings } from '../contracts';

export const VERSION = 1;
const steps: readonly FormatMigration[] = [];
export const migrate = (line: Settings, from: number): Settings =>
  steps.filter(s => s.from >= from).reduce((l, s) => s.run(l), line);
