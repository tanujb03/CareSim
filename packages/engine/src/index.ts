/** Every number in a scenario's state stays between 0 and 10 (design, section 7). */
export function keepInRange(value: number): number {
  return Math.min(10, Math.max(0, value));
}
