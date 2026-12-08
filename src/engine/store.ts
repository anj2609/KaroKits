import { useEffect, useState, useSyncExternalStore } from "react";

/**
 * The engine's data layer. Today: saved in the browser and synced live between
 * every open frame and tab (BroadcastChannel). Swap `LocalAdapter` for a server
 * adapter later; modules only use this interface.
 */
export interface Row {
  id: string;
  createdAt: number;
  [key: string]: unknown;
}

export interface DataAdapter {
  list(collection: string): Row[];
  insert<T extends Row>(collection: string, row: Omit<T, "id" | "createdAt"> & Partial<Row>): T;
  update(collection: string, id: string, patch: Record<string, unknown>): void;
  remove(collection: string, id: string): void;
  subscribe(listener: () => void): () => void;
  reset(): void;
}

export function newId(prefix = "") {
  return prefix + Math.random().toString(36).slice(2, 8);
}

export class LocalAdapter implements DataAdapter {
  private data: Record<string, Row[]>;
  private listeners = new Set<() => void>();
  private channel: BroadcastChannel | null;
  private readonly key: string;
  private version = 0;

  constructor(namespace: string) {
    this.key = `karokits.engine.${namespace}`;
    this.data = this.read();
    this.channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(this.key) : null;
    this.channel?.addEventListener("message", () => {
      this.data = this.read();
      this.emit(false);
    });
    window.addEventListener("storage", (e) => {
      if (e.key === this.key) {
        this.data = this.read();
        this.emit(false);
      }
    });
  }

  private read(): Record<string, Row[]> {
    try {
      return JSON.parse(localStorage.getItem(this.key) ?? "{}");
    } catch {
      return {};
    }
  }

  private emit(broadcast = true) {
    this.version++;
    if (broadcast) {
      try {
        localStorage.setItem(this.key, JSON.stringify(this.data));
      } catch {
        /* storage full: keep working in memory */
      }
      this.channel?.postMessage(this.version);
    }
    this.listeners.forEach((l) => l());
  }

  isEmpty() {
    return Object.keys(this.data).length === 0;
  }

  list(collection: string): Row[] {
    return this.data[collection] ?? [];
  }

  insert<T extends Row>(collection: string, row: Omit<T, "id" | "createdAt"> & Partial<Row>): T {
    const full = { id: newId(), createdAt: Date.now(), ...row } as T;
    this.data = { ...this.data, [collection]: [...this.list(collection), full] };
    this.emit();
    return full;
  }

  update(collection: string, id: string, patch: Record<string, unknown>) {
    this.data = { ...this.data, [collection]: this.list(collection).map((r) => (r.id === id ? { ...r, ...patch } : r)) };
    this.emit();
  }

  remove(collection: string, id: string) {
    this.data = { ...this.data, [collection]: this.list(collection).filter((r) => r.id !== id) };
    this.emit();
  }

  subscribe(listener: () => void) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  reset() {
    this.data = {};
    try {
      localStorage.removeItem(this.key);
    } catch {
      /* ignore */
    }
    this.emit();
  }

  /** Bumps on every change; lets hooks re-read */
  getVersion = () => this.version;
}

/** Re-renders whenever any data changes */
export function useData(db: LocalAdapter) {
  useSyncExternalStore((cb) => db.subscribe(cb), db.getVersion);
  return db;
}

/** Ticks every `ms` so "2 min ago" labels stay fresh */
export function useNow(ms = 30000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

/** One shared adapter per namespace, so every frame and preview of an app sees the same data */
const adapters = new Map<string, LocalAdapter>();
export function adapterFor(namespace: string) {
  let a = adapters.get(namespace);
  if (!a) {
    a = new LocalAdapter(namespace);
    adapters.set(namespace, a);
  }
  return a;
}
