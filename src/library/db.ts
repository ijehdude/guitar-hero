/** A few lines of IndexedDB. Every call degrades to "nothing stored" in private browsing. */
const VERSION = 1;
const open = (name: string, store: string): Promise<IDBDatabase> => new Promise((resolve, reject) => {
  const r = indexedDB.open(name, VERSION);
  r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(store)) r.result.createObjectStore(store); };
  r.onsuccess = () => resolve(r.result);
  r.onerror = () => reject(r.error);
  r.onblocked = () => reject(new Error("blocked"));
});

export class Shelf<T> {
  private readonly name: string;
  private readonly store: string;
  private db: Promise<IDBDatabase> | null = null;
  constructor(name: string, store: string) { this.name = name; this.store = store; }

  private async run<R>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<R>, otherwise: R): Promise<R> {
    try {
      const db = await (this.db ??= open(this.name, this.store));
      return await new Promise<R>((resolve) => {
        const tx = db.transaction(this.store, mode), q = f(tx.objectStore(this.store));
        let out = otherwise;
        q.onsuccess = () => { out = q.result; };
        tx.oncomplete = () => resolve(out);
        tx.onerror = tx.onabort = () => resolve(otherwise);
      });
    } catch {
      this.db = null;
      return otherwise;
    }
  }
  get(key: string): Promise<T | undefined> { return this.run<T | undefined>("readonly", (s) => s.get(key) as IDBRequest<T | undefined>, undefined); }
  keys(): Promise<string[]> { return this.run("readonly", (s) => s.getAllKeys() as IDBRequest<IDBValidKey[]>, []).then((k) => k.map(String)); }
  /** True once it is safely on disk. */
  async put(key: string, value: T): Promise<boolean> { return (await this.run<IDBValidKey>("readwrite", (s) => s.put(value, key), "")) !== ""; }
  async remove(key: string): Promise<void> { await this.run<undefined>("readwrite", (s) => s.delete(key), undefined); }
}
