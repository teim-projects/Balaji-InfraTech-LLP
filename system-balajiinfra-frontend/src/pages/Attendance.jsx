import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import Base from "../components/Base";
import { useNavigate } from "react-router-dom";
import {
  Building,
  Users,
  CalendarCheck,
  Clock,
  CheckCircle2,
  Search,
  RefreshCw,
  ArrowRight,
} from "lucide-react";

const STATUS_BADGE = {
  not_started: { label: "Not Started", cls: "bg-slate-100 text-slate-600 border-slate-200" },
  draft: { label: "Draft", cls: "bg-amber-50 text-amber-700 border-amber-200" },
  submitted: { label: "Submitted", cls: "bg-blue-50 text-blue-700 border-blue-200" },
  approved: { label: "Approved", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  locked: { label: "Locked", cls: "bg-slate-900 text-white border-slate-800" },
};

export default function AttendancePage() {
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

  const [kpis, setKpis] = useState(null);
  const [companyRows, setCompanyRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const reqSeqRef = useRef(0);

  const fetchAttendanceOverview = useCallback(async () => {
    const seq = ++reqSeqRef.current;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `${apiRoot}/payroll/dashboard/attendance/?payroll_month=${encodeURIComponent(payrollMonth)}`,
        {
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
        }
      );
      if (seq !== reqSeqRef.current) return;
      if (!res.ok) throw new Error("Failed to fetch attendance summary");
      const data = await res.json();
      if (seq !== reqSeqRef.current) return;

      setKpis(data.kpis || {});
      setCompanyRows(Array.isArray(data.table) ? data.table : []);
    } catch (err) {
      if (seq === reqSeqRef.current) setError(err.message);
    } finally {
      if (seq === reqSeqRef.current) setLoading(false);
    }
  }, [apiRoot, payrollMonth, token]);

  useEffect(() => {
    fetchAttendanceOverview();
  }, [fetchAttendanceOverview]);

  const filteredCompanies = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return companyRows.filter((c) => {
      if (statusFilter !== "all" && c.approval_status !== statusFilter) return false;
      if (!q) return true;
      return (
        String(c.company_name || "").toLowerCase().includes(q) ||
        String(c.address || "").toLowerCase().includes(q)
      );
    });
  }, [companyRows, searchQuery, statusFilter]);

  const kpiCards = [
    {
      label: "Total Eligible Employees",
      value: kpis?.eligible_employees ?? 0,
      icon: Users,
      tone: "navy",
    },
    {
      label: "Attendance Recorded",
      value: kpis?.recorded_employees ?? 0,
      icon: CalendarCheck,
      tone: "blue",
    },
    {
      label: "Pending Attendance",
      value: kpis?.missing_attendance ?? 0,
      icon: Clock,
      tone: (kpis?.missing_attendance ?? 0) > 0 ? "amber" : "green",
    },
    {
      label: "Attendance Completion",
      value: `${kpis?.attendance_completion_pct ?? 0}%`,
      icon: CheckCircle2,
      tone: "green",
    },
  ];

  return (
    <Base title="Attendance & Deduction">
      <div className="space-y-5">
        {/* Filter Bar */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Company Attendance Overview</h2>
            <p className="text-xs text-slate-500">
              Select a company to manage monthly attendance, Excel imports, and deductions.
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
              aria-label="Payroll Month"
            />

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-medium text-slate-700 outline-none"
              aria-label="Attendance Status"
            >
              <option value="all">All Status</option>
              <option value="not_started">Not Started</option>
              <option value="draft">Draft</option>
              <option value="submitted">Submitted</option>
              <option value="approved">Approved</option>
              <option value="locked">Locked</option>
            </select>

            <button
              type="button"
              onClick={fetchAttendanceOverview}
              disabled={loading}
              className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer disabled:opacity-50"
              title="Refresh"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin text-blue-600" : ""}`} />
            </button>
          </div>
        </div>

        {/* Compact KPI Section */}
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
              const badge = STATUS_BADGE[company.approval_status] || STATUS_BADGE.not_started;
              const pct = Math.min(100, Math.max(0, Number(company.completion_pct || 0)));
              const targetUrl = `/attendance/company/${company.company_id}?month=${encodeURIComponent(payrollMonth)}`;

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
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border uppercase ${badge.cls}`}>
                        {badge.label}
                      </span>
                    </div>

                    <h3 className="text-base font-bold text-slate-800 group-hover:text-blue-600 transition-colors truncate">
                      {company.company_name}
                    </h3>
                    <p className="text-xs text-slate-500 line-clamp-1 mt-0.5">
                      {company.address || "No address provided"}
                    </p>
                  </div>

                  {/* Metrics */}
                  <div className="space-y-2 pt-2 border-t border-slate-100 text-xs">
                    <div className="grid grid-cols-3 gap-1 text-center bg-slate-50 rounded-lg p-2">
                      <div>
                        <div className="text-[10px] text-slate-500">Eligible</div>
                        <div className="font-bold text-slate-800">{company.eligible_employees}</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-500">Recorded</div>
                        <div className="font-bold text-blue-700">{company.recorded_employees}</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-500">Pending</div>
                        <div className="font-bold text-amber-700">{company.missing_attendance}</div>
                      </div>
                    </div>

                    {/* Completion Progress Bar */}
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] font-medium">
                        <span className="text-slate-600">Completion</span>
                        <span className="font-bold text-slate-800">{pct}%</span>
                      </div>
                      <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            pct >= 100 ? "bg-emerald-600" : "bg-blue-600"
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-1 text-[11px]">
                      <span className="text-slate-500">
                        OT Hours: <strong className="text-slate-800">{company.total_ot_hours ?? 0}</strong>
                      </span>
                      <span className="inline-flex items-center gap-1 font-bold text-blue-600 group-hover:text-blue-700">
                        <span>Manage Attendance</span>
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
