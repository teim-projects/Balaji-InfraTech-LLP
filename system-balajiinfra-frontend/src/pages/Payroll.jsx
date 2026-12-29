import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import Base from "../components/Base";
import Swal from "sweetalert2";
import {
  ArrowLeft,
  CreditCard,
  RefreshCw,
  CheckCircle2,
  Clock,
  Users,
  Wallet,
  IndianRupee,
  Download,
  FileSpreadsheet,
  Search,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  Eye,
  FileText,
  X,
  Building,
} from "lucide-react";
import ResponsiveActionBar from "../components/common/ResponsiveActionBar";
import { downloadSalarySlip, generateSlipDocHTML, saveNeftSalarySlip } from "../utils/salarySlipService";

const BATCH_STATUS_META = {
  not_generated: { label: "Not Generated", cls: "bg-slate-100 text-slate-600 border-slate-200" },
  pending_approval: { label: "Pending Approval", cls: "bg-amber-50 text-amber-700 border-amber-200" },
  partially_approved: { label: "Partially Approved", cls: "bg-blue-50 text-blue-700 border-blue-200" },
  approved: { label: "Approved", cls: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  awaiting_payment: { label: "Awaiting Payment", cls: "bg-amber-50 text-amber-700 border-amber-200" },
  payment_initiated: { label: "Payment Initiated", cls: "bg-blue-50 text-blue-700 border-blue-200" },
  partially_paid: { label: "Partially Paid", cls: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  paid: { label: "Paid", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
};

const PAYMENT_STATUS_META = {
  awaiting_payment: { label: "Awaiting Payment", cls: "bg-amber-50 text-amber-700 border-amber-200" },
  payment_initiated: { label: "Initiated", cls: "bg-blue-50 text-blue-700 border-blue-200" },
  partially_paid: { label: "Partially Paid", cls: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  paid: { label: "Paid", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  payment_failed: { label: "Failed", cls: "bg-rose-50 text-rose-700 border-rose-200" },
};

function formatINR(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return "—";
  return `₹${num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function toSlipRecord(rec) {
  const earn = rec.components_breakdown?.earnings || {};
  const ded = rec.components_breakdown?.deductions || {};
  return {
    ...rec,
    emp_code: rec.employee_code,
    emp_name: rec.employee_name,
    total_paid_days: rec.paid_days,
    ot_hrs: rec.ot_hours,
    basic_earning: earn["Basic"] ?? 0,
    hra_earning: earn["HRA"] ?? 0,
    transport_earning: earn["Transport"] ?? 0,
    cca_earning: earn["Site Allowance / CCA"] ?? 0,
    incentive_earning: earn["Attendance Bonus"] ?? 0,
    bonus_earning: earn["Bonus"] ?? 0,
    leave_earning: earn["Leave Encashment"] ?? 0,
    pf_12: ded["Employee PF"] ?? 0,
    esic_0_75: ded["Employee ESIC"] ?? 0,
    ptax: ded["Professional Tax"] ?? 0,
    lwf_ded: ded["Employee LWF"] ?? 0,
    canteen_ded: ded["Canteen"] ?? 0,
    other_ded_val: ded["Other Deductions"] ?? 0,
    gross_earning: rec.gross_earnings,
    total_deduction: rec.total_deductions,
    net_salary: rec.net_payable,
  };
}

export default function PayrollPage() {
  const { id: routeCompanyId } = useParams();
  const [searchParams] = useSearchParams();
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

  const [payrollMonth, setPayrollMonth] = useState(
    () => searchParams.get("month") || new Date().toISOString().slice(0, 7)
  );
  const [company, setCompany] = useState(null);
  const [payrollConfig, setPayrollConfig] = useState(null);
  const [batch, setBatch] = useState(null);
  const [sourceStatus, setSourceStatus] = useState("not_generated");
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);

  const [filterMode, setFilterMode] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [showSalarySummary, setShowSalarySummary] = useState(false);
  const [expandedCards, setExpandedCards] = useState({});
  const [detailRecord, setDetailRecord] = useState(null);
  const [paymentModalRec, setPaymentModalRec] = useState(null);
  const [payForm, setPayForm] = useState({
    status: "paid",
    amount: "",
    payment_date: new Date().toISOString().slice(0, 10),
    payment_reference: "",
    payment_method: "NEFT",
    note: "",
  });
  const [viewSlip, setViewSlip] = useState(null);

  const fetchDetail = useCallback(async () => {
    if (!routeCompanyId) return;
    setLoading(true);
    try {
      const res = await fetch(
        `${apiRoot}/payroll/payrolls/company-detail/?company=${encodeURIComponent(
          routeCompanyId
        )}&payroll_month=${encodeURIComponent(payrollMonth)}`,
        {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        }
      );
      if (!res.ok) throw new Error("Failed to load payroll data");
      const data = await res.json();
      setCompany(data.company);
      setPayrollConfig(data.payroll_config);
      setSourceStatus(data.source_status || "not_generated");
      setBatch(data.batch);
    } catch (err) {
      Swal.fire("Error", err.message || "Unable to fetch payroll data", "error");
    } finally {
      setLoading(false);
    }
  }, [apiRoot, routeCompanyId, payrollMonth, token]);

  useEffect(() => {
    if (!routeCompanyId) {
      navigate("/payroll", { replace: true });
      return;
    }
    fetchDetail();
  }, [routeCompanyId, navigate, fetchDetail]);

  const records = useMemo(() => batch?.records || [], [batch]);
  const summary = batch?.summary_totals || {};

  const handleSync = async () => {
    setSyncing(true);
    try {
      const res = await fetch(`${apiRoot}/payroll/payrolls/sync/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ company: routeCompanyId, payroll_month: payrollMonth }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Sync failed");
      setBatch(data);
      Swal.fire({
        icon: "success",
        title: "Synchronized with Wage Sheet",
        timer: 1600,
        showConfirmButton: false,
      });
    } catch (err) {
      Swal.fire("Sync Error", err.message || "Could not synchronize", "error");
    } finally {
      setSyncing(false);
    }
  };

  const handleApprove = async (recordIds = [], approveAll = false) => {
    try {
      const res = await fetch(`${apiRoot}/payroll/payrolls/approve/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          company: routeCompanyId,
          payroll_month: payrollMonth,
          record_ids: recordIds,
          approve_all: approveAll,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Approval failed");
      setBatch(data);
    } catch (err) {
      Swal.fire("Error", err.message || "Approval failed", "error");
    }
  };

  const openPaymentModal = (rec) => {
    const remaining = Math.max(0, Number(rec.net_payable || 0) - Number(rec.paid_amount || 0));
    setPaymentModalRec(rec);
    setPayForm({
      status: "paid",
      amount: String(remaining.toFixed(2)),
      payment_date: new Date().toISOString().slice(0, 10),
      payment_reference: rec.payment_reference || "",
      payment_method: (payrollConfig?.enabled_methods || ["NEFT"])[0] || "NEFT",
      note: rec.payment_note || "",
    });
  };

  const handleConfirmPayment = async (e) => {
    e.preventDefault();
    if (!paymentModalRec) return;
    try {
      const res = await fetch(`${apiRoot}/payroll/payrolls/confirm-payment/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          company: routeCompanyId,
          payroll_month: payrollMonth,
          record_id: paymentModalRec.id,
          status: payForm.status,
          amount: payForm.amount ? Number(payForm.amount) : undefined,
          payment_date: payForm.payment_date,
          payment_reference: payForm.payment_reference,
          payment_method: payForm.payment_method,
          note: payForm.note,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Payment confirmation failed");
      setBatch(data);

      // Record in NEFT slip history if slip integration enabled
      if (payrollConfig?.salary_slip_integration !== false && payForm.status === "paid") {
        saveNeftSalarySlip({
          ...toSlipRecord(paymentModalRec),
          companyName: company?.name,
          period: payrollMonth,
          reference: payForm.payment_reference,
          paidAt: payForm.payment_date,
        });
      }

      setPaymentModalRec(null);
      Swal.fire({
        icon: "success",
        title: "Payment Status Updated",
        timer: 1500,
        showConfirmButton: false,
      });
    } catch (err) {
      Swal.fire("Validation Error", err.message || "Payment update failed", "error");
    }
  };

  const handleDownloadExport = async (endpoint, fallbackName) => {
    try {
      const res = await fetch(`${apiRoot}/payroll/payrolls/${endpoint}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || "Export failed");
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fallbackName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      Swal.fire("Export Error", err.message || "Could not export file", "error");
    }
  };

  const filteredRecords = useMemo(() => {
    return records.filter((r) => {
      if (filterMode === "pending_approval" && r.approval_status !== "pending") return false;
      if (filterMode === "approved" && r.approval_status !== "approved") return false;
      if (
        filterMode === "payment_pending" &&
        !(r.approval_status === "approved" && r.payment_status !== "paid")
      ) {
        return false;
      }
      if (filterMode === "paid" && r.payment_status !== "paid") return false;
      if (filterMode === "issues" && !r.has_bank_issue && r.payment_status !== "payment_failed") return false;

      const q = searchQuery.trim().toLowerCase();
      if (q) {
        const hay = `${r.employee_code || ""} ${r.employee_name || ""} ${r.department || ""} ${
          r.designation || ""
        }`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [records, filterMode, searchQuery]);

  // Dynamic deduction summary across all payroll records (no hardcoded rates)
  const deductionBreakdownSummary = useMemo(() => {
    const totalsMap = {};
    records.forEach((r) => {
      const deds = r.components_breakdown?.deductions || {};
      Object.entries(deds).forEach(([label, amt]) => {
        totalsMap[label] = (totalsMap[label] || 0) + (Number(amt) || 0);
      });
    });
    return Object.entries(totalsMap);
  }, [records]);

  const totalEmps = Number(summary.total_employees ?? records.length);
  const approvedEmps = Number(summary.approved_employees ?? 0);
  const pendingEmps = Number(summary.pending_approval ?? 0);
  const paidEmps = Number(summary.payment_confirmed ?? 0);
  const approvalPct = totalEmps > 0 ? Math.round((approvedEmps / totalEmps) * 100) : 0;
  const paymentPct = approvedEmps > 0 ? Math.round((paidEmps / approvedEmps) * 100) : 0;
  const statusMeta = BATCH_STATUS_META[batch?.status] || BATCH_STATUS_META.not_generated;

  return (
    <Base title="Payroll">
      <div className="space-y-4">
        {/* 1. Clean Dedicated Header */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <button
              type="button"
              onClick={() => navigate("/payroll")}
              className="p-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer shrink-0 mt-0.5"
              title="Back to Payroll Companies"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Building className="w-4 h-4 text-blue-600 shrink-0" />
                <h1 className="text-base sm:text-lg font-bold text-slate-900 break-words">
                  {company?.name || "Company"} — Salary Payroll
                </h1>
                <span className={`px-2 py-0.5 text-[10px] font-semibold rounded border ${statusMeta.cls}`}>
                  {statusMeta.label}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Period: <strong>{payrollMonth}</strong> &bull; {totalEmps} company payroll record(s) &bull; Source
                Wage Sheet: <strong>{sourceStatus}</strong>
              </p>
            </div>
          </div>
        </div>

        {/* Sync Warning Banner */}
        {batch?.needs_sync && (
          <div className="bg-amber-50 border border-amber-300 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-900">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                <strong>Sync Required:</strong> Source Attendance / Wage Sheet was revised. Pending records can be
                re-synced without altering approved or paid rows.
              </span>
            </div>
            <button
              type="button"
              onClick={handleSync}
              className="px-3 py-1 rounded-md bg-amber-600 hover:bg-amber-700 text-white font-semibold shrink-0 cursor-pointer"
            >
              Sync Now
            </button>
          </div>
        )}

        {/* 2. Separate Period Filter & Action Toolbar */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="month"
              value={payrollMonth}
              onChange={(e) => setPayrollMonth(e.target.value)}
              className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 bg-white outline-none focus:border-blue-500"
            />
            <button
              type="button"
              onClick={fetchDetail}
              className="p-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600 cursor-pointer"
              title="Refresh"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-blue-600" : ""}`} />
            </button>
          </div>

          <ResponsiveActionBar
            actions={[
              {
                id: "sync",
                label: syncing ? "Syncing..." : "Sync Wage Sheet",
                icon: <RefreshCw className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />,
                onClick: handleSync,
                disabled: syncing,
                className:
                  "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 text-xs font-semibold cursor-pointer",
              },
              {
                id: "approve_all",
                label: approvedEmps === totalEmps && totalEmps > 0 ? `All Approved (${approvedEmps})` : "Approve All",
                icon: <CheckCircle2 className="w-3.5 h-3.5" />,
                primary: true,
                disabled: totalEmps === 0 || approvedEmps === totalEmps,
                onClick: () => handleApprove([], true),
                className:
                  "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-40",
              },
              {
                id: "export_payroll",
                label: "Export Payroll",
                icon: <FileSpreadsheet className="w-3.5 h-3.5" />,
                disabled: totalEmps === 0,
                onClick: () =>
                  handleDownloadExport(
                    `export-payroll/?company=${routeCompanyId}&payroll_month=${payrollMonth}`,
                    `${company?.name || "Company"}_Payroll_${payrollMonth}.xlsx`
                  ),
                className:
                  "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-40",
              },
              {
                id: "export_bank",
                label: "Bank Export",
                icon: <Download className="w-3.5 h-3.5" />,
                disabled: approvedEmps === 0,
                onClick: () =>
                  handleDownloadExport(
                    `export-bank/?company=${routeCompanyId}&payroll_month=${payrollMonth}`,
                    `${company?.name || "Company"}_Bank_NEFT_${payrollMonth}.xlsx`
                  ),
                className:
                  "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-40",
              },
              {
                id: "wage_sheet",
                label: "Wage Sheet",
                icon: <FileText className="w-3.5 h-3.5" />,
                onClick: () => navigate(`/wage-sheet/company/${routeCompanyId}`),
                className:
                  "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold cursor-pointer",
              },
            ]}
          />
        </div>

        {/* 3. Six Primary KPI Cards + Progress Bars + Expandable Salary Summary */}
        <div className="space-y-3">
          <div className="grid grid-cols-1 min-[420px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
            <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-2xs">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-slate-500">
                <span>Total Employees</span>
                <Users className="w-4 h-4 text-blue-600" />
              </div>
              <div className="text-lg font-bold text-slate-900 mt-1">{totalEmps}</div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-2xs">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-slate-500">
                <span>Pending Approval</span>
                <Clock className="w-4 h-4 text-amber-600" />
              </div>
              <div className="text-lg font-bold text-amber-700 mt-1">{pendingEmps}</div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-2xs">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-slate-500">
                <span>Approved</span>
                <CheckCircle2 className="w-4 h-4 text-indigo-600" />
              </div>
              <div className="text-lg font-bold text-indigo-700 mt-1">{approvedEmps}</div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-2xs">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-slate-500">
                <span>Payment Confirmed</span>
                <CreditCard className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="text-lg font-bold text-emerald-700 mt-1">{paidEmps}</div>
            </div>

            <div className="bg-slate-900 text-white rounded-xl border border-slate-900 p-3 shadow-sm">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-slate-300">
                <span>Approved Net Payable</span>
                <Wallet className="w-4 h-4 text-emerald-300" />
              </div>
              <div className="text-lg font-bold text-white mt-1 break-all">
                {totalEmps === 0 ? "—" : formatINR(summary.approved_net_payable)}
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-2xs">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-slate-500">
                <span>Outstanding</span>
                <IndianRupee className="w-4 h-4 text-rose-600" />
              </div>
              <div className="text-lg font-bold text-rose-700 mt-1 break-all">
                {totalEmps === 0 ? "—" : formatINR(summary.outstanding_payment)}
              </div>
            </div>
          </div>

          {/* Compact Approval & Payment Progress + Salary Summary Toggle */}
          <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="space-y-1">
                <div className="flex justify-between font-semibold">
                  <span className="text-slate-600">
                    Approval Progress ({approvedEmps}/{totalEmps})
                  </span>
                  <span className="text-indigo-700">{approvalPct}%</span>
                </div>
                <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div className="h-full bg-indigo-600 rounded-full" style={{ width: `${approvalPct}%` }} />
                </div>
              </div>
              <div className="space-y-1">
                <div className="flex justify-between font-semibold">
                  <span className="text-slate-600">
                    Payment Confirmation ({paidEmps}/{approvedEmps} approved)
                  </span>
                  <span className="text-emerald-700">{paymentPct}%</span>
                </div>
                <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div className="h-full bg-emerald-600 rounded-full" style={{ width: `${paymentPct}%` }} />
                </div>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
              <span className="text-[11px] text-slate-500">
                Financial totals below reflect all calculated company records ({totalEmps}) vs approved payable (
                {approvedEmps}).
              </span>
              <button
                type="button"
                onClick={() => setShowSalarySummary((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
              >
                <span>{showSalarySummary ? "Hide Salary Summary" : "Expand Salary Summary"}</span>
                {showSalarySummary ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
            </div>

            {showSalarySummary && (
              <div className="pt-2 border-t border-slate-100 space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                    <div className="text-[10px] text-slate-500 font-semibold">Total Calculated Gross</div>
                    <div className="font-bold text-slate-900 mt-0.5">{formatINR(summary.total_gross)}</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                    <div className="text-[10px] text-slate-500 font-semibold">Total Deductions</div>
                    <div className="font-bold text-rose-700 mt-0.5">{formatINR(summary.total_deductions)}</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                    <div className="text-[10px] text-slate-500 font-semibold">Total Calculated Net</div>
                    <div className="font-bold text-slate-900 mt-0.5">{formatINR(summary.total_net)}</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-100">
                    <div className="text-[10px] text-emerald-700 font-semibold">Confirmed Paid Amount</div>
                    <div className="font-bold text-emerald-800 mt-0.5">
                      {formatINR(summary.confirmed_paid_amount)}
                    </div>
                  </div>
                </div>

                {deductionBreakdownSummary.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs">
                    {deductionBreakdownSummary.map(([label, amt]) => (
                      <div key={label} className="px-2.5 py-1.5 rounded bg-slate-50 border border-slate-100">
                        <div className="text-[10px] text-slate-500 truncate">{label}</div>
                        <div className="font-semibold text-slate-800">{formatINR(amt)}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* 4. Minimal Payroll Table & Mobile Cards */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="p-3 sm:p-3.5 border-b border-slate-200 bg-slate-50/50 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
            <div className="relative w-full lg:w-72">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search code, name, department..."
                className="w-full pl-8 pr-3 py-1.5 border border-slate-300 rounded-lg bg-white text-xs outline-none focus:border-blue-500"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200 text-xs">
              {[
                { key: "all", label: `All (${records.length})` },
                { key: "pending_approval", label: "Pending Approval" },
                { key: "approved", label: "Approved" },
                { key: "payment_pending", label: "Payment Pending" },
                { key: "paid", label: "Paid" },
                { key: "issues", label: "Payment Issues" },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setFilterMode(tab.key)}
                  className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                    filterMode === tab.key ? "bg-white text-blue-700 shadow-2xs" : "text-slate-600"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="py-12 text-center text-xs text-slate-500">Loading payroll records...</div>
          ) : filteredRecords.length === 0 ? (
            <div className="py-12 px-4 text-center text-xs text-slate-500 space-y-2">
              <CreditCard className="w-10 h-10 mx-auto text-slate-300" />
              <p className="font-semibold text-slate-700">No payroll records match the selected filter.</p>
            </div>
          ) : (
            <>
              {/* Mobile Cards (< md) */}
              <div className="md:hidden divide-y divide-slate-200">
                {filteredRecords.map((r) => {
                  const isApproved = r.approval_status === "approved";
                  const payMeta = PAYMENT_STATUS_META[r.payment_status] || PAYMENT_STATUS_META.awaiting_payment;
                  const isExpanded = !!expandedCards[r.id];
                  return (
                    <div key={r.id} className="p-3.5 space-y-2.5 bg-white">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-mono font-semibold text-slate-500">{r.employee_code}</div>
                          <div className="text-sm font-bold text-slate-900 truncate">{r.employee_name}</div>
                        </div>
                        <div className="flex flex-col items-end gap-1 shrink-0">
                          <span
                            className={`px-2 py-0.5 text-[10px] font-semibold rounded border ${
                              isApproved
                                ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                                : "bg-amber-50 text-amber-700 border-amber-200"
                            }`}
                          >
                            {isApproved ? "Approved" : "Pending Approval"}
                          </span>
                          <span className={`px-2 py-0.5 text-[10px] font-semibold rounded border ${payMeta.cls}`}>
                            {payMeta.label}
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2 bg-slate-50 rounded-lg p-2 border border-slate-100 text-center text-xs">
                        <div>
                          <div className="text-[10px] text-slate-400">Gross</div>
                          <div className="font-semibold text-slate-800">{formatINR(r.gross_earnings)}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-400">Deductions</div>
                          <div className="font-semibold text-rose-700">{formatINR(r.total_deductions)}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-400">Net Payable</div>
                          <div className="font-bold text-emerald-700">{formatINR(r.net_payable)}</div>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {!isApproved && (
                          <button
                            type="button"
                            onClick={() => handleApprove([r.id], false)}
                            className="flex-1 px-2.5 py-1.5 rounded-md bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
                          >
                            Approve
                          </button>
                        )}
                        {isApproved && r.payment_status !== "paid" && (
                          <button
                            type="button"
                            onClick={() => openPaymentModal(r)}
                            className="flex-1 px-2.5 py-1.5 rounded-md bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
                          >
                            Confirm Payment
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setViewSlip(toSlipRecord(r))}
                          className="px-2.5 py-1.5 rounded-md border border-slate-200 bg-white text-slate-700 text-xs font-semibold cursor-pointer"
                        >
                          Slip
                        </button>
                        <button
                          type="button"
                          onClick={() => setExpandedCards((p) => ({ ...p, [r.id]: !p[r.id] }))}
                          className="px-2.5 py-1.5 rounded-md border border-slate-200 bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
                        >
                          {isExpanded ? "Less" : "Details"}
                        </button>
                      </div>

                      {isExpanded && (
                        <div className="pt-2 border-t border-slate-100 grid grid-cols-2 gap-2 text-xs">
                          {Object.entries(r.components_breakdown?.earnings || {}).map(([k, v]) => (
                            <div key={k} className="flex justify-between px-2 py-1 bg-emerald-50/40 rounded">
                              <span className="text-slate-600 truncate">{k}</span>
                              <span className="font-semibold">{formatINR(v)}</span>
                            </div>
                          ))}
                          {Object.entries(r.components_breakdown?.deductions || {}).map(([k, v]) => (
                            <div key={k} className="flex justify-between px-2 py-1 bg-rose-50/40 rounded">
                              <span className="text-slate-600 truncate">{k}</span>
                              <span className="font-semibold">{formatINR(v)}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Minimal Desktop Table (md+) */}
              <div className="hidden md:block overflow-x-auto max-h-[65vh]">
                <table className="w-full text-left text-xs whitespace-nowrap">
                  <thead className="bg-slate-100 border-b border-slate-200 text-[10px] uppercase tracking-wider text-slate-600 sticky top-0 z-10">
                    <tr>
                      <th className="py-2.5 px-3.5">Employee Code</th>
                      <th className="py-2.5 px-3.5">Employee Name</th>
                      <th className="py-2.5 px-3.5 text-right">Gross Earnings</th>
                      <th className="py-2.5 px-3.5 text-right">Total Deductions</th>
                      <th className="py-2.5 px-3.5 text-right">Net Payable</th>
                      <th className="py-2.5 px-3.5 text-center">Approval Status</th>
                      <th className="py-2.5 px-3.5 text-center">Payment Status</th>
                      <th className="py-2.5 px-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredRecords.map((r) => {
                      const isApproved = r.approval_status === "approved";
                      const payMeta = PAYMENT_STATUS_META[r.payment_status] || PAYMENT_STATUS_META.awaiting_payment;
                      return (
                        <tr key={r.id} className="hover:bg-slate-50">
                          <td className="py-2.5 px-3.5 font-mono font-semibold text-slate-700">
                            {r.employee_code}
                            {r.has_bank_issue && (
                              <span
                                title="Missing bank details (Bank/Account/IFSC)"
                                className="ml-1.5 inline-block px-1.5 py-0.5 text-[9px] bg-rose-100 text-rose-700 rounded"
                              >
                                Bank?
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3.5 font-semibold text-slate-900">{r.employee_name}</td>
                          <td className="py-2.5 px-3.5 text-right text-slate-700">{formatINR(r.gross_earnings)}</td>
                          <td className="py-2.5 px-3.5 text-right text-rose-700">{formatINR(r.total_deductions)}</td>
                          <td className="py-2.5 px-3.5 text-right font-bold text-slate-900">
                            {formatINR(r.net_payable)}
                            {Number(r.paid_amount || 0) > 0 && r.payment_status === "partially_paid" && (
                              <div className="text-[10px] font-normal text-indigo-700">
                                Paid: {formatINR(r.paid_amount)}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3.5 text-center">
                            <span
                              className={`px-2 py-0.5 text-[10px] font-semibold rounded border ${
                                isApproved
                                  ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                                  : "bg-amber-50 text-amber-700 border-amber-200"
                              }`}
                            >
                              {isApproved ? "Approved" : "Pending"}
                            </span>
                          </td>
                          <td className="py-2.5 px-3.5 text-center">
                            <span className={`px-2 py-0.5 text-[10px] font-semibold rounded border ${payMeta.cls}`}>
                              {payMeta.label}
                            </span>
                          </td>
                          <td className="py-2.5 px-3.5">
                            <div className="flex items-center justify-end gap-1.5">
                              {!isApproved && (
                                <button
                                  type="button"
                                  onClick={() => handleApprove([r.id], false)}
                                  className="px-2 py-1 rounded bg-indigo-600 hover:bg-indigo-700 text-white font-semibold cursor-pointer"
                                >
                                  Approve
                                </button>
                              )}
                              {isApproved && r.payment_status !== "paid" && (
                                <button
                                  type="button"
                                  onClick={() => openPaymentModal(r)}
                                  className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
                                >
                                  Pay
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setDetailRecord(r)}
                                className="p-1.5 rounded border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
                                title="View Breakdown"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setViewSlip(toSlipRecord(r))}
                                className="p-1.5 rounded border border-slate-200 bg-white hover:bg-slate-50 text-blue-700 cursor-pointer"
                                title="Salary Slip"
                              >
                                <FileText className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Salary Breakdown Details Modal */}
      {detailRecord && (
        <div
          className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-2 sm:p-4"
          onClick={() => setDetailRecord(null)}
        >
          <div
            className="bg-white rounded-xl shadow-xl w-[95vw] sm:w-full max-w-2xl max-h-[90vh] overflow-y-auto p-4 sm:p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {detailRecord.employee_name} ({detailRecord.employee_code})
                </h3>
                <p className="text-xs text-slate-500">
                  Paid Days: {detailRecord.paid_days} &bull; OT Hours: {detailRecord.ot_hours}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailRecord(null)}
                className="p-1 rounded-md text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="space-y-1.5">
                <div className="font-bold text-emerald-800 uppercase text-[11px]">Earnings</div>
                {Object.entries(detailRecord.components_breakdown?.earnings || {}).map(([k, v]) => (
                  <div key={k} className="flex justify-between px-2.5 py-1.5 bg-slate-50 rounded">
                    <span>{k}</span>
                    <span className="font-semibold">{formatINR(v)}</span>
                  </div>
                ))}
              </div>
              <div className="space-y-1.5">
                <div className="font-bold text-rose-800 uppercase text-[11px]">Deductions</div>
                {Object.entries(detailRecord.components_breakdown?.deductions || {}).map(([k, v]) => (
                  <div key={k} className="flex justify-between px-2.5 py-1.5 bg-slate-50 rounded">
                    <span>{k}</span>
                    <span className="font-semibold">{formatINR(v)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Payment Confirmation Modal */}
      {paymentModalRec && (
        <div
          className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-2 sm:p-4"
          onClick={() => setPaymentModalRec(null)}
        >
          <form
            onSubmit={handleConfirmPayment}
            className="bg-white rounded-xl shadow-xl w-[95vw] sm:w-full max-w-md max-h-[90vh] overflow-y-auto p-4 sm:p-5 space-y-3 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
              <h3 className="text-sm font-bold text-slate-900">
                Confirm Salary Payment — {paymentModalRec.employee_name}
              </h3>
              <button
                type="button"
                onClick={() => setPaymentModalRec(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Payment Status</label>
                <select
                  value={payForm.status}
                  onChange={(e) => setPayForm({ ...payForm, status: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
                >
                  <option value="paid">Paid (Full)</option>
                  <option value="partially_paid">Partially Paid</option>
                  <option value="payment_initiated">Payment Initiated</option>
                  <option value="payment_failed">Payment Failed</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Method</label>
                <select
                  value={payForm.payment_method}
                  onChange={(e) => setPayForm({ ...payForm, payment_method: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
                >
                  {(payrollConfig?.enabled_methods || ["NEFT", "RTGS", "IMPS", "Cheque"]).map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Amount (INR)</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={payForm.amount}
                  onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Payment Date</label>
                <input
                  type="date"
                  required
                  value={payForm.payment_date}
                  onChange={(e) => setPayForm({ ...payForm, payment_date: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Transaction Reference / UTR *</label>
              <input
                type="text"
                required={["paid", "partially_paid"].includes(payForm.status)}
                value={payForm.payment_reference}
                onChange={(e) => setPayForm({ ...payForm, payment_reference: e.target.value })}
                placeholder="e.g. UTR123456789"
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Note</label>
              <input
                type="text"
                value={payForm.note}
                onChange={(e) => setPayForm({ ...payForm, note: e.target.value })}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setPaymentModalRec(null)}
                className="px-3 py-1.5 rounded-md border border-slate-300 font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
              >
                Confirm
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Salary Slip Modal */}
      {viewSlip && (
        <div
          className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-2 sm:p-4 backdrop-blur-sm"
          onClick={() => setViewSlip(null)}
        >
          <div
            className="bg-white rounded-xl shadow-2xl max-w-4xl w-full max-h-[92vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-3 border-b border-slate-200 bg-slate-50 sticky top-0 z-10">
              <div className="text-sm font-bold text-slate-900">
                Salary Slip — {viewSlip.emp_name} ({payrollMonth})
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    downloadSalarySlip(viewSlip, company?.name, payrollMonth, company?.address)
                  }
                  className="px-3 py-1.5 text-xs font-semibold bg-slate-900 text-white rounded-md cursor-pointer"
                >
                  Download PDF
                </button>
                <button
                  type="button"
                  onClick={() => setViewSlip(null)}
                  className="p-1.5 rounded-md text-slate-500 hover:bg-slate-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div
              className="p-4 overflow-x-auto"
              dangerouslySetInnerHTML={{
                __html: generateSlipDocHTML(viewSlip, company?.name, payrollMonth, company?.address),
              }}
            />
          </div>
        </div>
      )}
    </Base>
  );
}
