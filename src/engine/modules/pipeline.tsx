import { useState } from "react";
import type { ModuleDef, TabProps } from "../module";
import { useNow, type LocalAdapter, type Row as DataRow } from "../store";
import type { PipelineConfig } from "../types";
import { Btn, Empty, Field, Page, Row, Section, Seg, Sheet, Stat, Stats, ago, money } from "../ui";

interface Lead extends DataRow {
  name: string;
  company?: string;
  phone: string;
  source: string;
  value: number;
  stage: string;
  ownerId?: string;
  ownerName?: string;
  notes: { text: string; at: number; by: string }[];
  followUp?: { date: string; note: string; done: boolean };
  updatedAt: number;
}
type P = TabProps<PipelineConfig>;

const leads = (db: LocalAdapter) => (db.list("leads") as Lead[]).slice().sort((a, b) => b.updatedAt - a.updatedAt);
const today = () => new Date().toISOString().slice(0, 10);
const touch = (db: LocalAdapter, l: Lead, patch: Partial<Lead>) => db.update("leads", l.id, { ...patch, updatedAt: Date.now() });

function LeadSheet({ lead, onClose, db, user, config, can }: { lead?: Lead; onClose: () => void } & P) {
  const [note, setNote] = useState("");
  const [fuDate, setFuDate] = useState(today());
  const [fuNote, setFuNote] = useState("");
  if (!lead) return <Sheet open={false} onClose={onClose} title="">{null}</Sheet>;
  const stage = config.stages.find((s) => s.id === lead.stage);
  return (
    <Sheet open onClose={onClose} title={`${lead.name}${lead.company ? ` · ${lead.company}` : ""}`}>
      <Stats>
        <Stat label="Deal value" value={money(lead.value)} />
        <Stat label="Source" value={lead.source} />
        <Stat label="Owner" value={lead.ownerName ?? "—"} />
      </Stats>
      <div className="ek-actions">
        <a className="ek-btn ek-btn-ghost is-small" href={`tel:+91${lead.phone}`}>📞 Call</a>
        {can("whatsapp") && <a className="ek-btn ek-btn-ghost is-small" href={`https://wa.me/91${lead.phone}`} target="_blank" rel="noreferrer">💬 WhatsApp</a>}
        {!lead.ownerId && <Btn small kind="soft" onClick={() => touch(db, lead, { ownerId: user.id, ownerName: user.name })}>Assign to me</Btn>}
      </div>
      <Section title={`Stage · ${stage?.emoji ?? ""} ${stage?.name ?? lead.stage}`}>
        <div className="ek-chips">
          {config.stages.map((s) => (
            <button key={s.id} className={lead.stage === s.id ? "is-on" : ""} onClick={() => touch(db, lead, { stage: s.id, notes: [...lead.notes, { text: `Moved to ${s.name}`, at: Date.now(), by: user.name }] })}>
              {s.emoji} {s.name}
            </button>
          ))}
        </div>
      </Section>
      {can("followups") && (
        <Section title="Follow-up">
          {lead.followUp && !lead.followUp.done && <div className="ek-note">⏰ {lead.followUp.date}: {lead.followUp.note}</div>}
          <div className="ek-inline">
            <input type="date" value={fuDate} onChange={(e) => setFuDate(e.target.value)} />
            <input value={fuNote} onChange={(e) => setFuNote(e.target.value)} placeholder="e.g. send quote" />
            <Btn small onClick={() => { touch(db, lead, { followUp: { date: fuDate, note: fuNote || "Follow up", done: false } }); setFuNote(""); }}>Set</Btn>
          </div>
        </Section>
      )}
      <Section title="Notes">
        <div className="ek-inline">
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="What happened on the call?" />
          <Btn small onClick={() => { if (note.trim()) { touch(db, lead, { notes: [...lead.notes, { text: note.trim(), at: Date.now(), by: user.name }] }); setNote(""); } }}>Add</Btn>
        </div>
        <div className="ek-card">
          {lead.notes.length === 0 && <div className="ek-sub" style={{ padding: 10 }}>No notes yet.</div>}
          {[...lead.notes].reverse().map((n, i) => <Row key={i} icon="📝" title={n.text} sub={`${n.by} · ${ago(n.at)}`} />)}
        </div>
      </Section>
    </Sheet>
  );
}

function AddLead({ db, user, config, onDone }: P & { onDone: () => void }) {
  const [f, setF] = useState({ name: "", company: "", phone: "", source: config.sources[0], value: "" });
  const ok = f.name.trim() && f.phone.length === 10;
  return (
    <div className="ek-form-grid">
      <Field label="Name"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
      <Field label="Company"><input value={f.company} onChange={(e) => setF({ ...f, company: e.target.value })} /></Field>
      <Field label="Mobile"><input value={f.phone} inputMode="numeric" maxLength={10} onChange={(e) => setF({ ...f, phone: e.target.value.replace(/\D/g, "") })} /></Field>
      <Field label="Source"><select value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })}>{config.sources.map((s) => <option key={s}>{s}</option>)}</select></Field>
      <Field label="Deal value (₹)"><input value={f.value} inputMode="numeric" onChange={(e) => setF({ ...f, value: e.target.value.replace(/\D/g, "") })} /></Field>
      <Btn disabled={!ok} onClick={() => {
        db.insert<Lead>("leads", { name: f.name.trim(), company: f.company.trim() || undefined, phone: f.phone, source: f.source, value: Number(f.value || 0), stage: config.stages[0].id, ownerId: user.id, ownerName: user.name, notes: [{ text: "Lead created", at: Date.now(), by: user.name }], updatedAt: Date.now() });
        onDone();
      }}>Add lead</Btn>
    </div>
  );
}

function Board(p: P) {
  useNow();
  const { db, user, config } = p;
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [mine, setMine] = useState<"all" | "mine">("all");
  const list = leads(db).filter((l) => mine === "all" || l.ownerId === user.id);
  const move = (l: Lead, dir: -1 | 1) => {
    const i = config.stages.findIndex((s) => s.id === l.stage);
    const next = config.stages[Math.max(0, Math.min(config.stages.length - 1, i + dir))];
    if (next.id !== l.stage) touch(db, l, { stage: next.id, notes: [...l.notes, { text: `Moved to ${next.name}`, at: Date.now(), by: user.name }] });
  };
  const openValue = list.filter((l) => !config.stages.find((s) => s.id === l.stage)?.outcome).reduce((s, l) => s + l.value, 0);
  return (
    <Page title="Pipeline" subtitle={`${list.length} leads · ${money(openValue)} open`} right={<span className="ek-actions"><Seg value={mine} onChange={setMine} options={[{ id: "all", label: "Everyone" }, { id: "mine", label: "Mine" }]} /><Btn small onClick={() => setAdding(true)}>+ Lead</Btn></span>}>
      <div className="ek-board">
        {config.stages.map((s, si) => {
          const col = list.filter((l) => l.stage === s.id);
          return (
            <div key={s.id} className={`ek-col ${s.outcome ? `is-${s.outcome}` : ""}`}>
              <div className="ek-col-head">
                {s.emoji} {s.name} <span className="ek-sub">{col.length} · {money(col.reduce((a, l) => a + l.value, 0))}</span>
              </div>
              {col.map((l) => (
                <div key={l.id} className="ek-lead" onClick={() => setOpen(l.id)} role="button">
                  <b>{l.name}</b>
                  <span>{l.company ?? l.source} · {money(l.value)}</span>
                  {l.followUp && !l.followUp.done && l.followUp.date <= today() && <span className="ek-due">⏰ follow up {l.followUp.date === today() ? "today" : "overdue"}</span>}
                  <span className="ek-lead-move" onClick={(e) => e.stopPropagation()}>
                    <button disabled={si === 0} onClick={() => move(l, -1)} aria-label="Move back">←</button>
                    <span className="ek-sub">{l.ownerName?.split(" ")[0] ?? "Unassigned"}</span>
                    <button disabled={si === config.stages.length - 1} onClick={() => move(l, 1)} aria-label="Move forward">→</button>
                  </span>
                </div>
              ))}
            </div>
          );
        })}
      </div>
      <LeadSheet {...p} lead={list.find((l) => l.id === open)} onClose={() => setOpen(null)} />
      <Sheet open={adding} onClose={() => setAdding(false)} title="New lead">
        <AddLead {...p} onDone={() => setAdding(false)} />
      </Sheet>
    </Page>
  );
}

function FollowUps(p: P) {
  const { db } = p;
  const [open, setOpen] = useState<string | null>(null);
  const t = today();
  const due = leads(db).filter((l) => l.followUp && !l.followUp.done).sort((a, b) => a.followUp!.date.localeCompare(b.followUp!.date));
  const groups = [
    { title: "Overdue", rows: due.filter((l) => l.followUp!.date < t) },
    { title: "Today", rows: due.filter((l) => l.followUp!.date === t) },
    { title: "Coming up", rows: due.filter((l) => l.followUp!.date > t) },
  ];
  return (
    <Page title="Follow-ups" subtitle="Never forget to call back">
      {due.length === 0 && <Empty icon="✅" title="All caught up" sub="Set a follow-up from any lead" />}
      {groups.filter((g) => g.rows.length).map((g) => (
        <Section key={g.title} title={`${g.title} · ${g.rows.length}`}>
          <div className="ek-card">
            {g.rows.map((l) => (
              <Row key={l.id} icon={g.title === "Overdue" ? "🔴" : "⏰"} title={`${l.name} · ${l.followUp!.note}`} sub={`${l.followUp!.date} · ${money(l.value)}`} onClick={() => setOpen(l.id)}
                right={<Btn small kind="soft" onClick={() => touch(db, l, { followUp: { ...l.followUp!, done: true }, notes: [...l.notes, { text: `Follow-up done: ${l.followUp!.note}`, at: Date.now(), by: p.user.name }] })}>Done</Btn>} />
            ))}
          </div>
        </Section>
      ))}
      <LeadSheet {...p} lead={due.find((l) => l.id === open)} onClose={() => setOpen(null)} />
    </Page>
  );
}

function Reports({ db, config }: P) {
  const all = leads(db);
  const won = all.filter((l) => config.stages.find((s) => s.id === l.stage)?.outcome === "won");
  const lost = all.filter((l) => config.stages.find((s) => s.id === l.stage)?.outcome === "lost");
  const closed = won.length + lost.length;
  const max = Math.max(1, ...config.stages.map((s) => all.filter((l) => l.stage === s.id).length));
  const owners = [...new Set(all.map((l) => l.ownerName ?? "Unassigned"))];
  return (
    <Page title="Reports" subtitle="How the team is doing">
      <Stats>
        <Stat label="Leads" value={all.length} />
        <Stat label="Won" value={money(won.reduce((s, l) => s + l.value, 0))} />
        <Stat label="Win rate" value={closed ? `${Math.round((won.length / closed) * 100)}%` : "—"} />
        <Stat label="Open pipeline" value={money(all.filter((l) => !won.includes(l) && !lost.includes(l)).reduce((s, l) => s + l.value, 0))} />
      </Stats>
      <Section title="Leads by stage">
        {config.stages.map((s) => {
          const n = all.filter((l) => l.stage === s.id).length;
          return (
            <div key={s.id} className="ek-bar">
              <span>{s.emoji} {s.name}</span>
              <div><i style={{ width: `${(n / max) * 100}%` }} /></div>
              <b>{n}</b>
            </div>
          );
        })}
      </Section>
      <div className="ek-two">
        <Section title="By source">
          <table className="ek-table">
            <thead><tr><th>Source</th><th>Leads</th><th>Won</th></tr></thead>
            <tbody>{config.sources.map((s) => <tr key={s}><td>{s}</td><td>{all.filter((l) => l.source === s).length}</td><td>{won.filter((l) => l.source === s).length}</td></tr>)}</tbody>
          </table>
        </Section>
        <Section title="By owner">
          <table className="ek-table">
            <thead><tr><th>Owner</th><th>Leads</th><th>Won value</th></tr></thead>
            <tbody>{owners.map((o) => <tr key={o}><td>{o}</td><td>{all.filter((l) => (l.ownerName ?? "Unassigned") === o).length}</td><td>{money(won.filter((l) => (l.ownerName ?? "Unassigned") === o).reduce((s, l) => s + l.value, 0))}</td></tr>)}</tbody>
          </table>
        </Section>
      </div>
    </Page>
  );
}

function Import({ db, config, user }: P) {
  const [text, setText] = useState("Rohit Jain, 9812345678, Website, 45000\nFatima Shaikh, 9898989898, Referral, 120000");
  const [done, setDone] = useState<number | null>(null);
  const rows = text.split("\n").map((l) => l.split(",").map((x) => x.trim())).filter((r) => r[0] && /^\d{10}$/.test(r[1] ?? ""));
  return (
    <Page title="Import leads" subtitle="Paste rows from Excel or Google Sheets: name, mobile, source, value">
      <textarea className="ek-textarea" rows={7} value={text} onChange={(e) => { setText(e.target.value); setDone(null); }} />
      <div className="ek-sub">{rows.length} valid row{rows.length === 1 ? "" : "s"} found</div>
      <Btn disabled={!rows.length} onClick={() => {
        rows.forEach((r) => db.insert<Lead>("leads", { name: r[0], phone: r[1], source: config.sources.includes(r[2]) ? r[2] : config.sources[0], value: Number((r[3] ?? "0").replace(/\D/g, "")), stage: config.stages[0].id, notes: [{ text: "Imported", at: Date.now(), by: user.name }], updatedAt: Date.now() }));
        setDone(rows.length);
      }}>Import {rows.length} leads</Btn>
      {done !== null && <div className="ek-ok">✅ {done} leads added to “{config.stages[0].name}”</div>}
    </Page>
  );
}

export const pipelineModule: ModuleDef<PipelineConfig> = {
  seed(db, config) {
    const t = Date.now();
    config.leads.forEach((l, i) =>
      db.insert("leads", { ...l, notes: l.note ? [{ text: l.note, at: t - i * 3600000, by: "System" }] : [], updatedAt: t - i * 3600000, ...(i % 3 === 0 ? { followUp: { date: today(), note: "Call back about the quote", done: false } } : {}) }),
    );
  },
  roles: {
    rep: {
      demoName: "Kavya Iyer",
      tabs: (ctx) => [
        { id: "board", label: "Pipeline", icon: "🗂️", render: (p) => <Board {...p} /> },
        ...(ctx.can("followups") ? [{ id: "followups", label: "Follow-ups", icon: "⏰", render: (p: P) => <FollowUps {...p} /> }] : []),
      ],
    },
    manager: {
      demoName: "Sales Head",
      tabs: (ctx) => [
        ...(ctx.can("reports") ? [{ id: "reports", label: "Reports", icon: "📊", render: (p: P) => <Reports {...p} /> }] : []),
        { id: "board", label: "Pipeline", icon: "🗂️", render: (p) => <Board {...p} /> },
        ...(ctx.can("import") ? [{ id: "import", label: "Import", icon: "📥", render: (p: P) => <Import {...p} /> }] : []),
      ],
    },
  },
};
