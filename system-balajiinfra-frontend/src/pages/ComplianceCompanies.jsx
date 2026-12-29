import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import Base from "../components/Base";
import {
  Building,
  ShieldCheck,
  CheckCircle2,
  Clock,
  Search,
  RefreshCw,
  ArrowRight,
  IndianRupee,
} from "lucide-react";

const STATUS_META = {
  not_generated: { label: "Not Generated", cls: "bg-slate-100 text-slate-600 border-slate-200" },
  draft: { label: "Draft", cls: "bg-blue-50 text-blue-700 border-blue-200" },
  validation_required: { label: "Validation Required", cls: "bg-rose-50 text-rose-700 border-rose-200" },
  ready_for_filing: { label: "Ready for Filing", cls: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  filed: { label: "Filed", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  payment_pending: { label: "Payment Pending", cls: "bg-amber-50 text-amber-700 border-amber-200" },
  paid: { label: "Paid", cls: "bg-emerald-100 text-emerald-800 border-emerald-300" },
};

function formatINR(val) {
  const num = Number(val || 0);
  if (!Number.isFinite(num)) return "₹0.00";
  return `₹${num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export default function ComplianceCompanies() {
  const navigate = useNavigate();
  const BASE_API = import.meta.env.VITE_BASE_API_URL ?? "http://127.0.0.1:8000";
  const apiRoot = useMemo(() => BASE_API.replace(/\/$/, ""), [BASE_API]);
  const token = useMemo(
    () =>
      localStorage.getItem("access") ||
      localStorage.getItem("access_token") ||
      localStorage.getItem("token") ||
      "",
    []
  );

  const [payrollMonth, setPayrollMonth] = useState(new Date().toISOString().slice(0, 7));
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [companies, setCompanies] = useState([]);
  const [kpis, setKpis] = useState({
    active_companies: 0,
    total_statutory_liability: 0,
    completed_returns: 0,
    pending_returns: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const reqSeqRef = useRef(0);

  const fetchOverview = useCallback(async () => {
    const seq = ++reqSeqRef.current;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `${apiRoot}/payroll/compliances/overview/?payroll_month=${encodeURIComponent(payrollMonth)}`,
        {
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
        }
      );
      if (seq !== reqSeqRef.current) return;
      if (!res.ok) throw new Error("Failed to load compliance overview");
      const data = await res.json();
      if (seq !== reqSeqRef.current) return;

      setKpis(
        data.kpis || {
          active_companies: 0,
          total_statutory_liability: 0,
          completed_returns: 0,
          pending_returns: 0,
        }
      );
      setCompanies(Array.isArray(data.companies) ? data.companies : []);
    } catch (err) {
      if (seq === reqSeqRef.current) {
        setError(err.message || "Unable to fetch compliance data");
      }
    } finally {
      if (seq === reqSeqRef.current) {
        setLoading(false);
      }
    }
  }, [apiRoot, payrollMonth, token]);

  useEffect(() => {
    fetchOverview();
  }, [fetchOverview]);

  const filteredCompanies = useMemo(() => {
    return companies.filter((c) => {
      const q = searchQuery.trim().toLowerCase();
      if (
        q &&
        !(c.company_name || "").toLowerCase().includes(q) &&
        !(c.location || "").toLowerCase().includes(q)
      ) {
        return false;
      }
      if (statusFilter !== "all" && c.status !== statusFilter) return false;
      return true;
    });
  }, [companies, searchQuery, statusFilter]);

  return (
    <Base title="Compliances">
      <div className="space-y-4">
        {/* Top Filter & Period Bar */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h1 className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-blue-600 shrink-0" />
              <span>Statutory Compliances — Select Company</span>
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Select a company to review EPFO, ESIC, PT, and LWF returns synchronized from approved Wage Sheets.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="month"
              value={payrollMonth}
              onChange={(e) => setPayrollMonth(e.target.value)}
              className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 bg-white outline-none focus:border-blue-500"
            />
            <div className="relative flex-1 min-w-[180px] sm:w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search company or location..."
                className="w-full pl-8 pr-3 py-1.5 border border-slate-300 rounded-lg text-xs outline-none focus:border-blue-500"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs font-medium text-slate-700 bg-white outline-none focus:border-blue-500"
            >
              <option value="all">All Statuses</option>
              <option value="not_generated">Not Generated</option>
              <option value="draft">Draft</option>
              <option value="validation_required">Validation Required</option>
              <option value="ready_for_filing">Ready for Filing</option>
              <option value="filed">Filed</option>
              <option value="payment_pending">Payment Pending</option>
              <option value="paid">Paid</option>
            </select>
            <button
              type="button"
              onClick={fetchOverview}
              className="p-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600 cursor-pointer"
              title="Refresh overview"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-blue-600" : ""}`} />
            </button>
          </div>
        </div>

        {/* 4 Overview KPI Cards */}
        <div className="grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Active Companies
              </span>
              <span className="p-1.5 rounded-lg bg-blue-50 text-blue-600">
                <Building className="w-4 h-4" />
              </span>
            </div>
            <div className="text-xl font-bold text-slate-900 mt-1.5">{kpis.active_companies}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">Period: {payrollMonth}</div>
          </div>

          <div className="bg-slate-900 text-white rounded-xl border border-slate-900 p-3.5 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                Total Statutory Liability
              </span>
              <span className="p-1.5 rounded-lg bg-white/10 text-emerald-300">
                <IndianRupee className="w-4 h-4" />
              </span>
            </div>
            <div className="text-xl font-bold text-white mt-1.5 break-all">
              {formatINR(kpis.total_statutory_liability)}
            </div>
            <div className="text-[11px] text-slate-300 mt-0.5">PF + ESIC + PT + LWF</div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Completed / Ready Returns
              </span>
              <span className="p-1.5 rounded-lg bg-emerald-50 text-emerald-600">
                <CheckCircle2 className="w-4 h-4" />
              </span>
            </div>
            <div className="text-xl font-bold text-emerald-700 mt-1.5">{kpis.completed_returns}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">Ready, Filed or Paid</div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Pending Returns
              </span>
              <span className="p-1.5 rounded-lg bg-amber-50 text-amber-600">
                <Clock className="w-4 h-4" />
              </span>
            </div>
            <div className="text-xl font-bold text-amber-700 mt-1.5">{kpis.pending_returns}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">Needs sync, validation or filing</div>
          </div>
        </div>

        {/* Company Cards Grid */}
        {error && (
          <div className="bg-rose-50 border border-rose-200 text-rose-700 px-4 py-3 rounded-xl text-xs font-medium">
            {error}
          </div>
        )}

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="bg-white rounded-xl border border-slate-200 p-5 h-48 animate-pulse" />
            ))}
          </div>
        ) : filteredCompanies.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-xs text-slate-500">
            No companies match your search or status filter.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredCompanies.map((c) => {
              const meta = STATUS_META[c.status] || STATUS_META.not_generated;
              return (
                <div
                  key={c.company_id}
                  onClick={() => navigate(`/compliances/${c.company_id}?month=${encodeURIComponent(payrollMonth)}`)}
                  className="bg-white rounded-xl border border-slate-200 shadow-2xs hover:shadow-md hover:border-blue-300 transition-all p-4 flex flex-col justify-between gap-3.5 cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="text-sm font-bold text-slate-900 truncate">{c.company_name}</h2>
                      <p className="text-xs text-slate-500 truncate mt-0.5">
                        {c.location || "Location not specified"}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span className={`px-2 py-0.5 text-[10px] font-semibold rounded border ${meta.cls}`}>
                        {meta.label}
                      </span>
                      {c.needs_sync && (
                        <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-amber-100 text-amber-800 border border-amber-200">
                          Sync Required
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 bg-slate-50 rounded-lg p-2.5 border border-slate-100 text-center">
                    <div>
                      <div className="text-[10px] text-slate-500 font-semibold">PF Liability</div>
                      <div className="text-xs font-bold text-blue-800 mt-0.5">{formatINR(c.pf_liability)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500 font-semibold">ESIC Liability</div>
                      <div className="text-xs font-bold text-teal-700 mt-0.5">{formatINR(c.esic_liability)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500 font-semibold">PT &amp; LWF</div>
                      <div className="text-xs font-bold text-indigo-700 mt-0.5">{formatINR(c.pt_lwf_liability)}</div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                    <div>
                      <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                        Total Statutory Liability
                      </div>
                      <div className="text-sm font-bold text-slate-900">{formatINR(c.total_liability)}</div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        navigate(`/compliances/${c.company_id}?month=${encodeURIComponent(payrollMonth)}`);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-blue-700 text-white text-xs font-semibold transition-colors cursor-pointer"
                    >
                      <span>View Compliances</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Base>
  );
}
