import { useState } from "react";
import type { ModuleDef, TabProps } from "../module";
import { useNow, type LocalAdapter, type Row as DataRow } from "../store";
import type { OrdersConfig } from "../types";
import { PayCancelled, payApi, payNow } from "../../lib/payments";
import { Badge, Btn, Card, Empty, Page, Row, Section, Seg, Stat, Stats, Stepper, Timeline, ago, money } from "../ui";

type Status = "placed" | "accepted" | "ready" | "picked" | "delivered" | "rejected" | "cancelled";
interface Line { id: string; name: string; price: number; qty: number; emoji: string }
interface Order extends DataRow {
  buyerId: string;
  buyerName: string;
  vendorId: string;
  vendorName: string;
  lines: Line[];
  subtotal: number;
  fee: number;
  discount: number;
  total: number;
  coupon?: string;
  address: string;
  payment: "upi" | "cash";
  /** Real payments: the Razorpay payment id, the project whose account took it, and how a refund went */
  paymentId?: string;
  payProject?: string;
  paidWith?: string;
  refund?: string;
  status: Status;
  courierId?: string;
  courierName?: string;
  history: { status: Status; at: number }[];
}
interface Vendor extends DataRow {
  key: string;
  name: string;
  emoji: string;
  tagline: string;
  eta: string;
  open: boolean;
  items: { id: string; name: string; price: number; emoji: string; category: string; veg?: boolean; available: boolean }[];
}
interface Cart extends DataRow {
  userId: string;
  vendorId: string;
  lines: Record<string, number>;
}

const STEPS = [
  { id: "placed", label: "Order placed" },
  { id: "accepted", label: "Being prepared" },
  { id: "ready", label: "Ready for pickup" },
  { id: "picked", label: "On the way" },
  { id: "delivered", label: "Delivered" },
];
const LABEL: Record<Status, string> = { placed: "New", accepted: "Preparing", ready: "Ready", picked: "On the way", delivered: "Delivered", rejected: "Rejected", cancelled: "Cancelled" };

type P = TabProps<OrdersConfig>;
const vendors = (db: LocalAdapter) => db.list("vendors") as Vendor[];
const orders = (db: LocalAdapter) => (db.list("orders") as Order[]).slice().sort((a, b) => b.createdAt - a.createdAt);
const setStatus = (db: LocalAdapter, o: Order, status: Status, extra: Partial<Order> = {}) => {
  db.update("orders", o.id, { status, history: [...o.history, { status, at: Date.now() }], ...extra });
  // a real payment comes back automatically when the order is rejected or cancelled
  if ((status === "rejected" || status === "cancelled") && o.paymentId && o.payProject)
    payApi.refund(o.payProject, { paymentId: o.paymentId }).then(
      (r) => db.update("orders", o.id, { refund: r.refunded > 0 ? `${money(r.refunded)} refunded (3–5 days)` : "Already refunded" }),
      (e: Error) => db.update("orders", o.id, { refund: `Refund didn't go through: ${e.message}` }),
    );
};

/* ---------------- customer ---------------- */

function cartOf(db: LocalAdapter, userId: string) {
  return (db.list("carts") as Cart[]).find((c) => c.userId === userId);
}
function setQty(db: LocalAdapter, userId: string, vendorId: string, itemId: string, qty: number) {
  const c = cartOf(db, userId);
  if (!c || c.vendorId !== vendorId) {
    if (c) db.remove("carts", c.id);
    if (qty > 0) db.insert("carts", { userId, vendorId, lines: { [itemId]: qty } });
    return;
  }
  const lines = { ...c.lines, [itemId]: qty };
  if (qty <= 0) delete lines[itemId];
  db.update("carts", c.id, { lines });
}

function BuyerHome({ db, user, go }: P) {
  const [open, setOpen] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const cart = cartOf(db, user.id);
  const count = cart ? Object.values(cart.lines).reduce((a, b) => a + b, 0) : 0;
  const v = vendors(db).find((x) => x.id === open);

  if (v) {
    const cats = [...new Set(v.items.map((i) => i.category))];
    return (
      <Page title={`${v.emoji} ${v.name}`} subtitle={`${v.tagline} · ${v.eta}`} right={<Btn kind="ghost" small onClick={() => setOpen(null)}>← Back</Btn>}>
        {!v.open && <div className="ek-note">This restaurant is closed right now.</div>}
        {cats.map((c) => (
          <Section key={c} title={c}>
            <div className="ek-card">
              {v.items
                .filter((i) => i.category === c)
                .map((i) => (
                  <Row
                    key={i.id}
                    icon={i.emoji}
                    title={
                      <>
                        {i.veg !== undefined && <span className={`ek-veg ${i.veg ? "" : "is-non"}`} />} {i.name}
                      </>
                    }
                    sub={i.available ? money(i.price) : "Sold out"}
                    right={i.available && v.open ? <Stepper value={cart?.vendorId === v.id ? cart.lines[i.id] ?? 0 : 0} onChange={(n) => setQty(db, user.id, v.id, i.id, n)} /> : null}
                  />
                ))}
            </div>
          </Section>
        ))}
        {count > 0 && cart?.vendorId === v.id && (
          <div className="ek-sticky">
            <Btn block onClick={() => go("cart")}>
              View cart · {count} item{count > 1 ? "s" : ""} →
            </Btn>
          </div>
        )}
      </Page>
    );
  }

  const list = vendors(db).filter((x) => !q || `${x.name} ${x.tagline} ${x.items.map((i) => i.name).join(" ")}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <Page title={`Hungry, ${user.name.split(" ")[0]}?`} subtitle="Order from restaurants near you">
      <input className="ek-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="🔍 Search dishes or restaurants" />
      {list.map((x) => (
        <Card key={x.id} onClick={() => setOpen(x.id)}>
          <Row icon={x.emoji} title={x.name} sub={`${x.tagline} · ${x.eta}`} right={x.open ? <Badge tone="delivered">Open</Badge> : <Badge tone="cancelled">Closed</Badge>} />
        </Card>
      ))}
      {count > 0 && (
        <div className="ek-sticky">
          <Btn block onClick={() => go("cart")}>
            View cart · {count} item{count > 1 ? "s" : ""} →
          </Btn>
        </div>
      )}
    </Page>
  );
}

function BuyerCart({ db, user, config, can, go, pay }: P) {
  const cart = cartOf(db, user.id);
  const [code, setCode] = useState("");
  const [applied, setApplied] = useState<string | null>(null);
  const [address, setAddress] = useState("Flat 302, Shanti Residency, Civil Lines");
  const [payment, setPayment] = useState<"upi" | "cash">("upi");
  const [paying, setPaying] = useState(false);
  const [payErr, setPayErr] = useState("");
  const v = cart && vendors(db).find((x) => x.id === cart.vendorId);
  if (!cart || !v) return <Page title="Cart"><Empty icon="🛒" title="Your cart is empty" sub="Add a few dishes from a restaurant" /><Btn block onClick={() => go("home")}>Browse restaurants</Btn></Page>;

  const lines: Line[] = Object.entries(cart.lines).map(([id, qty]) => {
    const it = v.items.find((i) => i.id === id)!;
    return { id, qty, name: it.name, price: it.price, emoji: it.emoji };
  });
  const subtotal = lines.reduce((s, l) => s + l.price * l.qty, 0);
  const coupon = can("coupons") ? config.coupons.find((c) => c.code === applied) : undefined;
  const discount = coupon ? Math.min(coupon.max, Math.round((subtotal * coupon.percent) / 100)) : 0;
  const total = subtotal + config.deliveryFee - discount;

  const order = (extra: Partial<Order> = {}) => {
    db.insert<Order>("orders", {
      buyerId: user.id, buyerName: user.name, vendorId: v.id, vendorName: v.name, lines, subtotal, fee: config.deliveryFee, discount, total,
      coupon: coupon?.code, address, payment, status: "placed", history: [{ status: "placed", at: Date.now() }], ...extra,
    });
    db.remove("carts", cart.id);
    setPaying(false);
    go("orders");
  };
  const place = async () => {
    setPayErr("");
    setPaying(true);
    if (payment === "upi" && pay) {
      // real money: Razorpay checkout, split with the restaurant when Route is set up
      try {
        const r = await payNow(pay, total, `${v.name} · ${lines.length} item${lines.length > 1 ? "s" : ""}`, { partner: v.key, prefill: { name: user.name, contact: user.phone } });
        order({ paymentId: r.paymentId, payProject: pay.projectId, paidWith: r.method });
      } catch (e) {
        setPaying(false);
        setPayErr(e instanceof PayCancelled ? "Payment cancelled. No money was taken." : (e as Error).message);
      }
      return;
    }
    setTimeout(() => order(), payment === "upi" ? 900 : 200);
  };

  return (
    <Page title="Your cart" subtitle={`${v.emoji} ${v.name}`}>
      <div className="ek-card">
        {lines.map((l) => (
          <Row key={l.id} icon={l.emoji} title={l.name} sub={money(l.price * l.qty)} right={<Stepper value={l.qty} onChange={(n) => setQty(db, user.id, v.id, l.id, n)} />} />
        ))}
      </div>
      {can("coupons") && config.coupons.length > 0 && (
        <Section title="Offers">
          <div className="ek-inline">
            <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder={`Try ${config.coupons[0].code}`} />
            <Btn small kind="soft" onClick={() => setApplied(config.coupons.some((c) => c.code === code) ? code : "__bad")}>Apply</Btn>
          </div>
          {applied === "__bad" && <div className="ek-error">That code isn't valid</div>}
          {coupon && <div className="ek-ok">🎉 {coupon.code} applied: {coupon.percent}% off up to {money(coupon.max)}</div>}
        </Section>
      )}
      <Section title="Deliver to">
        <textarea className="ek-textarea" rows={2} value={address} onChange={(e) => setAddress(e.target.value)} />
      </Section>
      <Section title="Pay with">
        <Seg value={payment} onChange={setPayment} options={[{ id: "upi", label: pay ? "📲 Pay online" : "📲 UPI" }, { id: "cash", label: "💵 Cash" }]} />
        {pay?.mode === "test" && payment === "upi" && <div className="ek-note">🧪 Test mode: no real money moves. Use UPI success@razorpay or card 4111 1111 1111 1111.</div>}
      </Section>
      <div className="ek-card ek-bill">
        <div><span>Item total</span><span>{money(subtotal)}</span></div>
        <div><span>Delivery fee</span><span>{money(config.deliveryFee)}</span></div>
        {discount > 0 && <div className="ek-ok"><span>Discount</span><span>−{money(discount)}</span></div>}
        <div className="ek-bill-total"><span>To pay</span><span>{money(total)}</span></div>
      </div>
      <Btn block onClick={place} disabled={paying || !address.trim()}>
        {paying ? "Confirming payment…" : payment === "upi" ? `Pay ${money(total)}${pay ? "" : " with UPI"}` : `Place order · ${money(total)}`}
      </Btn>
      {payErr && <div className="ek-error">{payErr}</div>}
    </Page>
  );
}

function BuyerOrders({ db, user, can }: P) {
  useNow();
  const mine = orders(db).filter((o) => o.buyerId === user.id);
  const [open, setOpen] = useState<string | null>(null);
  const latest = mine[0];
  const o = mine.find((x) => x.id === open) ?? (latest && !["delivered", "rejected", "cancelled"].includes(latest.status) ? latest : undefined);
  if (!mine.length) return <Page title="Orders"><Empty icon="🧾" title="No orders yet" sub="Your orders will show up here" /></Page>;
  return (
    <Page title="Orders">
      {o && (
        <Card active>
          <Row icon="🛵" title={o.vendorName} sub={o.lines.map((l) => `${l.qty}× ${l.name}`).join(", ")} right={<Badge tone={o.status}>{LABEL[o.status]}</Badge>} />
          {can("timeline") && !["rejected", "cancelled"].includes(o.status) && <Timeline steps={STEPS} current={o.status} />}
          {o.courierName && o.status === "picked" && <div className="ek-note">🛵 {o.courierName} is on the way · share OTP {o.id.slice(-4).toUpperCase()}</div>}
          {o.status === "rejected" && <div className="ek-note">The restaurant couldn't take this order.{o.payment === "upi" ? ` ${o.refund ?? "Your UPI payment will be refunded."}` : ""}</div>}
          {o.status === "cancelled" && o.refund && <div className="ek-note">{o.refund}</div>}
          {o.status === "placed" && <Btn kind="danger" small onClick={() => setStatus(db, o, "cancelled")}>Cancel order</Btn>}
        </Card>
      )}
      <Section title="All orders">
        <div className="ek-card">
          {mine.map((x) => (
            <Row key={x.id} icon="🧾" title={x.vendorName} sub={`${money(x.total)} · ${ago(x.createdAt)}`} right={<Badge tone={x.status}>{LABEL[x.status]}</Badge>} onClick={() => setOpen(x.id)} />
          ))}
        </div>
      </Section>
    </Page>
  );
}

/* ---------------- restaurant ---------------- */

function SellerOrders({ db, user }: P) {
  useNow();
  const [view, setView] = useState<"new" | "kitchen" | "done">("new");
  const mine = orders(db).filter((o) => o.vendorId === user.linkedId);
  const groups = {
    new: mine.filter((o) => o.status === "placed"),
    kitchen: mine.filter((o) => ["accepted", "ready"].includes(o.status)),
    done: mine.filter((o) => ["picked", "delivered", "rejected", "cancelled"].includes(o.status)),
  };
  const today = mine.filter((o) => o.status !== "rejected" && o.status !== "cancelled");
  const v = vendors(db).find((x) => x.id === user.linkedId);
  return (
    <Page title={v ? `${v.emoji} ${v.name}` : "Orders"} subtitle="Kitchen orders">
      <Stats>
        <Stat label="Orders" value={today.length} />
        <Stat label="Sales" value={money(today.reduce((s, o) => s + o.subtotal, 0))} />
      </Stats>
      <Seg value={view} onChange={setView} options={[{ id: "new", label: `New ${groups.new.length || ""}` }, { id: "kitchen", label: `Kitchen ${groups.kitchen.length || ""}` }, { id: "done", label: "Done" }]} />
      {groups[view].length === 0 && <Empty icon={view === "new" ? "🔔" : "🍳"} title={view === "new" ? "No new orders" : "Nothing here"} sub={view === "new" ? "New orders ring here instantly" : undefined} />}
      {groups[view].map((o) => (
        <Card key={o.id} active={o.status === "placed"}>
          <Row icon="🧾" title={`#${o.id.slice(-4).toUpperCase()} · ${o.buyerName}`} sub={ago(o.createdAt)} right={<Badge tone={o.status}>{LABEL[o.status]}</Badge>} />
          <div className="ek-lines">{o.lines.map((l) => <div key={l.id}>{l.qty}× {l.name}</div>)}</div>
          <div className="ek-actions">
            {o.status === "placed" && (
              <>
                <Btn small onClick={() => setStatus(db, o, "accepted")}>Accept</Btn>
                <Btn small kind="danger" onClick={() => setStatus(db, o, "rejected")}>Reject</Btn>
              </>
            )}
            {o.status === "accepted" && <Btn small onClick={() => setStatus(db, o, "ready")}>Mark ready for pickup</Btn>}
            {o.status === "ready" && <span className="ek-sub">Waiting for a rider…</span>}
          </div>
        </Card>
      ))}
    </Page>
  );
}

function SellerMenu({ db, user, can }: P) {
  const v = vendors(db).find((x) => x.id === user.linkedId);
  if (!v) return <Page title="Menu"><Empty icon="📋" title="No restaurant linked" /></Page>;
  const toggleItem = (id: string) => db.update("vendors", v.id, { items: v.items.map((i) => (i.id === id ? { ...i, available: !i.available } : i)) });
  return (
    <Page title="Menu" subtitle="Switch dishes on and off as you run out">
      {can("menu-control") && (
        <Card>
          <Row icon={v.open ? "🟢" : "🔴"} title={v.open ? "Accepting orders" : "Closed"} right={<Btn small kind={v.open ? "ghost" : "primary"} onClick={() => db.update("vendors", v.id, { open: !v.open })}>{v.open ? "Close now" : "Open"}</Btn>} />
        </Card>
      )}
      <div className="ek-card">
        {v.items.map((i) => (
          <Row key={i.id} icon={i.emoji} title={i.name} sub={money(i.price)} right={<button className={`ek-switch ${i.available ? "is-on" : ""}`} onClick={() => toggleItem(i.id)} aria-label={`${i.name} available`}><i /></button>} />
        ))}
      </div>
    </Page>
  );
}

/* ---------------- rider ---------------- */

function CourierJobs({ db, user, config }: P) {
  useNow();
  const all = orders(db);
  const [online, setOnline] = useState(true);
  const mine = all.filter((o) => o.courierId === user.id && o.status !== "delivered");
  const open = all.filter((o) => o.status === "ready" && !o.courierId);
  const vendorOf = (id: string) => vendors(db).find((v) => v.id === id);
  return (
    <Page title={online ? "You're online" : "You're offline"} subtitle={online ? "New pickups appear here" : "Go online to get orders"} right={<button className={`ek-switch ${online ? "is-on" : ""}`} onClick={() => setOnline(!online)} aria-label="Online"><i /></button>}>
      {mine.map((o) => (
        <Card key={o.id} active>
          <Row icon="📦" title={`${vendorOf(o.vendorId)?.emoji ?? ""} ${o.vendorName} → ${o.buyerName}`} sub={o.address} right={<Badge tone={o.status}>{LABEL[o.status]}</Badge>} />
          <div className="ek-actions">
            {o.status === "ready" && <Btn small onClick={() => setStatus(db, o, "picked")}>Picked up</Btn>}
            {o.status === "accepted" && <span className="ek-sub">Kitchen is preparing…</span>}
            {o.status === "picked" && <Btn small onClick={() => setStatus(db, o, "delivered")}>Delivered · collect {o.payment === "cash" ? money(o.total) : "nothing (paid)"}</Btn>}
          </div>
        </Card>
      ))}
      {online && (
        <Section title={`Pickups waiting · ${open.length}`}>
          {open.length === 0 && <Empty icon="🛵" title="No pickups right now" sub="Stay online, orders come in waves" />}
          {open.map((o) => (
            <Card key={o.id}>
              <Row icon={vendorOf(o.vendorId)?.emoji ?? "🍽️"} title={o.vendorName} sub={`To ${o.address}`} right={<b>{money(config.courierFee)}</b>} />
              <Btn small block onClick={() => db.update("orders", o.id, { courierId: user.id, courierName: user.name })}>Accept delivery</Btn>
            </Card>
          ))}
        </Section>
      )}
    </Page>
  );
}

function CourierEarnings({ db, user, config }: P) {
  const done = orders(db).filter((o) => o.courierId === user.id && o.status === "delivered");
  const cash = done.filter((o) => o.payment === "cash").reduce((s, o) => s + o.total, 0);
  return (
    <Page title="Earnings" subtitle="Today">
      <Stats>
        <Stat label="Deliveries" value={done.length} />
        <Stat label="Earned" value={money(done.length * config.courierFee)} />
        <Stat label="Cash to deposit" value={money(cash)} />
      </Stats>
      <div className="ek-card">
        {done.length === 0 && <Empty icon="💰" title="No deliveries yet" />}
        {done.map((o) => <Row key={o.id} icon="✅" title={o.vendorName} sub={ago(o.createdAt)} right={money(config.courierFee)} />)}
      </div>
    </Page>
  );
}

/* ---------------- admin ---------------- */

function AdminOverview({ db, config, can }: P) {
  useNow();
  const all = orders(db);
  const live = all.filter((o) => !["delivered", "rejected", "cancelled"].includes(o.status));
  const good = all.filter((o) => !["rejected", "cancelled"].includes(o.status));
  const gmv = good.reduce((s, o) => s + o.total, 0);
  const riders = db.list("users").filter((u) => (config.roles as Record<string, string>)[u.role as string] === "courier").length;
  return (
    <Page title="Operations" subtitle="Everything happening on the platform, live">
      <Stats>
        <Stat label="Orders" value={all.length} />
        <Stat label="Live now" value={live.length} />
        <Stat label="Order value" value={money(gmv)} />
        {can("commission") ? <Stat label={`Commission ${config.commissionPct}%`} value={money(good.reduce((s, o) => s + o.subtotal, 0) * (config.commissionPct / 100))} /> : <Stat label="Riders" value={riders} />}
      </Stats>
      <Section title="Orders">
        {all.length === 0 ? (
          <Empty icon="📭" title="No orders yet" sub="Place one from the customer app" />
        ) : (
          <table className="ek-table">
            <thead><tr><th>Order</th><th>Customer</th><th>Restaurant</th><th>Rider</th><th>Total</th><th>Status</th></tr></thead>
            <tbody>
              {all.map((o) => (
                <tr key={o.id}>
                  <td>#{o.id.slice(-4).toUpperCase()}<div className="ek-sub">{ago(o.createdAt)}</div></td>
                  <td>{o.buyerName}</td>
                  <td>{o.vendorName}</td>
                  <td>{o.courierName ?? "—"}</td>
                  <td>{money(o.total)}</td>
                  <td><Badge tone={o.status}>{LABEL[o.status]}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>
    </Page>
  );
}

function AdminVendors({ db }: P) {
  const all = orders(db);
  return (
    <Page title="Restaurants" subtitle="Partners on the platform">
      <table className="ek-table">
        <thead><tr><th>Restaurant</th><th>Status</th><th>Dishes on</th><th>Orders</th><th>Sales</th></tr></thead>
        <tbody>
          {vendors(db).map((v) => {
            const os = all.filter((o) => o.vendorId === v.id && !["rejected", "cancelled"].includes(o.status));
            return (
              <tr key={v.id}>
                <td>{v.emoji} {v.name}</td>
                <td>{v.open ? <Badge tone="delivered">Open</Badge> : <Badge tone="cancelled">Closed</Badge>}</td>
                <td>{v.items.filter((i) => i.available).length}/{v.items.length}</td>
                <td>{os.length}</td>
                <td>{money(os.reduce((s, o) => s + o.subtotal, 0))}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Page>
  );
}

export const ordersModule: ModuleDef<OrdersConfig> = {
  seed(db, config) {
    for (const v of config.vendors) {
      db.insert("vendors", { id: v.id, key: v.id, name: v.name, emoji: v.emoji, tagline: v.tagline, eta: v.eta, open: true, items: v.items.map((i) => ({ ...i, available: true })) });
    }
  },
  roles: {
    buyer: {
      demoName: "Aarav Mehta",
      tabs: () => [
        { id: "home", label: "Home", icon: "🏠", render: (p) => <BuyerHome {...p} /> },
        { id: "cart", label: "Cart", icon: "🛒", render: (p) => <BuyerCart {...p} /> },
        { id: "orders", label: "Orders", icon: "🧾", render: (p) => <BuyerOrders {...p} /> },
      ],
    },
    seller: {
      demoName: "Kitchen Manager",
      link: (c) => ({ label: "Your restaurant", options: c.vendors.map((v) => ({ id: v.id, label: v.name, emoji: v.emoji })) }),
      tabs: () => [
        { id: "orders", label: "Orders", icon: "🔔", render: (p) => <SellerOrders {...p} /> },
        { id: "menu", label: "Menu", icon: "📋", render: (p) => <SellerMenu {...p} /> },
      ],
    },
    courier: {
      demoName: "Ravi Kumar",
      tabs: () => [
        { id: "jobs", label: "Deliveries", icon: "🛵", render: (p) => <CourierJobs {...p} /> },
        { id: "earnings", label: "Earnings", icon: "💰", render: (p) => <CourierEarnings {...p} /> },
      ],
    },
    admin: {
      demoName: "Ops Admin",
      tabs: () => [
        { id: "overview", label: "Overview", icon: "📊", render: (p) => <AdminOverview {...p} /> },
        { id: "vendors", label: "Restaurants", icon: "🍽️", render: (p) => <AdminVendors {...p} /> },
      ],
    },
  },
};
