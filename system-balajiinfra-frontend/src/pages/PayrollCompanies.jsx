import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import Base from "../components/Base";
import {
  Building,
  CreditCard,
  CheckCircle2,
  Clock,
  Search,
  RefreshCw,
  ArrowRight,
  IndianRupee,
  Wallet,
} from "lucide-react";

const STATUS_META = {
  not_generated: { label: "Not Generated", cls: "bg-slate-100 text-slate-600 border-slate-200" },
  pending_approval: { label: "Pending Approval", cls: "bg-amber-50 text-amber-700 border-amber-200" },
  partially_approved: { label: "Partially Approved", cls: "bg-blue-50 text-blue-700 border-blue-200" },
  approved: { label: "Approved", cls: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  awaiting_payment: { label: "Awaiting Payment", cls: "bg-amber-50 text-amber-700 border-amber-200" },
  payment_initiated: { label: "Payment Initiated", cls: "bg-blue-50 text-blue-700 border-blue-200" },
  partially_paid: { label: "Partially Paid", cls: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  paid: { label: "Paid", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
};

function formatINR(val) {
  const num = Number(val || 0);
  if (!Number.isFinite(num)) return "₹0.00";
  return `₹${num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export default function PayrollCompanies() {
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
  const [companies, setCompanies] = useState([]);
  const [kpis, setKpis] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const reqSeqRef = useRef(0);

  const fetchOverview = useCallback(async () => {
    const seq = ++reqSeqRef.current;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `${apiRoot}/payroll/payrolls/overview/?payroll_month=${encodeURIComponent(payrollMonth)}`,
        {
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
        }
      );
      if (seq !== reqSeqRef.current) return;
      if (!res.ok) throw new Error("Failed to load payroll overview");
      const data = await res.json();
      if (seq !== reqSeqRef.current) return;

      setKpis(data.kpis || null);
      setCompanies(Array.isArray(data.companies) ? data.companies : []);
    } catch (err) {
      if (seq === reqSeqRef.current) setError(err.message || "Unable to fetch payroll data");
    } finally {
      if (seq === reqSeqRef.current) setLoading(false);
    }
  }, [apiRoot, payrollMonth, token]);

  useEffect(() => {
    fetchOverview();
  }, [fetchOverview]);

  const filteredCompanies = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return companies;
    return companies.filter(
      (c) =>
        (c.company_name || "").toLowerCase().includes(q) ||
        (c.location || "").toLowerCase().includes(q)
    );
  }, [companies, searchQuery]);

  return (
    <Base title="Payroll">
      <div className="space-y-4">
        {/* Header & Filters */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h1 className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
              <CreditCard className="w-5 h-5 text-blue-600 shrink-0" />
              <span>Salary Payroll — Select Company</span>
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Select a company to approve payroll, export bank NEFT sheets, and confirm salary payments.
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
            <button
              type="button"
              onClick={fetchOverview}
              className="p-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600 cursor-pointer"
              title="Refresh"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-blue-600" : ""}`} />
            </button>
          </div>
        </div>

        {/* 4 Overview KPIs */}
        <div className="grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-slate-500">
              <span>Active Companies</span>
              <Building className="w-4 h-4 text-blue-600" />
            </div>
            <div className="text-xl font-bold text-slate-900 mt-1.5">
              {loading ? "…" : kpis ? kpis.active_companies : "—"}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-slate-500">
              <span>Generated Payroll</span>
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-xl font-bold text-emerald-700 mt-1.5">
              {loading ? "…" : kpis ? kpis.companies_with_payroll : "—"}
            </div>
          </div>

          <div className="bg-slate-900 text-white rounded-xl border border-slate-900 p-3.5 shadow-sm">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-slate-300">
              <span>Approved Net Payable</span>
              <Wallet className="w-4 h-4 text-emerald-300" />
            </div>
            <div className="text-xl font-bold text-white mt-1.5 break-all">
              {loading ? "…" : kpis ? formatINR(kpis.approved_net_payable) : "—"}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-slate-500">
              <span>Outstanding Payments</span>
              <Clock className="w-4 h-4 text-amber-600" />
            </div>
            <div className="text-xl font-bold text-amber-700 mt-1.5 break-all">
              {loading ? "…" : kpis ? formatINR(kpis.outstanding_payments) : "—"}
            </div>
          </div>
        </div>

        {error && (
          <div className="bg-rose-50 border border-rose-200 text-rose-700 px-4 py-3 rounded-xl text-xs font-medium flex items-center justify-between">
            <span>{error}</span>
            <button
              type="button"
              onClick={fetchOverview}
              className="px-3 py-1 rounded bg-rose-600 text-white font-semibold cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {/* Company Cards */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="bg-white rounded-xl border border-slate-200 p-5 h-48 animate-pulse" />
            ))}
          </div>
        ) : filteredCompanies.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-xs text-slate-500">
            No companies found.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredCompanies.map((c) => {
              const meta = STATUS_META[c.status] || STATUS_META.not_generated;
              return (
                <div
                  key={c.company_id}
                  onClick={() => navigate(`/payroll/${c.company_id}?month=${encodeURIComponent(payrollMonth)}`)}
                  className="bg-white rounded-xl border border-slate-200 shadow-2xs hover:shadow-md hover:border-blue-300 transition-all p-4 flex flex-col justify-between gap-3.5 cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="text-sm font-bold text-slate-900 truncate">{c.company_name}</h2>
                      <p className="text-xs text-slate-500 truncate mt-0.5">
                        {c.location || "Location not specified"}
                      </p>
                    </div>
                    <span className={`px-2 py-0.5 text-[10px] font-semibold rounded border shrink-0 ${meta.cls}`}>
                      {meta.label}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 bg-slate-50 rounded-lg p-2.5 border border-slate-100 text-center">
                    <div>
                      <div className="text-[10px] text-slate-500 font-semibold">Payroll Emps</div>
                      <div className="text-xs font-bold text-slate-900 mt-0.5">{c.payroll_employees}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500 font-semibold">Approved</div>
                      <div className="text-xs font-bold text-indigo-700 mt-0.5">{c.approved_employees}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500 font-semibold">Paid</div>
                      <div className="text-xs font-bold text-emerald-700 mt-0.5">{c.confirmed_payments}</div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                    <div>
                      <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                        Approved Net / Outstanding
                      </div>
                      <div className="text-xs font-bold text-slate-900 mt-0.5">
                        {formatINR(c.net_payable)}{" "}
                        <span className="text-amber-700 font-semibold">
                          (Due: {formatINR(c.outstanding_amount)})
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        navigate(`/payroll/${c.company_id}?month=${encodeURIComponent(payrollMonth)}`);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-blue-700 text-white text-xs font-semibold transition-colors cursor-pointer shrink-0"
                    >
                      <span>View Payroll</span>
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
