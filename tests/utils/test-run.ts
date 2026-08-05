// Both values are fixed once in global-setup, before workers fork, so every
// worker agrees on them and a failed run can be replayed exactly:
//   RUN_ID=run-abc123 SEED=1712345 npm test

/** Namespaces every record this run creates: parallel runs never collide, and
 *  orphaned data stays greppable during triage. */
export const RUN_ID = process.env.RUN_ID ?? 'local';

/** Base faker seed. Workers offset it by their index — see fixtures.ts. */
export const SEED = Number(process.env.SEED ?? 1);
