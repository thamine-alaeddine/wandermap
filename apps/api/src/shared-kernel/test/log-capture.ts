import { Writable } from 'node:stream';

/** A writable stream that keeps every log line it receives. */
export class LogCapture extends Writable {
  private readonly chunks: string[] = [];

  override _write(chunk: Buffer, _encoding: string, done: () => void): void {
    this.chunks.push(chunk.toString());
    done();
  }

  /** Every line written so far, parsed from pino's JSON output. */
  entries(): Record<string, unknown>[] {
    return this.chunks
      .join('')
      .split('\n')
      .filter((line) => line.trim() !== '')
      .map((line) => JSON.parse(line) as Record<string, unknown>);
  }

  /** The raw text written so far. */
  text(): string {
    return this.chunks.join('');
  }
}
