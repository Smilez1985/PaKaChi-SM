/** Monotonic invalidation token for async UI work tied to a changing selection/context. */
export class AsyncContextEpoch {
  private epoch = 0;

  capture(): number {
    return this.epoch;
  }

  invalidate(): void {
    this.epoch++;
  }

  isCurrent(captured: number): boolean {
    return Number.isSafeInteger(captured) && captured === this.epoch;
  }
}
