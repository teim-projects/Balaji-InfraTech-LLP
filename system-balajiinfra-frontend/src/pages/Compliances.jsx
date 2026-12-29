import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import Base from "../components/Base";
import Swal from "sweetalert2";
import {
  ArrowLeft,
  ShieldCheck,
  RefreshCw,
  Download,
  FileSpreadsheet,
  FileText,
  Users,
  AlertTriangle,
  AlertCircle,
  CheckCircle2,
  Search,
  ChevronDown,
  ChevronUp,
  IndianRupee,
  Wallet,
  Building2,
  Unlock,
  Send,
  CreditCard,
} from "lucide-react";
import ResponsiveTabNav from "../components/common/ResponsiveTabNav";
import ResponsiveActionBar from "../components/common/ResponsiveActionBar";

const STATUS_META = {
  not_generated: { label: "Not Generated", cls: "bg-slate-100 text-slate-600 border-slate-200" },
  draft: { label: "Draft", cls: "bg-blue-50 text-blue-700 border-blue-200" },
  validation_required: { label: "Validation Required", cls: "bg-rose-50 text-rose-700 border-rose-200" },
  ready_for_filing: { label: "Ready for Filing", cls: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  filed: { label: "Filed", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  payment_pending: { label: "Payment Pending", cls: "bg-amber-50 text-amber-700 border-amber-200" },
  paid: { label: "Paid", cls: "bg-emerald-100 text-emerald-800 border-emerald-300" },
};

const COMPLIANCE_TABS = [
  { id: "all", label: "All Compliances" },
  { id: "epfo", label: "EPFO / PF Return" },
  { id: "esic", label: "ESIC Return" },
  { id: "pt_lwf", label: "PT & LWF" },
];

function formatINR(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return "—";
  return `₹${num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export default function CompliancesPage() {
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
  const [activeTab, setActiveTab] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [missingOnly, setMissingOnly] = useState(false);

  const [company, setCompany] = useState(null);
  const [template, setTemplate] = useState(null);
  const [batch, setBatch] = useState(null);
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [expandedCards, setExpandedCards] = useState({});

  const fetchComplianceDetail = useCallback(async () => {
    if (!routeCompanyId) return;
    setLoading(true);
    try {
      const res = await fetch(
        `${apiRoot}/payroll/compliances/company-detail/?company=${encodeURIComponent(
          routeCompanyId
        )}&payroll_month=${encodeURIComponent(payrollMonth)}`,
        {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        }
      );
      if (!res.ok) throw new Error("Failed to load compliance records");
      const data = await res.json();
      setCompany(data.company);
      setTemplate(data.template);
      setBatch(data.batch);
      setRecords(Array.isArray(data.records) ? data.records : []);
    } catch (err) {
      Swal.fire("Error", err.message || "Unable to fetch compliance data", "error");
    } finally {
      setLoading(false);
    }
  }, [apiRoot, routeCompanyId, payrollMonth, token]);

  useEffect(() => {
    if (!routeCompanyId) {
      navigate("/compliances", { replace: true });
      return;
    }
    fetchComplianceDetail();
  }, [routeCompanyId, navigate, fetchComplianceDetail]);

  const handleSync = async () => {
    setSyncing(true);
    try {
      const res = await fetch(`${apiRoot}/payroll/compliances/sync/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ company: routeCompanyId, payroll_month: payrollMonth }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Synchronization failed");
      await fetchComplianceDetail();
      Swal.fire({
        icon: "success",
        title: "Synchronized with Wage Sheet",
        text: "Compliance records have been updated from authoritative Wage Sheet calculations.",
        timer: 1800,
        showConfirmButton: false,
      });
    } catch (err) {
      Swal.fire("Sync Error", err.message || "Failed to synchronize", "error");
    } finally {
      setSyncing(false);
    }
  };

  const handleTransition = async (targetStatus) => {
    let reference = "";
    let note = "";

    if (targetStatus === "filed") {
      const { value, isConfirmed } = await Swal.fire({
        title: "Mark Return as Filed",
        input: "text",
        inputLabel: "Filing Reference (TRRN / ECR Ack / Challan No.) *",
        inputPlaceholder: "e.g. TRRN1234567890",
        showCancelButton: true,
        inputValidator: (v) => (!v?.trim() ? "Filing reference is required" : undefined),
      });
      if (!isConfirmed) return;
      reference = value.trim();
    } else if (targetStatus === "paid") {
      const { value, isConfirmed } = await Swal.fire({
        title: "Mark Statutory Payment as Paid",
        input: "text",
        inputLabel: "Payment Reference (UTR / Bank Challan No.) *",
        inputPlaceholder: "e.g. UTR987654321",
        showCancelButton: true,
        inputValidator: (v) => (!v?.trim() ? "Payment reference is required" : undefined),
      });
      if (!isConfirmed) return;
      reference = value.trim();
    } else if (targetStatus === "draft") {
      const { value, isConfirmed } = await Swal.fire({
        title: "Authorized Revision",
        input: "text",
        inputLabel: "Reason for reopening filed/paid compliance return *",
        inputPlaceholder: "Enter authorization reason...",
        showCancelButton: true,
        inputValidator: (v) => (!v?.trim() ? "Authorization reason is required" : undefined),
      });
      if (!isConfirmed) return;
      note = value.trim();
    }

    try {
      const res = await fetch(`${apiRoot}/payroll/compliances/transition/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          company: routeCompanyId,
          payroll_month: payrollMonth,
          status: targetStatus,
          reference,
          note,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Status transition failed");
      await fetchComplianceDetail();
      Swal.fire({
        icon: "success",
        title: "Status Updated",
        timer: 1500,
        showConfirmButton: false,
      });
    } catch (err) {
      Swal.fire("Validation Error", err.message || "Could not update status", "error");
    }
  };

  const handleDownloadFile = async (endpoint, filenameFallback) => {
    try {
      const res = await fetch(`${apiRoot}/payroll/compliances/${endpoint}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.detail || "Download failed");
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filenameFallback;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      Swal.fire("Export Error", err.message || "Could not export file", "error");
    }
  };

  const applicableTypes = template?.applicable_types || {
    epfo: true,
    esic: true,
    pt: true,
    lwf: true,
  };
  const hasCalculations = records.length > 0;

  const kpis = useMemo(() => {
    const t = batch?.summary_totals || {};
    const eePfEsic = (Number(t.ee_pf) || 0) + (Number(t.ee_esic) || 0);
    const erPfEsic = (Number(t.er_pf) || 0) + (Number(t.er_esic) || 0);
    const missingTotal = (Number(t.missing_uan_count) || 0) + (Number(t.missing_esic_count) || 0);
    return {
      employeesCovered: Number(t.employees_covered) || 0,
      missingTotal,
      missingUan: Number(t.missing_uan_count) || 0,
      missingEsic: Number(t.missing_esic_count) || 0,
      eePfEsic,
      erPfEsic,
      totalPf: Number(t.total_pf) || 0,
      totalEsic: Number(t.total_esic) || 0,
      totalPt: Number(t.pt) || 0,
      totalLwf: Number(t.total_lwf) || 0,
      totalLiability: Number(t.total_statutory_liability) || 0,
    };
  }, [batch]);

  const activeColumns = useMemo(() => {
    const secs = template?.sections || {};
    if (activeTab === "epfo") return (secs.epfo || []).filter((c) => c.visible !== false);
    if (activeTab === "esic") return (secs.esic || []).filter((c) => c.visible !== false);
    if (activeTab === "pt_lwf") {
      return [...(secs.pt || []), ...(secs.lwf || [])].filter((c) => c.visible !== false);
    }
    return [
      ...(applicableTypes.epfo ? secs.epfo || [] : []),
      ...(applicableTypes.esic ? secs.esic || [] : []),
      ...(applicableTypes.pt ? secs.pt || [] : []),
      ...(applicableTypes.lwf ? secs.lwf || [] : []),
    ].filter((c) => c.visible !== false);
  }, [template, activeTab, applicableTypes]);

  const filteredRecords = useMemo(() => {
    return records.filter((r) => {
      if (missingOnly) {
        const missingUan = r.pf_applicable && !String(r.uan_number || "").trim();
        const missingEsic = r.esic_applicable && !String(r.esic_number || "").trim();
        if (!missingUan && !missingEsic && r.is_valid !== false) return false;
      }
      const q = searchQuery.trim().toLowerCase();
      if (q) {
        const hay = `${r.employee_code || ""} ${r.employee_name || ""} ${r.uan_number || ""} ${
          r.esic_number || ""
        }`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [records, missingOnly, searchQuery]);

  const getCellValue = (rec, col) => {
    const fc = col.field_code;
    const src = rec.source_data || {};
    const raw = src[fc] !== undefined ? src[fc] : rec[fc];
    if (col.data_type === "currency") return formatINR(raw ?? 0);
    if (raw === null || raw === undefined || raw === "") return "—";
    return String(raw);
  };

  const statusMeta = STATUS_META[batch?.status] || STATUS_META.not_generated;
  const exportSection = activeTab === "pt_lwf" ? "pt" : activeTab;

  return (
    <Base title="Compliances">
      <div className="space-y-4">
        {/* Top Toolbar */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => navigate("/compliances")}
              className="p-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer shrink-0"
              title="Back to Compliance Companies"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                  {company?.name || "Company"} — Statutory Compliances
                </h1>
                <span className={`px-2 py-0.5 text-[10px] font-semibold rounded border ${statusMeta.cls}`}>
                  {statusMeta.label}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                Source: Wage Sheet ({batch?.source_status || "not_generated"}) &bull; Ref:{" "}
                {batch?.wagesheet_version_ref || "—"}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="month"
              value={payrollMonth}
              onChange={(e) => setPayrollMonth(e.target.value)}
              className="px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 bg-white outline-none focus:border-blue-500"
            />
            <ResponsiveActionBar
              actions={[
                {
                  id: "sync",
                  label: syncing ? "Syncing..." : "Sync from Wage Sheet",
                  icon: <RefreshCw className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />,
                  primary: true,
                  disabled: syncing || batch?.status === "filed" || batch?.status === "paid",
                  onClick: handleSync,
                  className:
                    "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-40",
                },
                {
                  id: "export_ecr",
                  label: "Download PF ECR (.txt)",
                  icon: <FileText className="w-3.5 h-3.5" />,
                  disabled: !hasCalculations || !applicableTypes.epfo,
                  onClick: () =>
                    handleDownloadFile(
                      `export-ecr/?company=${routeCompanyId}&payroll_month=${payrollMonth}`,
                      `${company?.name || "Company"}_EPFO_ECR_${payrollMonth}.txt`
                    ),
                  className:
                    "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-semibold cursor-pointer disabled:opacity-40",
                },
                {
                  id: "export_xlsx",
                  label: "Download Internal Sheet (.xlsx)",
                  icon: <FileSpreadsheet className="w-3.5 h-3.5" />,
                  disabled: !hasCalculations,
                  onClick: () =>
                    handleDownloadFile(
                      `export-xlsx/?company=${routeCompanyId}&payroll_month=${payrollMonth}&type=${exportSection}`,
                      `${company?.name || "Company"}_${exportSection.toUpperCase()}_Compliance_${payrollMonth}.xlsx`
                    ),
                  className:
                    "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-40",
                },
                {
                  id: "ready",
                  label: "Mark Ready for Filing",
                  icon: <CheckCircle2 className="w-3.5 h-3.5" />,
                  hidden: !["draft", "validation_required"].includes(batch?.status),
                  onClick: () => handleTransition("ready_for_filing"),
                  className:
                    "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer",
                },
                {
                  id: "filed",
                  label: "Mark as Filed",
                  icon: <Send className="w-3.5 h-3.5" />,
                  hidden: batch?.status !== "ready_for_filing",
                  onClick: () => handleTransition("filed"),
                  className:
                    "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer",
                },
                {
                  id: "paid",
                  label: "Mark as Paid",
                  icon: <CreditCard className="w-3.5 h-3.5" />,
                  hidden: !["filed", "payment_pending"].includes(batch?.status),
                  onClick: () => handleTransition("paid"),
                  className:
                    "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-semibold cursor-pointer",
                },
                {
                  id: "reopen",
                  label: "Authorized Revision",
                  icon: <Unlock className="w-3.5 h-3.5" />,
                  hidden: !["filed", "paid"].includes(batch?.status),
                  onClick: () => handleTransition("draft"),
                  className:
                    "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold cursor-pointer",
                },
              ]}
            />
          </div>
        </div>

        {/* Sync Warning / Validation Alerts */}
        {batch?.needs_sync && (
          <div className="bg-amber-50 border border-amber-300 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-900">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                <strong>Synchronization Required:</strong> The source Attendance / Wage Sheet was reopened or revised.
                Sync compliance records before filing.
              </span>
            </div>
            <button
              type="button"
              onClick={handleSync}
              className="px-3 py-1 rounded-md bg-amber-600 text-white font-semibold hover:bg-amber-700 shrink-0 cursor-pointer"
            >
              Sync Now
            </button>
          </div>
        )}

        {batch?.validation_errors?.length > 0 && (
          <div className="bg-rose-50 border border-rose-200 rounded-xl px-4 py-3 text-xs text-rose-800 space-y-1">
            <div className="font-bold flex items-center gap-1.5">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>Validation Warnings ({batch.validation_errors.length})</span>
            </div>
            <ul className="list-disc pl-5 space-y-0.5 max-h-24 overflow-y-auto">
              {batch.validation_errors.slice(0, 6).map((err, i) => (
                <li key={i}>{err}</li>
              ))}
            </ul>
          </div>
        )}

        {/* 9 Compliance KPI Cards */}
        <div className="grid grid-cols-1 min-[420px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
          <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-2xs">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-slate-500">
              <span>Employees Covered</span>
              <Users className="w-4 h-4 text-blue-600" />
            </div>
            <div className="text-lg font-bold text-slate-900 mt-1">{kpis.employeesCovered}</div>
          </div>

          <button
            type="button"
            onClick={() => setMissingOnly((m) => !m)}
            className={`text-left bg-white rounded-xl border p-3 shadow-2xs transition-all cursor-pointer ${
              missingOnly ? "border-rose-500 ring-2 ring-rose-500/15" : "border-slate-200 hover:border-rose-300"
            }`}
          >
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-slate-500">
              <span>Missing UAN / ESIC</span>
              <AlertTriangle className="w-4 h-4 text-amber-600" />
            </div>
            <div className={`text-lg font-bold mt-1 ${kpis.missingTotal > 0 ? "text-rose-600" : "text-slate-900"}`}>
              {kpis.missingTotal}
            </div>
            <div className="text-[10px] text-slate-500">
              UAN: {kpis.missingUan} • ESIC: {kpis.missingEsic}
            </div>
          </button>

          <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-2xs">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-slate-500">
              <span>Employee PF &amp; ESIC</span>
              <IndianRupee className="w-4 h-4 text-blue-600" />
            </div>
            <div className="text-lg font-bold text-slate-900 mt-1">
              {!hasCalculations ? "Not Calculated" : formatINR(kpis.eePfEsic)}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-2xs">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-slate-500">
              <span>Employer PF &amp; ESIC</span>
              <Building2 className="w-4 h-4 text-indigo-600" />
            </div>
            <div className="text-lg font-bold text-indigo-900 mt-1">
              {!hasCalculations ? "Not Calculated" : formatINR(kpis.erPfEsic)}
            </div>
          </div>

          <div className="bg-slate-900 text-white rounded-xl border border-slate-900 p-3 shadow-sm">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-slate-300">
              <span>Total Statutory Liability</span>
              <Wallet className="w-4 h-4 text-emerald-300" />
            </div>
            <div className="text-lg font-bold text-white mt-1">
              {!hasCalculations ? "Not Calculated" : formatINR(kpis.totalLiability)}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-2xs">
            <div className="text-[11px] font-semibold uppercase text-slate-500">Total PF Liability</div>
            <div className="text-base font-bold text-blue-800 mt-1">
              {!applicableTypes.epfo ? "Not Applicable" : !hasCalculations ? "Not Calculated" : formatINR(kpis.totalPf)}
            </div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-2xs">
            <div className="text-[11px] font-semibold uppercase text-slate-500">Total ESIC Liability</div>
            <div className="text-base font-bold text-teal-700 mt-1">
              {!applicableTypes.esic ? "Not Applicable" : !hasCalculations ? "Not Calculated" : formatINR(kpis.totalEsic)}
            </div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-2xs">
            <div className="text-[11px] font-semibold uppercase text-slate-500">Professional Tax</div>
            <div className="text-base font-bold text-violet-700 mt-1">
              {!applicableTypes.pt ? "Not Applicable" : !hasCalculations ? "Not Calculated" : formatINR(kpis.totalPt)}
            </div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-2xs">
            <div className="text-[11px] font-semibold uppercase text-slate-500">Labour Welfare Fund</div>
            <div className="text-base font-bold text-amber-700 mt-1">
              {!applicableTypes.lwf ? "Not Applicable" : !hasCalculations ? "Not Calculated" : formatINR(kpis.totalLwf)}
            </div>
          </div>
        </div>

        {/* Tabs + Search Bar */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="p-3.5 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3 bg-slate-50/50">
            <ResponsiveTabNav
              tabs={COMPLIANCE_TABS}
              activeTab={activeTab}
              onChange={setActiveTab}
              label="Compliance return tabs"
              className="w-full md:w-auto"
            />
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[180px] sm:w-56">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search employee, UAN, ESIC..."
                  className="w-full pl-8 pr-3 py-1.5 border border-slate-300 rounded-lg text-xs outline-none focus:border-blue-500 bg-white"
                />
              </div>
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white">
                <input
                  type="checkbox"
                  checked={missingOnly}
                  onChange={(e) => setMissingOnly(e.target.checked)}
                />
                <span>Missing Docs Only</span>
              </label>
            </div>
          </div>

          {loading ? (
            <div className="py-12 text-center text-xs text-slate-500">Loading compliance records...</div>
          ) : filteredRecords.length === 0 ? (
            <div className="py-12 px-4 text-center text-xs text-slate-500 space-y-2">
              <ShieldCheck className="w-10 h-10 mx-auto text-slate-300" />
              <p className="font-semibold text-slate-700">
                No compliance records found for {payrollMonth}.
              </p>
              <p>Ensure attendance &amp; wage sheet records exist for this month, then click Sync from Wage Sheet.</p>
            </div>
          ) : (
            <>
              {/* Mobile Expandable Cards (< md) */}
              <div className="md:hidden divide-y divide-slate-200">
                {filteredRecords.map((r, idx) => {
                  const key = r.id || r.employee_code || idx;
                  const isExpanded = !!expandedCards[key];
                  return (
                    <div key={key} className="p-3.5 space-y-2.5 bg-white">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-mono font-semibold text-slate-500">
                            {r.employee_code} &bull; UAN: {r.uan_number || "Missing"}
                          </div>
                          <div className="text-sm font-bold text-slate-900 truncate mt-0.5">{r.employee_name}</div>
                        </div>
                        {r.is_valid === false ? (
                          <span className="px-2 py-0.5 text-[10px] font-semibold bg-rose-50 text-rose-700 border border-rose-200 rounded">
                            Check Docs
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 rounded">
                            Valid
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-3 gap-2 bg-slate-50 rounded-lg p-2 border border-slate-100 text-center text-xs">
                        <div>
                          <div className="text-[10px] text-slate-400">Gross</div>
                          <div className="font-semibold text-slate-800">{formatINR(r.gross_wages)}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-400">PF (EE+ER)</div>
                          <div className="font-semibold text-blue-800">
                            {formatINR(Number(r.ee_pf || 0) + Number(r.er_pf || 0))}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-400">ESIC (EE+ER)</div>
                          <div className="font-semibold text-teal-700">
                            {formatINR(Number(r.ee_esic || 0) + Number(r.er_esic || 0))}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => setExpandedCards((prev) => ({ ...prev, [key]: !prev[key] }))}
                        className="w-full flex items-center justify-between px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-700"
                      >
                        <span>{isExpanded ? "Hide Breakdown" : `View All Fields (${activeColumns.length})`}</span>
                        {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                      </button>

                      {isExpanded && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                          {activeColumns.map((col, cIdx) => (
                            <div
                              key={`${key}_${col.field_code}_${cIdx}`}
                              className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-slate-50 border border-slate-100 text-xs"
                            >
                              <span className="text-slate-500 truncate">{col.label}</span>
                              <span className="font-semibold text-slate-800 shrink-0">{getCellValue(r, col)}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Desktop Dynamic Table (md+) */}
              <div className="hidden md:block overflow-x-auto max-h-[68vh]">
                <table className="w-full text-left text-xs whitespace-nowrap border-collapse">
                  <thead className="sticky top-0 z-10">
                    <tr className="border-b border-slate-300 text-[10px] uppercase tracking-wider">
                      <th className="py-2.5 px-3 bg-slate-100 text-slate-700 font-bold">#</th>
                      <th className="py-2.5 px-3 bg-slate-100 text-slate-700 font-bold">Status</th>
                      {activeColumns.map((col, idx) => (
                        <th
                          key={`${col.field_code}_${idx}`}
                          style={{ backgroundColor: col.color || "#1e40af", color: "#ffffff" }}
                          className={`py-2.5 px-3 font-bold ${
                            col.align === "right"
                              ? "text-right"
                              : col.align === "center"
                                ? "text-center"
                                : "text-left"
                          }`}
                        >
                          {col.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {filteredRecords.map((r, rIdx) => (
                      <tr key={r.id || rIdx} className="hover:bg-slate-50">
                        <td className="py-2 px-3 text-slate-500">{rIdx + 1}</td>
                        <td className="py-2 px-3">
                          {r.is_valid === false ? (
                            <span
                              title={(r.validation_issues || []).join("; ")}
                              className="px-2 py-0.5 text-[10px] font-semibold bg-rose-50 text-rose-700 border border-rose-200 rounded"
                            >
                              Check Docs
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 rounded">
                              Valid
                            </span>
                          )}
                        </td>
                        {activeColumns.map((col, cIdx) => (
                          <td
                            key={`${r.id || rIdx}_${col.field_code}_${cIdx}`}
                            className={`py-2 px-3 text-slate-700 ${
                              col.align === "right"
                                ? "text-right"
                                : col.align === "center"
                                  ? "text-center"
                                  : "text-left"
                            }`}
                          >
                            {getCellValue(r, col)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
    </Base>
  );
}
