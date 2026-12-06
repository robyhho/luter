/**
 * The tutor's recent lines as the base64 PCM chunks they arrived in, so one can be played again. Only the newest
 * lines are kept, within a line count and a size, because a long conversation would otherwise fill the phone's memory.
 */
export class Clips {
  private clips = new Map<number, string[]>()
  private bytes = 0

  constructor(
    private maxLines: number,
    private maxBytes: number,
  ) {}

  /** Keeps a line's audio, and returns the ids of the older lines dropped to make room. */
  put(id: number, chunks: string[]): number[] {
    if (this.clips.has(id)) return []
    this.clips.set(id, chunks)
    this.bytes += size(chunks)
    const dropped: number[] = []
    // Oldest first; the line just added is the newest, so reaching it means it's the only one left.
    for (const [old, c] of this.clips) {
      if (old === id || (this.clips.size <= this.maxLines && this.bytes <= this.maxBytes)) break
      this.clips.delete(old)
      this.bytes -= size(c)
      dropped.push(old)
    }
    return dropped
  }

  get(id: number): string[] | undefined {
    return this.clips.get(id)
  }

  clear(): void {
    this.clips.clear()
    this.bytes = 0
  }
}

/** Decoded size, which is what the cap is in. */
function size(chunks: string[]): number {
  return chunks.reduce((n, c) => n + Math.floor((c.length * 3) / 4), 0)
}
