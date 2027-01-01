/**
 * proofcheck could not do a check: a tool is missing, a file is not there, time ran out.
 * This says nothing about the proof, so it must never become a verdict.
 */
export class CouldNotCheckError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CouldNotCheckError';
  }
}
