import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import Base from "../components/Base";
import {
  Building2,
  UserCheck,
  Users,
  AlertTriangle,
  Settings,
  CheckCircle2,
  Clock,
  AlertCircle,
  Search,
  RefreshCw,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  ShieldAlert,
} from "lucide-react";

const STATUS_BADGE = {
  ready: { label: "Ready", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  pending: { label: "Pending", cls: "bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100" },
  invalid: { label: "Invalid", cls: "bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100" },
  not_applicable: { label: "Not Applicable", cls: "bg-slate-100 text-slate-500 border-slate-200" },
};

const READINESS_COLS = [
  { key: "category_salary_master", label: "Category Master", section: "employee_statutory_formula" },
  { key: "employee_salary_formulas", label: "Salary Formulas", section: "employee_statutory_formula" },
  { key: "employee_statutory_formulas", label: "Statutory Formulas", section: "employee_statutory_formula" },
  { key: "attendance_template", label: "Attendance Template", section: "attendance_template" },
  { key: "wage_sheet_template", label: "Wage Sheet Template", section: "wage_sheet_template" },
  { key: "compliance_template", label: "Compliance Template", section: "compliance_template" },
  { key: "salary_slip_template", label: "Salary Slip", section: "salary_slip_template" },
];

export default function MasterData() {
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

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [companySearch, setCompanySearch] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 8;
  const [expandedCards, setExpandedCards] = useState({});

  const fetchOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${apiRoot}/payroll/dashboard/master-data-overview/`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        throw new Error(`Failed to load Master Data overview (HTTP ${res.status})`);
      }
      const json = await res.json();
      setData(json);
    } catch (err) {
      setError(err.message || "Unable to fetch Master Data overview");
    } finally {
      setLoading(false);
    }
  }, [apiRoot, token]);

  useEffect(() => {
    fetchOverview();
    const onFocus = () => fetchOverview();
    window.addEventListener("focus", onFocus);
    window.addEventListener("master-data-changed", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("master-data-changed", onFocus);
    };
  }, [fetchOverview]);

  const kpis = data?.kpis;
  const actionReq = data?.action_required;

  const filteredReadiness = useMemo(() => {
    const list = data?.company_readiness || [];
    const q = companySearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (c) =>
        (c.company_name || "").toLowerCase().includes(q) ||
        (c.location || "").toLowerCase().includes(q)
    );
  }, [data, companySearch]);

  const totalPages = Math.max(1, Math.ceil(filteredReadiness.length / pageSize));
  const pagedReadiness = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredReadiness.slice(start, start + pageSize);
  }, [filteredReadiness, page]);

  useEffect(() => {
    setPage(1);
  }, [companySearch]);

  const renderBadge = (companyId, col, statusVal) => {
    const meta = STATUS_BADGE[statusVal] || STATUS_BADGE.pending;
    const isActionable = statusVal === "pending" || statusVal === "invalid";
    if (!isActionable) {
      return (
        <span className={`inline-block px-2 py-0.5 text-[10px] font-semibold rounded border ${meta.cls}`}>
          {meta.label}
        </span>
      );
    }
    return (
      <button
        type="button"
        onClick={() => navigate(`/companies/view/${companyId}?section=${col.section}`)}
        className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded border cursor-pointer transition-colors ${meta.cls}`}
        title={`Configure ${col.label}`}
      >
        <span>{meta.label}</span>
        <ArrowRight className="w-2.5 h-2.5" />
      </button>
    );
  };

  const actionItems = [
    {
      key: "missing_uan",
      label: "Missing Applicable UAN",
      count: actionReq?.missing_uan,
      desc: "Active employees without a UAN number",
    },
    {
      key: "missing_esic",
      label: "Missing Applicable ESIC Number",
      count: actionReq?.missing_esic,
      desc: "Active employees without an ESIC number",
    },
    {
      key: "missing_bank",
      label: "Missing Bank Details",
      count: actionReq?.missing_bank,
      desc: "Incomplete bank name, account or IFSC",
    },
    {
      key: "missing_salary_structure",
      label: "Missing Salary Structure",
      count: actionReq?.missing_salary_structure,
      desc: "No active salary structure or basic rate",
    },
    {
      key: "unassigned_category",
      label: "Unassigned Employee Category",
      count: actionReq?.unassigned_category,
      desc: "Employees without an assigned salary category",
    },
    {
      key: "incomplete_mandatory",
      label: "Incomplete Mandatory Employee Details",
      count: actionReq?.incomplete_mandatory,
      desc: "Missing employee code, full name or company",
    },
  ];

  return (
    <Base title="Master Data">
      <div className="space-y-5">
        {/* Top Header */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-base sm:text-lg font-bold text-slate-900">
              Master Data Management Overview
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Centralized company registrations, workforce completeness, and template readiness.
            </p>
          </div>
          <button
            type="button"
            onClick={fetchOverview}
            disabled={loading}
            className="self-start sm:self-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-blue-600" : ""}`} />
            <span>Refresh</span>
          </button>
        </div>

        {/* Error State (never silently defaults to 0) */}
        {error && (
          <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-rose-800">
            <div className="flex items-center gap-2 font-medium">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={fetchOverview}
              className="px-3 py-1.5 rounded-md bg-rose-600 hover:bg-rose-700 text-white font-semibold cursor-pointer shrink-0"
            >
              Retry
            </button>
          </div>
        )}

        {/* 1. Six Compact KPI Cards */}
        <div className="grid grid-cols-1 min-[420px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
          <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-slate-500">
              <span>Total Companies</span>
              <Building2 className="w-4 h-4 text-blue-600 shrink-0" />
            </div>
            <div className="text-xl font-bold text-slate-900 mt-1.5">
              {loading ? "…" : kpis ? kpis.total_companies : "—"}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-slate-500">
              <span>Active Companies</span>
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            </div>
            <div className="text-xl font-bold text-emerald-700 mt-1.5">
              {loading ? "…" : kpis ? kpis.active_companies : "—"}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-slate-500">
              <span>Total Employees</span>
              <Users className="w-4 h-4 text-blue-600 shrink-0" />
            </div>
            <div className="text-xl font-bold text-slate-900 mt-1.5">
              {loading ? "…" : kpis ? kpis.total_employees : "—"}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-slate-500">
              <span>Active Employees</span>
              <UserCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            </div>
            <div className="text-xl font-bold text-emerald-700 mt-1.5">
              {loading ? "…" : kpis ? kpis.active_employees : "—"}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-slate-500">
              <span>Incomplete Profiles</span>
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            </div>
            <div className="text-xl font-bold text-amber-700 mt-1.5">
              {loading ? "…" : kpis ? kpis.incomplete_employee_profiles : "—"}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-slate-500">
              <span>Pending Configs</span>
              <Settings className="w-4 h-4 text-rose-600 shrink-0" />
            </div>
            <div className="text-xl font-bold text-rose-700 mt-1.5">
              {loading ? "…" : kpis ? kpis.companies_with_pending_configs : "—"}
            </div>
          </div>
        </div>

        {/* 2. Companies & Employees Management Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-5 flex flex-col justify-between gap-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="p-3 bg-blue-50 text-blue-600 rounded-xl">
                  <Building2 className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">Companies</h2>
                  <p className="text-xs text-slate-500">
                    Manage registered companies, templates, and statutory formulas
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 bg-slate-50 rounded-lg p-3 border border-slate-100 text-center">
              <div>
                <div className="text-[11px] text-slate-500 font-semibold">Registered</div>
                <div className="text-base font-bold text-slate-900 mt-0.5">
                  {loading ? "…" : kpis ? kpis.total_companies : "—"}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 font-semibold">Active</div>
                <div className="text-base font-bold text-emerald-700 mt-0.5">
                  {loading ? "…" : kpis ? kpis.active_companies : "—"}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 font-semibold">Inactive</div>
                <div className="text-base font-bold text-slate-500 mt-0.5">
                  {loading ? "…" : kpis ? kpis.inactive_companies : "—"}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => navigate("/companies")}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-slate-900 hover:bg-blue-700 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <span>Manage Companies</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-5 flex flex-col justify-between gap-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="p-3 bg-indigo-50 text-indigo-600 rounded-xl">
                  <UserCheck className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">Employees</h2>
                  <p className="text-xs text-slate-500">
                    Manage employee database, onboarding, and salary structures
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 bg-slate-50 rounded-lg p-3 border border-slate-100 text-center">
              <div>
                <div className="text-[11px] text-slate-500 font-semibold">Registered</div>
                <div className="text-base font-bold text-slate-900 mt-0.5">
                  {loading ? "…" : kpis ? kpis.total_employees : "—"}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 font-semibold">Active</div>
                <div className="text-base font-bold text-emerald-700 mt-0.5">
                  {loading ? "…" : kpis ? kpis.active_employees : "—"}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 font-semibold">Inactive</div>
                <div className="text-base font-bold text-slate-500 mt-0.5">
                  {loading ? "…" : kpis ? kpis.inactive_employees : "—"}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => navigate("/employees")}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-slate-900 hover:bg-blue-700 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <span>Manage Employees</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 3. Company Configuration Readiness */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="p-3.5 sm:p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/50">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Company Configuration Readiness
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Click any Pending or Invalid badge to open that company&apos;s configuration tab.
              </p>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={companySearch}
                onChange={(e) => setCompanySearch(e.target.value)}
                placeholder="Search company..."
                className="w-full pl-8 pr-3 py-1.5 border border-slate-300 rounded-lg text-xs outline-none focus:border-blue-500 bg-white"
              />
            </div>
          </div>

          {loading ? (
            <div className="p-8 text-center text-xs text-slate-500">Checking company configurations...</div>
          ) : pagedReadiness.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">No companies found.</div>
          ) : (
            <>
              {/* Mobile Expandable Cards (< md) */}
              <div className="md:hidden divide-y divide-slate-200">
                {pagedReadiness.map((c) => {
                  const isExpanded = !!expandedCards[c.company_id];
                  return (
                    <div key={c.company_id} className="p-3.5 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-slate-900 truncate">{c.company_name}</div>
                          <div className="text-[11px] text-slate-500 truncate">{c.location || "—"}</div>
                        </div>
                        <span
                          className={`px-2 py-0.5 text-[10px] font-semibold rounded border shrink-0 ${
                            c.has_pending
                              ? "bg-amber-50 text-amber-700 border-amber-200"
                              : "bg-emerald-50 text-emerald-700 border-emerald-200"
                          }`}
                        >
                          {c.has_pending ? "Pending Setup" : "All Ready"}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          setExpandedCards((prev) => ({ ...prev, [c.company_id]: !prev[c.company_id] }))
                        }
                        className="w-full flex items-center justify-between px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-700"
                      >
                        <span>{isExpanded ? "Hide Configuration Status" : "View Configuration Status"}</span>
                        {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                      </button>

                      {isExpanded && (
                        <div className="space-y-1.5 pt-1">
                          {READINESS_COLS.map((col) => (
                            <div
                              key={col.key}
                              className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-slate-50 border border-slate-100 text-xs"
                            >
                              <span className="text-slate-600 font-medium">{col.label}</span>
                              {renderBadge(c.company_id, col, c[col.key])}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table (md+) */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-xs text-left whitespace-nowrap">
                  <thead className="bg-slate-100 border-b border-slate-200 text-[10px] uppercase tracking-wider text-slate-600">
                    <tr>
                      <th className="py-2.5 px-3.5">Company</th>
                      {READINESS_COLS.map((col) => (
                        <th key={col.key} className="py-2.5 px-2.5 text-center">
                          {col.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pagedReadiness.map((c) => (
                      <tr key={c.company_id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-3.5 font-semibold text-slate-800">
                          <div>{c.company_name}</div>
                          {c.location && (
                            <div className="text-[10px] font-normal text-slate-400 truncate max-w-[200px]">
                              {c.location}
                            </div>
                          )}
                        </td>
                        {READINESS_COLS.map((col) => (
                          <td key={col.key} className="py-2.5 px-2.5 text-center">
                            {renderBadge(c.company_id, col, c[col.key])}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {totalPages > 1 && (
                <div className="px-4 py-2.5 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600 bg-slate-50/40">
                  <span>
                    Page {page} of {totalPages} ({filteredReadiness.length} companies)
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="px-2.5 py-1 border border-slate-300 rounded bg-white disabled:opacity-40 cursor-pointer"
                    >
                      Prev
                    </button>
                    <button
                      type="button"
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      className="px-2.5 py-1 border border-slate-300 rounded bg-white disabled:opacity-40 cursor-pointer"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* 4. Action Required Section */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-amber-600" />
                <span>Action Required — Employee Master Data</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Click any item to open the Employees module filtered to affected records.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {actionItems.map((item) => {
              const cnt = item.count;
              const hasIssues = typeof cnt === "number" && cnt > 0;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => navigate(`/employees?issue=${item.key}`)}
                  className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-3 ${
                    hasIssues
                      ? "bg-amber-50/40 border-amber-200 hover:border-amber-400"
                      : "bg-slate-50/60 border-slate-200 hover:border-slate-300"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-800 truncate">{item.label}</div>
                    <div className="text-[11px] text-slate-500 truncate mt-0.5">{item.desc}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                        hasIssues
                          ? "bg-amber-100 text-amber-800"
                          : "bg-emerald-100 text-emerald-700"
                      }`}
                    >
                      {loading ? "…" : cnt !== undefined && cnt !== null ? cnt : "—"}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </Base>
  );
}
