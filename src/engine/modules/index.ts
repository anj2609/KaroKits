import type { ModuleDef } from "../module";
import { bookingsModule } from "./bookings";
import { ordersModule } from "./orders";
import { pipelineModule } from "./pipeline";

// Each module is typed with its own config; the frame treats them uniformly.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyModule = ModuleDef<any>;
export const MODULES: Record<"orders" | "bookings" | "pipeline", AnyModule> = {
  orders: ordersModule as AnyModule,
  bookings: bookingsModule as AnyModule,
  pipeline: pipelineModule as AnyModule,
};
