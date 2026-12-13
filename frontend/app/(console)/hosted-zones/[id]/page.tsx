"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { DnsRecord, Page, RECORD_TYPES, Zone } from "@/lib/types";
import { useFlash } from "@/components/Flash";
import { useDebounced } from "@/lib/hooks";
import Modal from "@/components/Modal";
import Pagination from "@/components/Pagination";

const PAGE_SIZE = 10;
type ModalKind = null | "create" | "edit" | "delete";

const HINTS: Record<string, string> = {
  A: "192.0.2.235",
  AAAA: "2001:0db8:85a3:0:0:8a2e:0370:7334",
  CNAME: "www.example.com",
  TXT: '"v=spf1 include:example.com ~all"',
  MX: "10 mail.example.com",
  NS: "ns-1.example.com",
  PTR: "host.example.com",
  SRV: "10 5 5060 sip.example.com",
  CAA: '0 issue "letsencrypt.org"',
};

export default function ZoneDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { flash } = useFlash();
  const [zone, setZone] = useState<Zone | null>(null);
  const [data, setData] = useState<Page<DnsRecord>>({ items: [], total: 0, page: 1, page_size: PAGE_SIZE });
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [type, setType] = useState("");
  const [selected, setSelected] = useState<DnsRecord | null>(null);
  const [modal, setModal] = useState<ModalKind>(null);
  const [tab, setTab] = useState("records");
  const dsearch = useDebounced(search);

  const [rname, setRname] = useState("");
  const [rtype, setRtype] = useState("A");
  const [ttl, setTtl] = useState(300);
  const [values, setValues] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const qs = new URLSearchParams({ search: dsearch, type, page: String(page), page_size: String(PAGE_SIZE) });
    try {
      const [z, r] = await Promise.all([
        api<Zone>(`/api/zones/${id}`),
        api<Page<DnsRecord>>(`/api/zones/${id}/records?${qs}`),
      ]);
      setZone(z);
      setData(r);
      if (r.items.length === 0 && page > 1 && r.total > 0) setPage(Math.ceil(r.total / PAGE_SIZE));
    } catch (e: any) {
      flash("error", e.message);
    }
    setLoading(false);
  }, [id, dsearch, type, page, flash]);

  useEffect(() => { load(); }, [load]);

  const suffix = zone ? `.${zone.name}` : "";
  const shortName = (n: string) => (zone && n === zone.name ? "" : n.endsWith(suffix) ? n.slice(0, -suffix.length) : n);
  const displayName = (n: string) => n;

  const open = (kind: ModalKind) => {
    setError("");
    setBusy(false);
    if (kind === "create") { setRname(""); setRtype("A"); setTtl(300); setValues(""); }
    if (kind === "edit" && selected) {
      setRname(shortName(selected.name));
      setRtype(selected.type);
      setTtl(selected.ttl);
      setValues(selected.values.join("\n"));
    }
    setModal(kind);
  };

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await fn();
      setModal(null);
      setSelected(null);
      await load();
    } catch (e: any) {
      setError(e.message);
    }
    setBusy(false);
  };

  const body = () => ({
    name: rname,
    type: rtype,
    ttl,
    values: values.split("\n").map((v) => v.trim()).filter(Boolean),
  });

  const save = () => run(async () => {
    if (modal === "create") {
      await api(`/api/zones/${id}/records`, { method: "POST", body: JSON.stringify(body()) });
      flash("success", "Record created successfully.");
    } else {
      await api(`/api/zones/${id}/records/${selected!.id}`, { method: "PUT", body: JSON.stringify(body()) });
      flash("success", "Record updated successfully.");
    }
  });

  const remove = () => run(async () => {
    await api(`/api/zones/${id}/records/${selected!.id}`, { method: "DELETE" });
    flash("success", `Successfully deleted ${selected!.type} record ${selected!.name}.`);
  });

  return (
    <div>
      <div className="breadcrumb">
        Route 53 &gt; <Link href="/hosted-zones" className="link">Hosted zones</Link> &gt; {zone?.name}
      </div>

      {zone && (
        <div className="panel">
          <div className="panel-head"><h1>{zone.name}</h1></div>
          <div className="details">
            <div><div className="dt">Hosted zone ID</div>{zone.id}</div>
            <div><div className="dt">Type</div>{zone.type} hosted zone</div>
            <div><div className="dt">Description</div>{zone.comment || "-"}</div>
            <div><div className="dt">Record count</div>{zone.record_count}</div>
          </div>
        </div>
      )}

      <div className="tabs">
        <button className={tab === "records" ? "tab active" : "tab"} onClick={() => setTab("records")}>Records ({data.total})</button>
        <button className={tab === "dnssec" ? "tab active" : "tab"} onClick={() => setTab("dnssec")}>DNSSEC signing</button>
        <button className={tab === "tags" ? "tab active" : "tab"} onClick={() => setTab("tags")}>Hosted zone tags</button>
      </div>
      {tab !== "records" && (
        <div className="panel empty"><h2>{tab === "dnssec" ? "DNSSEC signing" : "Hosted zone tags"}</h2><p>Coming soon</p></div>
      )}

      <div className="panel" style={{ display: tab === "records" ? undefined : "none" }}>
        <div className="panel-head">
          <h2>Records <span className="count">({data.total})</span></h2>
          <div className="actions">
            <button className="btn" disabled={!selected} onClick={() => open("edit")}>Edit record</button>
            <button className="btn" disabled={!selected} onClick={() => open("delete")}>Delete record</button>
            <button className="btn primary" onClick={() => open("create")}>Create record</button>
          </div>
        </div>

        <div className="toolbar">
          <input
            className="search"
            placeholder="Filter records by property or value"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          />
          <select value={type} onChange={(e) => { setType(e.target.value); setPage(1); }}>
            <option value="">Type</option>
            {[...RECORD_TYPES, "SOA"].map((t) => <option key={t}>{t}</option>)}
          </select>
          <Pagination page={page} pageSize={PAGE_SIZE} total={data.total} onChange={setPage} />
        </div>

        <div className="table-wrap"><table>
          <thead>
            <tr>
              <th style={{ width: 32 }} />
              <th>Record name</th>
              <th>Type</th>
              <th>Routing policy</th>
              <th>Differentiator</th>
              <th>Alias</th>
              <th>Value/Route traffic to</th>
              <th>TTL (seconds)</th>
            </tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={8} className="center muted">Loading…</td></tr>}
            {!loading && data.items.length === 0 && (
              <tr><td colSpan={8} className="center"><b>No records</b><div className="muted">No records match your filter.</div></td></tr>
            )}
            {!loading && data.items.map((r) => (
              <tr key={r.id} className={selected?.id === r.id ? "selected" : ""} onClick={() => setSelected(r)}>
                <td><input type="radio" checked={selected?.id === r.id} onChange={() => setSelected(r)} /></td>
                <td>{displayName(r.name)}</td>
                <td>{r.type}</td>
                <td>{r.routing_policy}</td>
                <td>-</td>
                <td>No</td>
                <td className="pre">{r.values.join("\n")}</td>
                <td>{r.ttl}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      </div>

      {(modal === "create" || modal === "edit") && (
        <Modal
          title={modal === "create" ? "Create record" : "Edit record"}
          onClose={() => setModal(null)}
          footer={<>
            <button className="btn" onClick={() => setModal(null)}>Cancel</button>
            <button className="btn primary" disabled={busy || !values.trim()} onClick={save}>
              {modal === "create" ? "Create records" : "Save"}
            </button>
          </>}
        >
          {error && <div className="flash error"><span className="flash-text">{error}</span></div>}
          <label>Record name</label>
          <div className="name-row">
            <input value={rname} onChange={(e) => setRname(e.target.value)} placeholder="subdomain" autoFocus />
            <span className="suffix">{suffix}</span>
          </div>
          <div className="hint">Keep blank to create a record for the root domain.</div>
          <label>Record type</label>
          <select value={rtype} onChange={(e) => setRtype(e.target.value)} disabled={modal === "edit" && (selected?.type === "NS" || selected?.type === "SOA")}>
            {RECORD_TYPES.map((t) => <option key={t}>{t}</option>)}
          </select>
          <label>Value</label>
          <textarea rows={4} value={values} onChange={(e) => setValues(e.target.value)} placeholder={HINTS[rtype]} />
          <div className="hint">Enter multiple values on separate lines.</div>
          <label>TTL (seconds)</label>
          <input type="number" min={0} value={ttl} onChange={(e) => setTtl(Number(e.target.value))} />
          <label>Routing policy</label>
          <select disabled><option>Simple routing</option></select>
        </Modal>
      )}

      {modal === "delete" && selected && (
        <Modal
          title="Delete record?"
          onClose={() => setModal(null)}
          footer={<>
            <button className="btn" onClick={() => setModal(null)}>Cancel</button>
            <button className="btn primary" disabled={busy} onClick={remove}>Delete</button>
          </>}
        >
          {error && <div className="flash error"><span className="flash-text">{error}</span></div>}
          <p>Are you sure you want to delete the <b>{selected.type}</b> record <b>{selected.name}</b>?</p>
        </Modal>
      )}
    </div>
  );
}
