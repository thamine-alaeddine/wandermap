/** Source of the current instant (port): keeps real time out of the domain. */
export interface Clock {
  now(): Date;
}
