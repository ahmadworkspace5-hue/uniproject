import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { asList, documentsApi, isBackendUnreachable } from "../lib/api";
import {
  BackendDown,
  EmptyState,
  ErrorState,
  SectionTitle,
  SkeletonCards,
  btnPrimary,
  btnSecondary,
} from "../components/ui";

function DocumentPreview({ doc }) {
  const [url, setUrl] = useState(null);
  const isImage = /\.(jpg|jpeg|png)$/i.test(doc.filename || "");
  useEffect(() => {
    if (!isImage) return;
    let objectUrl = null;
    let cancelled = false;
    documentsApi
      .previewUrl(doc.id)
      .then((u) => {
        objectUrl = u;
        if (!cancelled) setUrl(u);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [doc.id, isImage]);
  if (isImage && url) {
    return (
      <img
        src={url}
        alt={doc.label || doc.kind_label}
        className="h-28 w-full rounded-xl object-cover ring-1 ring-ink-100"
      />
    );
  }
  return (
    <div className="flex h-28 w-full items-center justify-center rounded-xl bg-primary-50 text-3xl text-primary-600 ring-1 ring-primary-100" aria-hidden="true">
      {/\.pdf$/i.test(doc.filename || "") ? "PDF" : "DOC"}
    </div>
  );
}

function formatSize(bytes) {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Document Vault: upload every document once, labelled by kind.
 * Application checklists then show what is already ready and what is
 * still missing, instead of hunting for the same files every time.
 */
export default function Documents() {
  const [documents, setDocuments] = useState([]);
  const [kinds, setKinds] = useState([]);
  const [kind, setKind] = useState("cnic");
  const [label, setLabel] = useState("");
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  const load = useCallback(() => {
    setLoading(true);
    documentsApi
      .list()
      .then((res) => setDocuments(asList(res, "documents")))
      .catch((err) => setError(err))
      .finally(() => setLoading(false));
    documentsApi
      .kinds()
      .then((res) => setKinds(asList(res, "kinds")))
      .catch(() => {});
  }, []);

  useEffect(load, [load]);

  const upload = async () => {
    if (!file) {
      setNotice("Pehle file choose karo, phir upload dabao.");
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      await documentsApi.upload(kind, file, label.trim());
      setFile(null);
      setLabel("");
      setNotice("Document vault mein save ho gaya.");
      load();
    } catch (err) {
      setNotice(err.message || "Upload nahi ho saka.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id) => {
    try {
      await documentsApi.remove(id);
      setDocuments((prev) => prev.filter((d) => d.id !== id));
    } catch (err) {
      setNotice(err.message || "Delete nahi ho saka.");
    }
  };

  if (loading) {
    return (
      <div>
        <SectionTitle eyebrow="Your journey" title="Document Vault" subtitle="Loading your documents..." />
        <SkeletonCards count={2} />
      </div>
    );
  }
  if (error && isBackendUnreachable(error)) return <BackendDown error={error} />;
  if (error) return <ErrorState error={error} onRetry={load} />;

  const haveKinds = new Set(documents.map((d) => d.kind));

  return (
    <div>
      <SectionTitle
        eyebrow="Your journey"
        title="Document Vault"
        subtitle="Apne saare documents ek dafa yahan upload kar do. Jab kisi application ko start karoge, system official website se parh kar checklist banayega aur jo document yahan pehle se hoga wo khud tick ho jayega."
      />

      <div className="card card-in p-5">
        <p className="text-sm font-bold text-ink-900">Document upload karo</p>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-ink-600">Ye konsa document hai?</span>
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value)}
              className="rounded-lg border border-ink-300 bg-white px-3 py-2 text-sm font-medium text-ink-700 shadow-sm focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-100"
            >
              {kinds.map((k) => (
                <option key={k.kind} value={k.kind}>
                  {k.label}
                  {haveKinds.has(k.kind) ? " ✓" : ""}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-ink-600">Apna label likho (taake pehchan ho)</span>
            <input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Misal: BS Degree — Punjab University"
              className="w-64 rounded-lg border border-ink-300 bg-white px-3 py-2 text-sm font-medium text-ink-700 shadow-sm focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-100"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-ink-600">File (PDF, JPG, PNG, DOC — max 15 MB)</span>
            <input
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.doc,.docx"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="block text-sm text-ink-700 file:mr-3 file:rounded-lg file:border-0 file:bg-primary-50 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-primary-700 hover:file:bg-primary-100"
            />
          </label>
          <button type="button" onClick={upload} disabled={busy} className={btnPrimary}>
            {busy ? "Upload ho raha hai..." : "Vault mein save karo"}
          </button>
        </div>
        {notice && <p className="mt-3 text-sm font-medium text-ink-700">{notice}</p>}
        <p className="mt-3 text-xs leading-relaxed text-ink-500">
          Documents sirf tumhare apne computer par save hote hain (backend/uploads folder mein).
          Koi password kabhi save nahi hota, aur system tumhari taraf se kahin submit nahi karta —
          final submit hamesha tum khud official portal par karoge.
        </p>
      </div>

      <div className="mt-6">
        {documents.length === 0 ? (
          <EmptyState
            title="Vault abhi khaali hai"
            hint="CNIC, photo, degree aur transcript se shuru karo — ye har application mein chahiye hote hain."
          />
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {documents.map((doc, i) => (
              <li
                key={doc.id}
                className="card card-hover card-in p-4"
                style={{ animationDelay: `${Math.min(i, 8) * 60}ms` }}
              >
                <DocumentPreview doc={doc} />
                <div className="mt-3 flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-ink-900">{doc.label || doc.kind_label}</p>
                    <p className="mt-0.5 text-xs font-semibold text-primary-700">{doc.kind_label}</p>
                    <p className="mt-0.5 break-all text-xs text-ink-500">
                      {doc.filename}
                      {doc.size_bytes ? ` · ${formatSize(doc.size_bytes)}` : ""}
                    </p>
                    <span className="mt-2 inline-block rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700 ring-1 ring-emerald-200">
                      ✓ Tayyar hai
                    </span>
                  </div>
                  <button type="button" onClick={() => remove(doc.id)} className={btnSecondary}>
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <p className="mt-6 text-sm text-ink-600">
        Documents tayyar hain?{" "}
        <Link to="/my-matches" className="font-bold text-primary-700 hover:underline">
          My Matches
        </Link>{" "}
        se koi application start karo, phir workspace mein "Required documents dhundo" dabao —
        system official website par ja kar checklist bana dega.
      </p>
    </div>
  );
}
