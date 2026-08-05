/**
 * Pins the run id and faker seed before workers fork, and prints them so any
 * failure in CI can be reproduced locally by copying the two values.
 */
export default function globalSetup(): void {
    process.env.RUN_ID ??= `run-${Date.now().toString(36)}`;
    process.env.SEED ??= String(Date.now() % 2 ** 31);

    console.log(`\nRUN_ID=${process.env.RUN_ID}  SEED=${process.env.SEED}  (replay with these to reproduce)\n`);
}
