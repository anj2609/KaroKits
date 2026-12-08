import type { ReactNode } from "react";
import type { LocalAdapter } from "./store";
import type { EngineConfig, ViewContext } from "./types";

export interface TabProps<C extends EngineConfig = EngineConfig> extends ViewContext<C> {
  db: LocalAdapter;
  /** Switch to another tab in this frame */
  go: (tabId: string) => void;
}

export interface Tab<C extends EngineConfig = EngineConfig> {
  id: string;
  label: string;
  icon: string;
  render: (p: TabProps<C>) => ReactNode;
}

export interface ModuleRole<C extends EngineConfig = EngineConfig> {
  tabs: (ctx: ViewContext<C>) => Tab<C>[];
  /** Some sides sign in as part of something: a restaurant owner picks their restaurant */
  link?: (config: C) => { label: string; options: { id: string; label: string; emoji: string }[] };
  /** Name used for the one-tap demo account */
  demoName: string;
}

export interface ModuleDef<C extends EngineConfig = EngineConfig> {
  /** Fill an empty app with starter data from engine.json */
  seed: (db: LocalAdapter, config: C) => void;
  roles: Record<string, ModuleRole<C>>;
}
