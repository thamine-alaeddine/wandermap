import { DomainError } from './shared-kernel/domain-error.js';
import { startServer } from './start-server.js';

export interface MainProcess {
  exit(code: number): void;
  error(line: string): void;
}

/** Starts the server; when it refuses to start, reports the error code and exits with 1. */
export const runMain = async (
  env: Record<string, string | undefined>,
  process: MainProcess,
): Promise<void> => {
  try {
    await startServer(env);
  } catch (error) {
    const code = error instanceof DomainError ? error.code : 'STARTUP_FAILED';
    process.error(`${code}: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
};
