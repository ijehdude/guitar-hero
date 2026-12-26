/** A few lines of IndexedDB. Without storage, as in some private windows, lists are empty and nothing is kept. */
const VERSION = 1;
const open = (name: string, store: string): Promise<IDBDatabase> => new Promise((resolve, reject) => {
  const r = indexedDB.open(name, VERSION);
  r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(store)) r.result.createObjectStore(store); };
  r.onsuccess = () => resolve(r.result);
  r.onerror = () => reject(r.error);
  r.onblocked = () => reject(new Error("blocked"));
});

export type Added = "new" | "there" | "failed";

export class Shelf<T> {
  private readonly name: string;
  private readonly store: string;
  private db: Promise<IDBDatabase> | null = null;
  constructor(name: string, store: string) { this.name = name; this.store = store; }

  private connect(): Promise<IDBDatabase> {
    return open(this.name, this.store).then((db) => {
      db.onclose = () => { this.db = null; };
      db.onversionchange = () => { db.close(); this.db = null; };
      return db;
    });
  }

  /** Phones close the connection of a page that has been in the background, so a call that fails gets a second go on a new one. */
  private async run<R>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<R>): Promise<R> {
    for (let again = true; ; again = false) {
      try {
        const db = await (this.db ??= this.connect());
        return await new Promise<R>((resolve, reject) => {
          const tx = db.transaction(this.store, mode), q = f(tx.objectStore(this.store));
          tx.oncomplete = () => resolve(q.result);
          tx.onerror = tx.onabort = () => reject(tx.error ?? q.error ?? new Error("storage stopped"));
        });
      } catch (e) {
        this.db = null;
        if (!again || /^(QuotaExceeded|Constraint)Error$/.test((e as Error).name)) throw e; // asking again changes nothing
      }
    }
  }
  /** Undefined when there is nothing under this name. Fails when the storage does not answer, which is not the same. */
  get(key: string): Promise<T | undefined> { return this.run<T | undefined>("readonly", (s) => s.get(key) as IDBRequest<T | undefined>); }
  keys(): Promise<string[]> { return this.run("readonly", (s) => s.getAllKeys()).then((k) => k.map(String), () => []); }
  /** True once it is safely on disk. */
  put(key: string, value: T): Promise<boolean> { return this.run("readwrite", (s) => s.put(value, key)).then(() => true, () => false); }
  /** Like `put`, but never over something that is there already. */
  add(key: string, value: T): Promise<Added> { return this.run("readwrite", (s) => s.add(value, key)).then(() => "new", (e: Error) => (e.name === "ConstraintError" ? "there" : "failed")); }
  /** True once it is gone. */
  remove(key: string): Promise<boolean> { return this.run("readwrite", (s) => s.delete(key)).then(() => true, () => false); }
}
