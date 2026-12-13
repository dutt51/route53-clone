"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Page, Zone } from "@/lib/types";
import { useFlash } from "@/components/Flash";
import { useDebounced } from "@/lib/hooks";
import Modal from "@/components/Modal";
import Pagination from "@/components/Pagination";

const PAGE_SIZE = 10;
type ModalKind = null | "create" | "edit" | "delete";

export default function HostedZonesPage() {
  const router = useRouter();
  const { flash } = useFlash();
  const [data, setData] = useState<Page<Zone>>({ items: [], total: 0, page: 1, page_size: PAGE_SIZE });
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [type, setType] = useState("");
  const [selected, setSelected] = useState<Zone | null>(null);
  const [modal, setModal] = useState<ModalKind>(null);
  const dsearch = useDebounced(search);

  // modal form state
  const [name, setName] = useState("");
  const [comment, setComment] = useState("");
  const [isPrivate, setIsPrivate] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const qs = new URLSearchParams({ search: dsearch, type, page: String(page), page_size: String(PAGE_SIZE) });
    try {
      const res = await api<Page<Zone>>(`/api/zones?${qs}`);
      setData(res);
      if (res.items.length === 0 && page > 1 && res.total > 0) setPage(Math.ceil(res.total / PAGE_SIZE));
    } catch (e: any) {
      flash("error", e.message);
    }
    setLoading(false);
  }, [dsearch, type, page, flash]);

  useEffect(() => { load(); }, [load]);

  const open = (kind: ModalKind) => {
    setError("");
    setConfirm("");
    setBusy(false);
    if (kind === "create") { setName(""); setComment(""); setIsPrivate(false); }
    if (kind === "edit" && selected) setComment(selected.comment);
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

  const create = () => run(async () => {
    const z = await api<Zone>("/api/zones", {
      method: "POST",
      body: JSON.stringify({ name, comment, is_private: isPrivate }),
    });
    flash("success", `Successfully created hosted zone ${z.name}.`);
  });

  const edit = () => run(async () => {
    await api(`/api/zones/${selected!.id}`, { method: "PATCH", body: JSON.stringify({ comment }) });
    flash("success", `Successfully updated hosted zone ${selected!.name}.`);
  });

  const remove = () => run(async () => {
    await api(`/api/zones/${selected!.id}`, { method: "DELETE" });
    flash("success", `Successfully deleted hosted zone ${selected!.name}.`);
  });

  return (
    <div>
      <div className="breadcrumb">Route 53 &gt; Hosted zones</div>
      <div className="panel">
        <div className="panel-head">
          <h1>Hosted zones <span className="count">({data.total})</span> <span className="info-link">Info</span></h1>
          <div className="actions">
            <button className="btn" disabled={!selected} onClick={() => selected && router.push(`/hosted-zones/${selected.id}`)}>View details</button>
            <button className="btn" disabled={!selected} onClick={() => open("edit")}>Edit</button>
            <button className="btn" disabled={!selected} onClick={() => open("delete")}>Delete</button>
            <button className="btn primary" onClick={() => open("create")}>Create hosted zone</button>
          </div>
        </div>
        <p className="muted">Automatic mode is the current signing mode for all hosted zones in this account.</p>

        <div className="toolbar">
          <input
            className="search"
            placeholder="Filter hosted zones by property or value"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          />
          <select value={type} onChange={(e) => { setType(e.target.value); setPage(1); }}>
            <option value="">All types</option>
            <option value="Public">Public</option>
            <option value="Private">Private</option>
          </select>
          <Pagination page={page} pageSize={PAGE_SIZE} total={data.total} onChange={setPage} />
        </div>

        <div className="table-wrap"><table>
          <thead>
            <tr>
              <th style={{ width: 32 }} />
              <th>Hosted zone name</th>
              <th>Type</th>
              <th>Created by</th>
              <th>Record count</th>
              <th>Description</th>
              <th>Hosted zone ID</th>
            </tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={7} className="center muted">Loading…</td></tr>}
            {!loading && data.items.length === 0 && (
              <tr><td colSpan={7} className="center">
                <b>No hosted zones</b>
                <div className="muted">{search || type ? "No hosted zones match your filter." : "You have no hosted zones."}</div>
              </td></tr>
            )}
            {!loading && data.items.map((z) => (
              <tr key={z.id} className={selected?.id === z.id ? "selected" : ""} onClick={() => setSelected(z)}>
                <td><input type="radio" checked={selected?.id === z.id} onChange={() => setSelected(z)} /></td>
                <td><Link href={`/hosted-zones/${z.id}`} className="link">{z.name}</Link></td>
                <td>{z.type} hosted zone</td>
                <td>Route 53</td>
                <td>{z.record_count}</td>
                <td>{z.comment || "-"}</td>
                <td>{z.id}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      </div>

      {modal === "create" && (
        <Modal
          title="Create hosted zone"
          onClose={() => setModal(null)}
          footer={<>
            <button className="btn" onClick={() => setModal(null)}>Cancel</button>
            <button className="btn primary" disabled={busy || !name} onClick={create}>Create hosted zone</button>
          </>}
        >
          {error && <div className="flash error"><span className="flash-text">{error}</span></div>}
          <label>Domain name</label>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="example.com" autoFocus />
          <div className="hint">This is the name of the domain that you want to route traffic for.</div>
          <label>Description <i>- optional</i></label>
          <textarea value={comment} maxLength={256} onChange={(e) => setComment(e.target.value)} />
          <label>Type</label>
          <label className="radio"><input type="radio" checked={!isPrivate} onChange={() => setIsPrivate(false)} /> Public hosted zone</label>
          <label className="radio"><input type="radio" checked={isPrivate} onChange={() => setIsPrivate(true)} /> Private hosted zone</label>
        </Modal>
      )}

      {modal === "edit" && selected && (
        <Modal
          title="Edit hosted zone"
          onClose={() => setModal(null)}
          footer={<>
            <button className="btn" onClick={() => setModal(null)}>Cancel</button>
            <button className="btn primary" disabled={busy} onClick={edit}>Save</button>
          </>}
        >
          {error && <div className="flash error"><span className="flash-text">{error}</span></div>}
          <label>Domain name</label>
          <input value={selected.name} disabled />
          <label>Description</label>
          <textarea value={comment} maxLength={256} onChange={(e) => setComment(e.target.value)} autoFocus />
        </Modal>
      )}

      {modal === "delete" && selected && (
        <Modal
          title={`Delete ${selected.name}`}
          onClose={() => setModal(null)}
          footer={<>
            <button className="btn" onClick={() => setModal(null)}>Cancel</button>
            <button className="btn primary" disabled={busy || confirm !== "delete"} onClick={remove}>Delete</button>
          </>}
        >
          {error && <div className="flash error"><span className="flash-text">{error}</span></div>}
          <p>Are you sure you want to permanently delete the hosted zone <b>{selected.name}</b>?</p>
          <p>To confirm deletion, type <i>delete</i> in the field.</p>
          <input value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="delete" autoFocus />
        </Modal>
      )}
    </div>
  );
}
