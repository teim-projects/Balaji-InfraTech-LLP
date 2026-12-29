import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import Base from "../components/Base";
import {
  Building,
  FileSpreadsheet,
  CheckCircle2,
  Clock,
  Search,
  RefreshCw,
  ArrowRight,
} from "lucide-react";

const STATUS_META = {
  not_generated: { label: "Not Generated", cls: "bg-slate-100 text-slate-600 border-slate-200" },
  partially_calculated: { label: "Partially Calculated", cls: "bg-blue-50 text-blue-700 border-blue-200" },
  pending_approval: { label: "Pending Approval", cls: "bg-amber-50 text-amber-700 border-amber-200" },
  partially_approved: { label: "Partially Approved", cls: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  fully_approved: { label: "Fully Approved", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
};

function getApprovedCountFromStorage(companyId, payrollMonth) {
  try {
    const ym = payrollMonth.replace("-", "_");
    const raw = localStorage.getItem(`payroll_approved_${companyId}_${ym}`);
    if (!raw) return 0;
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.length : 0;
  } catch {
    return 0;
  }
}

export default function WageSheetCompanies() {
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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const reqSeqRef = useRef(0);

  const fetchWageSheetOverview = useCallback(async () => {
    const seq = ++reqSeqRef.current;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `${apiRoot}/payroll/dashboard/wage-sheet/?payroll_month=${encodeURIComponent(payrollMonth)}`,
        {
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
        }
      );
      if (seq !== reqSeqRef.current) return;
      if (!res.ok) throw new Error("Failed to load wage sheet overview");
      const data = await res.json();
      if (seq !== reqSeqRef.current) return;

      const rows = (Array.isArray(data.table) ? data.table : []).map((row) => {
        const eligible = Number(row.eligible_employees ?? (row.employees_processed + row.pending_employees)) || 0;
        const calculated = Number(row.employees_processed || 0);
        const storedApproved = getApprovedCountFromStorage(row.company_id, payrollMonth);
        const approved =
          row.status === "approved" || row.status === "locked"
            ? calculated
            : Math.min(calculated, storedApproved);

        let derivedStatus = "not_generated";
        if (calculated === 0) {
          derivedStatus = "not_generated";
        } else if (approved >= calculated && calculated > 0) {
          derivedStatus = "fully_approved";
        } else if (approved > 0) {
          derivedStatus = "partially_approved";
        } else if (eligible > 0 && calculated < eligible) {
          derivedStatus = "partially_calculated";
        } else {
          derivedStatus = "pending_approval";
        }

        const approvalPct = calculated > 0 ? Math.round((approved / calculated) * 1000) / 10 : 0;
        return {
          ...row,
          eligible,
          calculated,
          approved,
          approvalPct,
          derivedStatus,
        };
      });

      setCompanies(rows);
    } catch (err) {
      if (seq === reqSeqRef.current) setError(err.message);
    } finally {
      if (seq === reqSeqRef.current) setLoading(false);
    }
  }, [apiRoot, payrollMonth, token]);

  useEffect(() => {
    fetchWageSheetOverview();
  }, [fetchWageSheetOverview]);

  const filteredCompanies = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return companies.filter((c) => {
      if (statusFilter !== "all" && c.derivedStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        String(c.company_name || "").toLowerCase().includes(q) ||
        String(c.address || "").toLowerCase().includes(q)
      );
    });
  }, [companies, searchQuery, statusFilter]);

  const kpis = useMemo(() => {
    const active = companies.length;
    const generated = companies.filter((c) => c.calculated > 0).length;
    const approved = companies.filter((c) => c.derivedStatus === "fully_approved").length;
    const pending = Math.max(0, active - approved);
    return { active, generated, approved, pending };
  }, [companies]);

  const kpiCards = [
    { label: "Active Companies", value: kpis.active, icon: Building, tone: "navy" },
    { label: "Wage Sheets Generated", value: kpis.generated, icon: FileSpreadsheet, tone: "blue" },
    { label: "Approved Wage Sheets", value: kpis.approved, icon: CheckCircle2, tone: "green" },
    { label: "Pending Wage Sheets", value: kpis.pending, icon: Clock, tone: kpis.pending > 0 ? "amber" : "green" },
  ];

  return (
    <Base title="Wage Sheet">
      <div className="space-y-5">
        {/* Filter Bar */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Company Wage Sheets</h2>
            <p className="text-xs text-slate-500">
              Select a company to review calculated wage sheets, approvals, and Excel exports.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search company..."
                className="pl-8 pr-3 py-1.5 border border-slate-300 rounded-lg bg-white outline-none focus:border-blue-500 w-44 sm:w-52"
              />
            </div>

            <input
              type="month"
              value={payrollMonth}
              onChange={(e) => setPayrollMonth(e.target.value)}
              className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-medium text-slate-700 outline-none"
              aria-label="Payroll Period"
            />

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-medium text-slate-700 outline-none"
              aria-label="Wage Sheet Status"
            >
              <option value="all">All Status</option>
              <option value="not_generated">Not Generated</option>
              <option value="partially_calculated">Partially Calculated</option>
              <option value="pending_approval">Pending Approval</option>
              <option value="partially_approved">Partially Approved</option>
              <option value="fully_approved">Fully Approved</option>
            </select>

            <button
              type="button"
              onClick={fetchWageSheetOverview}
              disabled={loading}
              className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer disabled:opacity-50"
              title="Refresh"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin text-blue-600" : ""}`} />
            </button>
          </div>
        </div>

        {/* 4 Compact Overview KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {kpiCards.map((k) => {
            const Icon = k.icon;
            const isNavy = k.tone === "navy";
            return (
              <div
                key={k.label}
                className={`rounded-xl p-3.5 border shadow-xs flex items-center justify-between gap-2 ${
                  isNavy
                    ? "bg-slate-900 border-slate-800 text-white"
                    : "bg-white border-slate-200 text-slate-900"
                }`}
              >
                <div className="min-w-0">
                  <div className={`text-[11px] font-semibold truncate ${isNavy ? "text-slate-300" : "text-slate-500"}`}>
                    {k.label}
                  </div>
                  <div className="text-lg sm:text-xl font-extrabold mt-0.5 truncate">{k.value}</div>
                </div>
                <div
                  className={`p-2 rounded-lg shrink-0 ${
                    isNavy
                      ? "bg-slate-800 text-blue-400"
                      : k.tone === "green"
                      ? "bg-emerald-50 text-emerald-600"
                      : k.tone === "amber"
                      ? "bg-amber-50 text-amber-600"
                      : "bg-blue-50 text-blue-600"
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </div>
              </div>
            );
          })}
        </div>

        {/* Company Cards */}
        {loading ? (
          <div className="flex justify-center p-8">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
          </div>
        ) : error ? (
          <div className="text-red-600 p-4 bg-red-50 border border-red-200 rounded-xl text-xs">
            Error: {error}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-5">
            {filteredCompanies.map((company) => {
              const badge = STATUS_META[company.derivedStatus] || STATUS_META.not_generated;
              const targetUrl = `/wage-sheet/company/${company.company_id}?month=${encodeURIComponent(payrollMonth)}`;

              return (
                <div
                  key={company.company_id}
                  onClick={() => navigate(targetUrl)}
                  className="bg-white rounded-xl shadow-xs border border-slate-200 p-4 cursor-pointer hover:shadow-md hover:border-blue-300 transition-all duration-200 flex flex-col justify-between gap-3 group"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2 mb-3">
                      <div className="p-2.5 bg-blue-50 text-blue-600 rounded-lg group-hover:bg-blue-600 group-hover:text-white transition-colors duration-200 shrink-0">
                        <Building className="w-5 h-5" />
                      </div>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border uppercase text-right ${badge.cls}`}>
                        {badge.label}
                      </span>
                    </div>

                    <h3 className="text-base font-bold text-slate-800 group-hover:text-blue-600 transition-colors truncate">
                      {company.company_name}
                    </h3>
                    <p className="text-xs text-slate-500 line-clamp-1 mt-0.5">
                      {company.address || "No location provided"}
                    </p>
                  </div>

                  <div className="space-y-2 pt-2 border-t border-slate-100 text-xs">
                    <div className="grid grid-cols-3 gap-1 text-center bg-slate-50 rounded-lg p-2">
                      <div>
                        <div className="text-[10px] text-slate-500">Applicable</div>
                        <div className="font-bold text-slate-800">{company.eligible}</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-500">Calculated</div>
                        <div className="font-bold text-blue-700">{company.calculated}</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-500">Approved</div>
                        <div className="font-bold text-emerald-700">{company.approved}</div>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] font-medium">
                        <span className="text-slate-600">Approval Progress</span>
                        <span className="font-bold text-slate-800">{company.approvalPct}%</span>
                      </div>
                      <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            company.approvalPct >= 100 ? "bg-emerald-600" : "bg-blue-600"
                          }`}
                          style={{ width: `${Math.min(100, company.approvalPct)}%` }}
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-end pt-1 text-[11px]">
                      <span className="inline-flex items-center gap-1 font-bold text-blue-600 group-hover:text-blue-700">
                        <span>View Wage Sheet</span>
                        <ArrowRight className="w-3 h-3" />
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}

            {filteredCompanies.length === 0 && (
              <div className="col-span-full p-8 text-center bg-slate-50 rounded-xl border border-dashed border-slate-300">
                <p className="text-sm text-slate-500">No matching companies found.</p>
              </div>
            )}
          </div>
        )}
      </div>
    </Base>
  );
}
