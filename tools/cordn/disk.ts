// Private groups live in this browser only: one small key and value store.
// Several values are written together or not at all. GPL-3.0-or-later.
export interface Disk { get<T>(k: string): Promise<T | undefined>; keys(): Promise<string[]>; put(o: Record<string, unknown>): Promise<void> }
export function openDisk(name: string): Disk {
  let db: Promise<IDBDatabase> | null = null;
  const open = () => db || (db = new Promise<IDBDatabase>((ok, no) => {
    const r = indexedDB.open(name, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => ok(r.result); r.onerror = () => { db = null; no(new Error('this browser will not store private groups')); };
  }));
  const read = async (f: (s: IDBObjectStore) => IDBRequest) => { const d = await open(); return new Promise<any>((ok, no) => { const r = f(d.transaction('kv').objectStore('kv')); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); };
  return {
    get: (k) => read((s) => s.get(k)),
    keys: () => read((s) => s.getAllKeys()),
    // undefined removes a value. Resolves once it is on the disk.
    async put(o) {
      const d = await open();
      await new Promise<void>((ok, no) => {
        const t = d.transaction('kv', 'readwrite', { durability: 'strict' }), s = t.objectStore('kv');
        for (const [k, v] of Object.entries(o)) v === undefined ? s.delete(k) : s.put(v, k);
        t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error || new Error('could not save'));
      });
    },
  };
}
