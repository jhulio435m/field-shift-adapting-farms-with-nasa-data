/** Prevent responses from an old field/language/scenario from entering the active chat. */
export class ConversationScope {
  private key = '';
  private generation = 0;

  update(key: string): void {
    if (key !== this.key) {
      this.key = key;
      this.invalidate();
    }
  }

  invalidate(): void { this.generation += 1; }
  capture(): number { return this.generation; }
  isCurrent(generation: number): boolean { return this.generation === generation; }
}
