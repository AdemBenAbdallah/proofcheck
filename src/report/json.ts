import type { ProofCheckReport } from '../types.js';

export function formatJsonReport(report: ProofCheckReport): string {
  return JSON.stringify(report, null, 2) + '\n';
}
