import { useEffect, useState } from "react";
import { apiRequest, downloadFile } from "../../api/client";
import { useAdmin } from "../../context/AdminContext";
import { buildReportQuery } from "../../utils/reportQuery";

const fmtDate = (v) => (v ? new Date(v).toLocaleString() : "—");
const REPORTS = {
  participation: {
    label: "Users & queue history",
    columns: [
      ["entryId", "Entry"],
      ["email", "User"],
      ["service", "Service"],
      ["joinedAt", "Joined", fmtDate],
      ["endedAt", "Ended", fmtDate],
      ["outcome", "Outcome"],
    ],
  },
  services: {
    label: "Service activity",
    columns: [
      ["name", "Service"],
      ["durationMin", "Duration (min)"],
      ["priority", "Priority"],
      ["status", "Status"],
      ["waiting", "Waiting"],
      ["served", "Served"],
      ["canceled", "Canceled"],
    ],
  },
  stats: {
    label: "Usage statistics",
    columns: [
      ["name", "Service"],
      ["usersServed", "Users served"],
      ["servedEntries", "Served visits"],
      ["averageWaitMin", "Avg wait (min)"],
    ],
  },
};
const show = (v) => (v === null || v === undefined ? "—" : String(v));

export default function Reports() {
  const { services } = useAdmin();
  const [type, setType] = useState("participation");
  const [form, setForm] = useState({ from: "", to: "", serviceId: "" });
  const [applied, setApplied] = useState({ from: "", to: "", serviceId: "" });
  const [filterError, setFilterError] = useState("");
  const [rows, setRows] = useState([]);
  const [overall, setOverall] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const { query } = buildReportQuery(applied);
    setLoading(true);
    setError("");
    Promise.all([
      apiRequest(`/api/reports/${type}${query}`),
      apiRequest(`/api/reports/stats${query}`),
    ])
      .then(([report, stats]) => {
        if (cancelled) return;
        setRows(type === "stats" ? stats.byService : report.rows);
        setOverall(stats.overall);
      })
      .catch((e) => !cancelled && setError(e.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [type, applied]);

  function change(e) {
    setForm((f) => ({ ...f, [e.target.name]: e.target.value }));
    setFilterError("");
  }

  function apply(e) {
    e.preventDefault();
    const { error: err } = buildReportQuery(form);
    if (err) return setFilterError(err);
    setApplied(form);
  }

  function clear() {
    const empty = { from: "", to: "", serviceId: "" };
    setForm(empty);
    setApplied(empty);
    setFilterError("");
  }

  async function download() {
    setDownloading(true);
    setError("");
    try {
      const { query } = buildReportQuery({ ...applied, format: "csv" });
      await downloadFile(`/api/reports/${type}${query}`, `${type}.csv`);
    } catch (e) {
      setError(e.message);
    } finally {
      setDownloading(false);
    }
  }

  const columns = REPORTS[type].columns;

  return (
    <>
      <h1>Reports</h1>

      <section className="card">
        <form onSubmit={apply} noValidate className="qs-admin-form">
          <div className="qs-admin-row">
            <div className="qs-admin-field">
              <label htmlFor="rep-type">Report</label>
              <select
                id="rep-type"
                value={type}
                onChange={(e) => setType(e.target.value)}
              >
                {Object.entries(REPORTS).map(([k, r]) => (
                  <option key={k} value={k}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="qs-admin-field">
              <label htmlFor="rep-service">Service</label>
              <select
                id="rep-service"
                name="serviceId"
                value={form.serviceId}
                onChange={change}
              >
                <option value="">All services</option>
                {services.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="qs-admin-row">
            <div className="qs-admin-field">
              <label htmlFor="rep-from">From</label>
              <input
                id="rep-from"
                name="from"
                type="date"
                value={form.from}
                onChange={change}
              />
            </div>
            <div className="qs-admin-field">
              <label htmlFor="rep-to">To</label>
              <input
                id="rep-to"
                name="to"
                type="date"
                value={form.to}
                onChange={change}
              />
            </div>
          </div>
          {filterError && (
            <p className="qs-admin-error" role="alert">
              {filterError}
            </p>
          )}
          <div className="qs-admin-actions">
            <button type="submit" className="qs-admin-btn">
              Apply filters
            </button>
            <button
              type="button"
              className="qs-admin-btn secondary"
              onClick={clear}
            >
              Clear
            </button>
            <button
              type="button"
              className="qs-admin-btn secondary"
              onClick={download}
              disabled={downloading || loading}
            >
              {downloading ? "Downloading..." : "Download CSV"}
            </button>
          </div>
        </form>
      </section>

      {overall && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
            gap: "1rem",
          }}
        >
          <section className="card">
            <h2>{show(overall.usersServed)}</h2>
            <p>Users served</p>
          </section>
          <section className="card">
            <h2>{show(overall.servedEntries)}</h2>
            <p>Served visits</p>
          </section>
          <section className="card">
            <h2>
              {overall.averageWaitMin === null
                ? "—"
                : `${overall.averageWaitMin} min`}
            </h2>
            <p>Average wait</p>
          </section>
        </div>
      )}

      {error && (
        <p className="qs-admin-error" role="alert">
          {error}
        </p>
      )}
      {loading ? (
        <p role="status">Loading report...</p>
      ) : (
        <div className="card qs-admin-table-wrap">
          <table className="qs-admin-table">
            <thead>
              <tr>
                {columns.map(([k, label]) => (
                  <th key={k}>{label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.entryId ?? r.serviceId ?? i}>
                  {columns.map(([k, , f]) => (
                    <td key={k}>{f ? f(r[k]) : show(r[k])}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {!rows.length && <p>No data for these filters.</p>}
        </div>
      )}
    </>
  );
}
