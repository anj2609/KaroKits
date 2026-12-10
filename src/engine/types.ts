/**
 * Engine config: catalog/<kit id>/engine.json.
 * Turns a kit from a preview into a working app by picking a module and giving it starter data.
 */

export interface OrdersConfig {
  module: "orders";
  /** kit role id -> what that role does in the orders flow */
  roles: Record<string, "buyer" | "seller" | "courier" | "admin">;
  deliveryFee: number;
  /** Paid to the courier per delivery */
  courierFee: number;
  /** Platform commission on each order, % */
  commissionPct: number;
  coupons: { code: string; percent: number; max: number }[];
  vendors: {
    id: string;
    name: string;
    emoji: string;
    tagline: string;
    eta: string;
    items: { id: string; name: string; price: number; emoji: string; category: string; veg?: boolean }[];
  }[];
}

export interface BookingsConfig {
  module: "bookings";
  roles: Record<string, "client" | "provider">;
  open: string; // "10:00"
  close: string; // "20:00"
  slotMinutes: number;
  days: number;
  /** % of the price taken upfront when the deposit capability is on */
  depositPct: number;
  services: { id: string; name: string; emoji: string; minutes: number; price: number; category: string }[];
  staff: { id: string; name: string; emoji: string; skills: string[] }[];
}

export interface PipelineConfig {
  module: "pipeline";
  roles: Record<string, "rep" | "manager">;
  /** In order. Mark the closing stages with outcome. */
  stages: { id: string; name: string; emoji: string; outcome?: "won" | "lost" }[];
  sources: string[];
  leads: { name: string; company?: string; phone: string; source: string; value: number; stage: string; note?: string }[];
}

export type EngineConfig = (OrdersConfig | BookingsConfig | PipelineConfig) & {
  /** kit feature id -> engine capability it controls. Switching the feature off in the Studio turns the capability off. */
  capabilities?: Record<string, string>;
};

/** What a module view receives */
export interface ViewContext<C extends EngineConfig = EngineConfig> {
  config: C;
  /** Capability names that are on */
  can: (capability: string) => boolean;
  user: EngineUser;
  appName: string;
  /** Set when the app takes real payments (Payments power-up on and Razorpay connected) */
  pay?: import("../lib/payments").PaySettings;
}

export interface EngineUser {
  id: string;
  role: string; // kit role id
  name: string;
  phone: string;
  /** e.g. the vendor a seller runs */
  linkedId?: string;
}
