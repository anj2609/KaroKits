import { useState } from "react";
import type { ModuleDef, TabProps } from "../module";
import type { LocalAdapter, Row as DataRow } from "../store";
import type { BookingsConfig } from "../types";
import { Badge, Btn, Card, Empty, Field, Page, Row, Section, Seg, Stat, Stats, money } from "../ui";

type Status = "confirmed" | "completed" | "cancelled" | "no-show";
interface Booking extends DataRow {
  clientId: string;
  clientName: string;
  clientPhone: string;
  serviceId: string;
  serviceName: string;
  serviceEmoji: string;
  staffId: string;
  staffName: string;
  date: string;
  time: string;
  minutes: number;
  price: number;
  deposit: number;
  note?: string;
  status: Status;
  rating?: number;
}
interface Service extends DataRow {
  key: string;
  name: string;
  emoji: string;
  minutes: number;
  price: number;
  category: string;
  available: boolean;
}
interface Staff extends DataRow {
  key: string;
  name: string;
  emoji: string;
  skills: string[];
  onDuty: boolean;
}

type P = TabProps<BookingsConfig>;
const LABEL: Record<Status, string> = { confirmed: "Confirmed", completed: "Completed", cancelled: "Cancelled", "no-show": "No-show" };

const pad = (n: number) => String(n).padStart(2, "0");
const dateKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const toTime = (m: number) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
const nice = (t: string) => {
  const m = toMin(t);
  const h = Math.floor(m / 60);
  return `${((h + 11) % 12) + 1}:${pad(m % 60)} ${h >= 12 ? "pm" : "am"}`;
};
function days(n: number) {
  const out: { key: string; day: string; num: number }[] = [];
  for (let i = 0; i < n; i++) {
    const d = new Date();
    d.setDate(d.getDate() + i);
    out.push({ key: dateKey(d), day: i === 0 ? "Today" : d.toLocaleDateString("en-IN", { weekday: "short" }), num: d.getDate() });
  }
  return out;
}
const services = (db: LocalAdapter) => db.list("services") as Service[];
const staff = (db: LocalAdapter) => db.list("staff") as Staff[];
const bookings = (db: LocalAdapter) => (db.list("bookings") as Booking[]).slice().sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));

/** Free start times for a service on a date, with the staff member who would take it */
function freeSlots(db: LocalAdapter, config: BookingsConfig, svc: Service, date: string, staffId: string | "any") {
  const open = toMin(config.open);
  const close = toMin(config.close);
  const now = new Date();
  const nowMin = date === dateKey(now) ? now.getHours() * 60 + now.getMinutes() + 15 : -1;
  const taken = bookings(db).filter((b) => b.date === date && (b.status === "confirmed" || b.status === "completed"));
  const people = staff(db).filter((s) => s.onDuty && s.skills.includes(svc.key) && (staffId === "any" || s.id === staffId));
  const out: { time: string; staff: Staff }[] = [];
  for (let m = open; m + svc.minutes <= close; m += config.slotMinutes) {
    if (m < nowMin) continue;
    const free = people.find((p) => !taken.some((b) => b.staffId === p.id && m < toMin(b.time) + b.minutes && toMin(b.time) < m + svc.minutes));
    if (free) out.push({ time: toTime(m), staff: free });
  }
  return out;
}

/* ---------------- customer ---------------- */

function ClientBook({ db, user, config, can, go }: P) {
  const [svcId, setSvcId] = useState<string | null>(null);
  const [who, setWho] = useState<string>("any");
  const [date, setDate] = useState(dateKey(new Date()));
  const [slot, setSlot] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [paying, setPaying] = useState(false);
  const svc = services(db).find((s) => s.id === svcId);

  if (!svc) {
    const list = services(db).filter((s) => s.available);
    const cats = [...new Set(list.map((s) => s.category))];
    return (
      <Page title={`Hi ${user.name.split(" ")[0]} 👋`} subtitle="What would you like today?">
        {cats.map((c) => (
          <Section key={c} title={c}>
            <div className="ek-card">
              {list.filter((s) => s.category === c).map((s) => (
                <Row key={s.id} icon={s.emoji} title={s.name} sub={`${s.minutes} min`} right={<b>{money(s.price)}</b>} onClick={() => { setSvcId(s.id); setSlot(null); }} />
              ))}
            </div>
          </Section>
        ))}
      </Page>
    );
  }

  const slots = freeSlots(db, config, svc, date, who);
  const chosen = slots.find((s) => s.time === slot);
  const deposit = can("deposit") ? Math.round((svc.price * config.depositPct) / 100) : 0;
  const skilled = staff(db).filter((s) => s.onDuty && s.skills.includes(svc.key));

  const confirm = () => {
    if (!chosen) return;
    setPaying(true);
    setTimeout(() => {
      db.insert<Booking>("bookings", {
        clientId: user.id, clientName: user.name, clientPhone: user.phone, serviceId: svc.id, serviceName: svc.name, serviceEmoji: svc.emoji,
        staffId: chosen.staff.id, staffName: chosen.staff.name, date, time: chosen.time, minutes: svc.minutes, price: svc.price, deposit, note: note || undefined, status: "confirmed",
      });
      setPaying(false);
      setSvcId(null);
      go("mine");
    }, deposit ? 900 : 200);
  };

  return (
    <Page title={`${svc.emoji} ${svc.name}`} subtitle={`${svc.minutes} min · ${money(svc.price)}`} right={<Btn kind="ghost" small onClick={() => setSvcId(null)}>← Back</Btn>}>
      <Section title="With">
        <div className="ek-chips">
          <button className={who === "any" ? "is-on" : ""} onClick={() => { setWho("any"); setSlot(null); }}>✨ Anyone</button>
          {skilled.map((s) => (
            <button key={s.id} className={who === s.id ? "is-on" : ""} onClick={() => { setWho(s.id); setSlot(null); }}>{s.emoji} {s.name}</button>
          ))}
        </div>
      </Section>
      <Section title="Day">
        <div className="ek-days">
          {days(config.days).map((d) => (
            <button key={d.key} className={date === d.key ? "is-on" : ""} onClick={() => { setDate(d.key); setSlot(null); }}>
              <small>{d.day}</small>
              <b>{d.num}</b>
            </button>
          ))}
        </div>
      </Section>
      <Section title={`Time · ${slots.length} free`}>
        {slots.length === 0 ? (
          <Empty icon="🗓️" title="Fully booked" sub="Try another day or stylist" />
        ) : (
          <div className="ek-slots">
            {slots.map((s) => (
              <button key={s.time} className={slot === s.time ? "is-on" : ""} onClick={() => setSlot(s.time)}>{nice(s.time)}</button>
            ))}
          </div>
        )}
      </Section>
      {chosen && (
        <>
          <Field label="Anything we should know? (optional)">
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. shoulder-length cut" />
          </Field>
          <div className="ek-card ek-bill">
            <div><span>{svc.name} with {chosen.staff.name}</span><span>{money(svc.price)}</span></div>
            {deposit > 0 && <div className="ek-ok"><span>Pay now (deposit)</span><span>{money(deposit)}</span></div>}
            <div className="ek-bill-total"><span>{deposit ? "Pay at salon" : "Pay at visit"}</span><span>{money(svc.price - deposit)}</span></div>
          </div>
          {can("reminders") && <div className="ek-sub">📲 We'll send a WhatsApp reminder the day before.</div>}
          <Btn block onClick={confirm} disabled={paying}>
            {paying ? "Confirming payment…" : deposit ? `Pay ${money(deposit)} deposit & book` : `Book ${nice(chosen.time)}`}
          </Btn>
        </>
      )}
    </Page>
  );
}

function ClientMine({ db, user, can }: P) {
  const mine = bookings(db).filter((b) => b.clientId === user.id);
  const today = dateKey(new Date());
  const upcoming = mine.filter((b) => b.status === "confirmed" && b.date >= today);
  const past = mine.filter((b) => !upcoming.includes(b)).reverse();
  if (!mine.length) return <Page title="My bookings"><Empty icon="🗓️" title="No bookings yet" sub="Book your first visit from the Book tab" /></Page>;
  return (
    <Page title="My bookings">
      <Section title="Upcoming">
        {upcoming.length === 0 && <div className="ek-sub">Nothing coming up.</div>}
        {upcoming.map((b) => (
          <Card key={b.id} active>
            <Row icon={b.serviceEmoji} title={b.serviceName} sub={`${b.date === today ? "Today" : b.date} · ${nice(b.time)} · ${b.staffName}`} right={<Badge tone={b.status}>{LABEL[b.status]}</Badge>} />
            <Btn kind="danger" small onClick={() => db.update("bookings", b.id, { status: "cancelled" })}>Cancel{b.deposit ? " (deposit refunded)" : ""}</Btn>
          </Card>
        ))}
      </Section>
      {past.length > 0 && (
        <Section title="Past">
          <div className="ek-card">
            {past.map((b) => (
              <Row
                key={b.id}
                icon={b.serviceEmoji}
                title={b.serviceName}
                sub={`${b.date} · ${b.staffName}`}
                right={
                  b.status === "completed" && can("feedback") ? (
                    b.rating ? <span>{"★".repeat(b.rating)}</span> : (
                      <span className="ek-stars">{[1, 2, 3, 4, 5].map((n) => <button key={n} onClick={() => db.update("bookings", b.id, { rating: n })} aria-label={`${n} stars`}>☆</button>)}</span>
                    )
                  ) : <Badge tone={b.status}>{LABEL[b.status]}</Badge>
                }
              />
            ))}
          </div>
        </Section>
      )}
    </Page>
  );
}

/* ---------------- owner ---------------- */

function ProviderDay({ db, config, can }: P) {
  const [date, setDate] = useState(dateKey(new Date()));
  const [view, setView] = useState<"staff" | "list">(can("day-view") ? "staff" : "list");
  const day = bookings(db).filter((b) => b.date === date && b.status !== "cancelled");
  const done = day.filter((b) => b.status === "completed");
  const act = (b: Booking) =>
    b.status === "confirmed" ? (
      <span className="ek-actions">
        <Btn small onClick={() => db.update("bookings", b.id, { status: "completed" })}>Done</Btn>
        <Btn small kind="ghost" onClick={() => db.update("bookings", b.id, { status: "no-show" })}>No-show</Btn>
      </span>
    ) : (
      <Badge tone={b.status}>{LABEL[b.status]}</Badge>
    );
  return (
    <Page title="Appointments" subtitle="Your day at a glance">
      <Stats>
        <Stat label="Booked" value={day.length} />
        <Stat label="Done" value={done.length} />
        <Stat label="Revenue" value={money(done.reduce((s, b) => s + b.price, 0))} />
        <Stat label="No-shows" value={day.filter((b) => b.status === "no-show").length} />
      </Stats>
      <div className="ek-row-between">
        <div className="ek-days">
          {days(config.days).map((d) => (
            <button key={d.key} className={date === d.key ? "is-on" : ""} onClick={() => setDate(d.key)}>
              <small>{d.day}</small>
              <b>{d.num}</b>
            </button>
          ))}
        </div>
        {can("day-view") && <Seg value={view} onChange={setView} options={[{ id: "staff", label: "By stylist" }, { id: "list", label: "List" }]} />}
      </div>
      {day.length === 0 && <Empty icon="☕" title="No appointments" sub="New bookings show up here instantly" />}
      {day.length > 0 && view === "staff" ? (
        <div className="ek-columns">
          {staff(db).map((s) => (
            <div key={s.id} className="ek-col">
              <div className="ek-col-head">{s.emoji} {s.name}</div>
              {day.filter((b) => b.staffId === s.id).map((b) => (
                <div key={b.id} className={`ek-appt is-${b.status}`}>
                  <b>{nice(b.time)} · {b.serviceName}</b>
                  <span>{b.clientName} · {b.minutes} min</span>
                  {b.note && <span>📝 {b.note}</span>}
                  {act(b)}
                </div>
              ))}
            </div>
          ))}
        </div>
      ) : (
        day.length > 0 && (
          <table className="ek-table">
            <thead><tr><th>Time</th><th>Client</th><th>Service</th><th>Stylist</th><th>Paid</th><th></th></tr></thead>
            <tbody>
              {day.map((b) => (
                <tr key={b.id}>
                  <td>{nice(b.time)}</td>
                  <td>{b.clientName}<div className="ek-sub">+91 {b.clientPhone}</div></td>
                  <td>{b.serviceEmoji} {b.serviceName}</td>
                  <td>{b.staffName}</td>
                  <td>{b.deposit ? money(b.deposit) : "—"}</td>
                  <td>{act(b)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )
      )}
    </Page>
  );
}

function ProviderServices({ db }: P) {
  const [editing, setEditing] = useState<string | null>(null);
  const [price, setPrice] = useState("");
  return (
    <Page title="Services" subtitle="Prices and what's bookable">
      <table className="ek-table">
        <thead><tr><th>Service</th><th>Time</th><th>Price</th><th>Bookable</th></tr></thead>
        <tbody>
          {services(db).map((s) => (
            <tr key={s.id}>
              <td>{s.emoji} {s.name}<div className="ek-sub">{s.category}</div></td>
              <td>{s.minutes} min</td>
              <td>
                {editing === s.id ? (
                  <span className="ek-inline">
                    <input value={price} inputMode="numeric" onChange={(e) => setPrice(e.target.value.replace(/\D/g, ""))} style={{ width: 70 }} autoFocus />
                    <Btn small onClick={() => { if (price) db.update("services", s.id, { price: Number(price) }); setEditing(null); }}>Save</Btn>
                  </span>
                ) : (
                  <button className="ek-link" onClick={() => { setEditing(s.id); setPrice(String(s.price)); }}>{money(s.price)} ✏️</button>
                )}
              </td>
              <td><button className={`ek-switch ${s.available ? "is-on" : ""}`} onClick={() => db.update("services", s.id, { available: !s.available })} aria-label={`${s.name} bookable`}><i /></button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </Page>
  );
}

function ProviderTeam({ db }: P) {
  const today = dateKey(new Date());
  return (
    <Page title="Team" subtitle="Who's working today">
      <div className="ek-card">
        {staff(db).map((s) => {
          const n = bookings(db).filter((b) => b.staffId === s.id && b.date === today && b.status !== "cancelled").length;
          return (
            <Row
              key={s.id}
              icon={s.emoji}
              title={s.name}
              sub={`${n} appointment${n === 1 ? "" : "s"} today · ${s.skills.length} services`}
              right={<button className={`ek-switch ${s.onDuty ? "is-on" : ""}`} onClick={() => db.update("staff", s.id, { onDuty: !s.onDuty })} aria-label={`${s.name} on duty`}><i /></button>}
            />
          );
        })}
      </div>
      <div className="ek-sub">Switch someone off for a day off; their slots disappear from the customer app.</div>
    </Page>
  );
}

export const bookingsModule: ModuleDef<BookingsConfig> = {
  seed(db, config) {
    for (const s of config.services) db.insert("services", { id: s.id, key: s.id, name: s.name, emoji: s.emoji, minutes: s.minutes, price: s.price, category: s.category, available: true });
    for (const st of config.staff) db.insert("staff", { id: st.id, key: st.id, name: st.name, emoji: st.emoji, skills: st.skills, onDuty: true });
  },
  roles: {
    client: {
      demoName: "Neha Kapoor",
      tabs: () => [
        { id: "book", label: "Book", icon: "📅", render: (p) => <ClientBook {...p} /> },
        { id: "mine", label: "My bookings", icon: "🧾", render: (p) => <ClientMine {...p} /> },
      ],
    },
    provider: {
      demoName: "Salon Owner",
      tabs: (ctx) => [
        { id: "day", label: "Appointments", icon: "🗓️", render: (p) => <ProviderDay {...p} /> },
        { id: "services", label: "Services", icon: "💅", render: (p) => <ProviderServices {...p} /> },
        ...(ctx.can("roster") ? [{ id: "team", label: "Team", icon: "👩‍🎨", render: (p: P) => <ProviderTeam {...p} /> }] : []),
      ],
    },
  },
};
