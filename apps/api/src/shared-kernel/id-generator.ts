/** Source of new unique identifiers (port). */
export interface IdGenerator {
  next(): string;
}
