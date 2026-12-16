import { runMain } from './run-main.js';

await runMain(process.env, {
  exit: (code) => process.exit(code),
  error: (line) => console.error(line),
});
