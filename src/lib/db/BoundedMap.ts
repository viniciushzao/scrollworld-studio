/**
 * Bounded Map with FIFO/LRU eviction
 * Prevents memory leaks in high-scale environments by maintaining a maximum size limit.
 */
export class BoundedMap<K, V> extends Map<K, V> {
  constructor(private readonly maxSize: number = 500) {
    super();
    if (maxSize <= 0) {
      throw new Error("BoundedMap maxSize must be greater than 0");
    }
  }

  public override set(key: K, value: V): this {
    if (this.has(key)) {
      // Re-insert to refresh recency (LRU behavior)
      this.delete(key);
    } else if (this.size >= this.maxSize) {
      // Evict oldest entry
      const oldestKey = this.keys().next().value;
      if (oldestKey !== undefined) {
        this.delete(oldestKey);
      }
    }
    return super.set(key, value);
  }

  public getCapacity(): number {
    return this.maxSize;
  }
}

export default BoundedMap;
