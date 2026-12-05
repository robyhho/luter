/** Translates tutor lines in the background, one request at a time so results come back in transcript order. */
export class TranslationQueue {
  private tail: Promise<void> = Promise.resolve()

  constructor(
    private translate: (text: string) => Promise<string>,
    private onResult: (lineId: number, translation: string | null) => void,
  ) {}

  add(lineId: number, text: string): void {
    this.tail = this.tail.then(async () => {
      let result: string | null = null
      try {
        result = await this.translate(text)
      } catch (err) {
        console.warn('[luter] translation failed', err)
      }
      this.onResult(lineId, result)
    })
  }

  /** Resolves once every queued line has its result. */
  idle(): Promise<void> {
    return this.tail
  }
}
