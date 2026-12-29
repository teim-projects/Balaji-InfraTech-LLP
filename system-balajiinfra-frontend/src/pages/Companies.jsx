import React, { useCallback, useEffect, useMemo, useState } from "react";
import Base from "../components/Base";
import TableView from "../components/TableView";
import { MdEdit, MdDelete } from "react-icons/md";
import Swal from "sweetalert2";
import { useNavigate } from "react-router-dom";
import {
  Plus,
  History,
  Eye,
  Download,
  X,
  Building,
  ExternalLink,
  Search,
  Filter,
  Users,
  Briefcase,
  FileSpreadsheet,
  Loader2,
  Calendar,
  CreditCard,
  MapPin,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  UserCheck,
  Trash2,
  LayoutGrid,
  List,
  MoreVertical,
  Power,
  CheckCircle2,
  AlertTriangle,
  Settings,
  ArrowRight,
  RefreshCw,
} from "lucide-react";

const READINESS_META = {
  ready: { label: "Ready", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  pending: { label: "Pending", cls: "bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100" },
  invalid: { label: "Invalid", cls: "bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100" },
  not_applicable: { label: "Not Applicable", cls: "bg-slate-100 text-slate-500 border-slate-200" },
};

const READINESS_ITEMS = [
  { key: "salary_structure", label: "Salary Structure", section: "employee_statutory_formula" },
  { key: "attendance_template", label: "Attendance Template", section: "attendance_template" },
  { key: "wagesheet_template", label: "Wage Sheet Template", section: "wage_sheet_template" },
  { key: "compliance_template", label: "Compliance Template", section: "compliance_template" },
  { key: "billing_config", label: "Billing Config", section: "billing_config" },
  { key: "salary_slip_template", label: "Salary Slip", section: "salary_slip_template" },
];

export default function Companies() {
  const navigate = useNavigate();
  const BASE_API = import.meta.env.VITE_BASE_API_URL ?? "http://127.0.0.1:8000";
  const API_URL = `${BASE_API.replace(/\/$/, "")}/payroll/companies/`;
  
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  // Monthly History modal states
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [selectedHistoryCompany, setSelectedHistoryCompany] = useState(null);
  const [monthlyHistory, setMonthlyHistory] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [downloadingPeriod, setDownloadingPeriod] = useState(null);
  const [deletingPeriod, setDeletingPeriod] = useState(null);

  // Month Sheet Viewer states (opened via "View" on a month)
  const [viewingMonthItem, setViewingMonthItem] = useState(null);
  const [monthWorkers, setMonthWorkers] = useState([]);
  const [loadingMonthWorkers, setLoadingMonthWorkers] = useState(false);
  const [workerSearchQuery, setWorkerSearchQuery] = useState("");
  const [selectedDepartment, setSelectedDepartment] = useState("All");
  const [viewerPage, setViewerPage] = useState(1);
  const VIEWER_PAGE_SIZE = 12;

  // Individual worker detail modal
  const [selectedWorkerDetail, setSelectedWorkerDetail] = useState(null);

  // pagination & directory state
  const [currentPage, setCurrentPage] = useState(1);
  const PAGE_SIZE = 9;
  const [kpis, setKpis] = useState(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [readinessFilter, setReadinessFilter] = useState("all");
  const [viewMode, setViewMode] = useState(
    () => localStorage.getItem("companies_view_mode") || "grid"
  );
  const [openMenuId, setOpenMenuId] = useState(null);

  const handleSetViewMode = (mode) => {
    setViewMode(mode);
    localStorage.setItem("companies_view_mode", mode);
  };

  const handleOpenHistory = useCallback(async (company) => {
    setSelectedHistoryCompany(company);
    setShowHistoryModal(true);
    setLoadingHistory(true);
    setViewingMonthItem(null);
    setSelectedWorkerDetail(null);

    try {
      const token =
        localStorage.getItem("access") ||
        localStorage.getItem("access_token") ||
        localStorage.getItem("token") ||
        "";

      const res = await fetch(`${API_URL}${company.id}/monthly-history/`, {
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });

      if (!res.ok) {
        throw new Error("Failed to load company monthly history");
      }

      const data = await res.json();
      setMonthlyHistory(data.history || []);
    } catch (err) {
      console.error("Monthly History Fetch Error:", err);
      Swal.fire("Error", err.message || "Failed to load monthly history", "error");
      setMonthlyHistory([]);
    } finally {
      setLoadingHistory(false);
    }
  }, [API_URL]);

  const handleViewMonth = useCallback(async (monthItem) => {
    setViewingMonthItem(monthItem);
    setLoadingMonthWorkers(true);
    setWorkerSearchQuery("");
    setSelectedDepartment("All");
    setViewerPage(1);

    try {
      const token =
        localStorage.getItem("access") ||
        localStorage.getItem("access_token") ||
        localStorage.getItem("token") ||
        "";

      const url = `${API_URL}${selectedHistoryCompany.id}/workers/?month=${encodeURIComponent(monthItem.period)}`;
      const res = await fetch(url, {
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });

      if (!res.ok) {
        throw new Error("Failed to load workers for this month");
      }

      const data = await res.json();
      setMonthWorkers(data.workers || []);
    } catch (err) {
      console.error("Worker fetch error:", err);
      Swal.fire("Error", err.message || "Failed to load workers", "error");
      setMonthWorkers([]);
    } finally {
      setLoadingMonthWorkers(false);
    }
  }, [API_URL, selectedHistoryCompany]);

  const handleDownloadMonthMasterRbu = async (monthItem) => {
    if (!selectedHistoryCompany || !monthItem) return;
    try {
      setDownloadingPeriod(monthItem.period);
      const token =
        localStorage.getItem("access") ||
        localStorage.getItem("access_token") ||
        localStorage.getItem("token") ||
        "";

      const url = `${API_URL}${selectedHistoryCompany.id}/export-master-rbu/?month=${encodeURIComponent(monthItem.period)}`;
      const res = await fetch(url, {
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });

      if (!res.ok) {
        throw new Error(`Export failed (${res.status} ${res.statusText})`);
      }

      const blob = await res.blob();
      const downloadUrl = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = downloadUrl;
      const cleanName = (selectedHistoryCompany.name || "Company").replace(/\s+/g, "_");
      const cleanMonth = (monthItem.name || monthItem.period).replace(/\s+/g, "_");
      a.download = `${cleanName}_${cleanMonth}_MASTER_RBU.xlsm`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(downloadUrl);

      Swal.fire({
        icon: "success",
        title: "Master RBU Downloaded",
        text: `Excel sheet for ${selectedHistoryCompany.name} (${monthItem.name}) matching MASTER RBU format downloaded successfully.`,
        timer: 2000,
        showConfirmButton: false,
      });
    } catch (err) {
      console.error("Download Error:", err);
      Swal.fire("Download Failed", err.message || "Failed to export Master RBU file", "error");
    } finally {
      setDownloadingPeriod(null);
    }
  };

  const handleDeleteMonthRecord = useCallback(
    async (monthItem) => {
      if (!selectedHistoryCompany || !monthItem) return;

      const result = await Swal.fire({
        title: "Delete Monthly Record?",
        html: `Are you sure you want to permanently delete all attendance records for <strong>${selectedHistoryCompany.name}</strong> - <strong>${monthItem.name} (${monthItem.period})</strong>?<br/><br/><span style="color:#ef4444;font-size:12px;">This action cannot be undone.</span>`,
        icon: "warning",
        showCancelButton: true,
        confirmButtonColor: "#dc2626",
        cancelButtonColor: "#64748b",
        confirmButtonText: "Yes, delete it!",
        cancelButtonText: "Cancel",
      });

      if (!result.isConfirmed) return;

      try {
        setDeletingPeriod(monthItem.period);
        const token =
          localStorage.getItem("access") ||
          localStorage.getItem("access_token") ||
          localStorage.getItem("token") ||
          "";

        // Try deleting via monthly-history endpoint
        let res = await fetch(
          `${API_URL}${selectedHistoryCompany.id}/monthly-history/?month=${encodeURIComponent(monthItem.period)}`,
          {
            method: "DELETE",
            headers: {
              "Content-Type": "application/json",
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
          }
        );

        // Fallback to attendance-records/delete-all/ if needed
        if (!res.ok) {
          res = await fetch(`${BASE_API.replace(/\/$/, "")}/payroll/attendance-records/delete-all/`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            body: JSON.stringify({
              company: selectedHistoryCompany.id,
              attendance_date: monthItem.period,
            }),
          });
        }

        if (!res.ok) {
          const errorData = await res.json().catch(() => ({}));
          throw new Error(errorData.detail || errorData.message || "Failed to delete monthly record");
        }

        // Remove from current modal history list
        setMonthlyHistory((prev) => prev.filter((item) => item.period !== monthItem.period));

        // If currently viewing details of this deleted month, close the viewer
        if (viewingMonthItem?.period === monthItem.period) {
          setViewingMonthItem(null);
        }

        Swal.fire({
          icon: "success",
          title: "Deleted!",
          text: `Records for ${monthItem.name} (${monthItem.period}) have been deleted.`,
          timer: 2000,
          showConfirmButton: false,
        });
      } catch (err) {
        console.error("Delete month record error:", err);
        Swal.fire("Delete Failed", err.message || "Failed to delete monthly record", "error");
      } finally {
        setDeletingPeriod(null);
      }
    },
    [API_URL, BASE_API, selectedHistoryCompany, viewingMonthItem]
  );

  const uniqueMonthDepartments = useMemo(() => {
    const set = new Set();
    monthWorkers.forEach((w) => {
      if (w.department && String(w.department).trim()) set.add(String(w.department).trim());
    });
    return ["All", ...Array.from(set).sort()];
  }, [monthWorkers]);

  const filteredMonthWorkers = useMemo(() => {
    let list = monthWorkers;
    if (selectedDepartment !== "All") {
      list = list.filter((w) => (w.department || "").toLowerCase() === selectedDepartment.toLowerCase());
    }
    if (workerSearchQuery.trim()) {
      const q = workerSearchQuery.toLowerCase().trim();
      list = list.filter((w) =>
        (w.name || "").toLowerCase().includes(q) ||
        (w.emp_code || "").toLowerCase().includes(q) ||
        (w.department || "").toLowerCase().includes(q) ||
        (w.designation || "").toLowerCase().includes(q) ||
        (w.mobile_no || "").includes(q) ||
        (w.adhar_no || "").includes(q) ||
        (w.account_no || "").includes(q) ||
        (w.bank_name || "").toLowerCase().includes(q)
      );
    }
    return list;
  }, [monthWorkers, selectedDepartment, workerSearchQuery]);

  const totalViewerPages = useMemo(
    () => Math.max(1, Math.ceil(filteredMonthWorkers.length / VIEWER_PAGE_SIZE)),
    [filteredMonthWorkers.length, VIEWER_PAGE_SIZE]
  );

  const paginatedMonthWorkers = useMemo(() => {
    const start = (viewerPage - 1) * VIEWER_PAGE_SIZE;
    return filteredMonthWorkers.slice(start, start + VIEWER_PAGE_SIZE);
  }, [filteredMonthWorkers, viewerPage, VIEWER_PAGE_SIZE]);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token =
        localStorage.getItem("access") ||
        localStorage.getItem("access_token") ||
        localStorage.getItem("token") ||
        "";
      if (!token) throw new Error("No bearer token found.");

      const res = await fetch(`${API_URL}directory/`, {
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
      });

      if (!res.ok) {
        const body = await res.text().catch(() => "");
        throw new Error(`${res.status} ${res.statusText}${body ? " - " + body : ""}`);
      }

      const data = await res.json();
      setKpis(data.kpis || null);
      setRows(Array.isArray(data.companies) ? data.companies : []);
    } catch (err) {
      console.error(err);
      setError(err.message || "Failed to load companies directory");
    } finally {
      setLoading(false);
    }
  }, [API_URL]);

  useEffect(() => {
    fetchData();
    const onRefresh = () => fetchData();
    window.addEventListener("focus", onRefresh);
    window.addEventListener("master-data-changed", onRefresh);
    return () => {
      window.removeEventListener("focus", onRefresh);
      window.removeEventListener("master-data-changed", onRefresh);
    };
  }, [fetchData]);

  useEffect(() => {
    const closeMenu = () => setOpenMenuId(null);
    if (openMenuId !== null) {
      document.addEventListener("click", closeMenu);
      return () => document.removeEventListener("click", closeMenu);
    }
  }, [openMenuId]);

  const handleToggleActive = useCallback(
    async (company) => {
      const nextActive = !company.is_active;
      const result = await Swal.fire({
        title: nextActive ? "Activate Company?" : "Deactivate Company?",
        text: nextActive
          ? `Activate "${company.name}" for active payroll operations?`
          : `Deactivate "${company.name}"? Historical records will be preserved.`,
        icon: "question",
        showCancelButton: true,
        confirmButtonText: nextActive ? "Activate" : "Deactivate",
      });
      if (!result.isConfirmed) return;

      try {
        const token =
          localStorage.getItem("access") ||
          localStorage.getItem("access_token") ||
          localStorage.getItem("token") ||
          "";
        const res = await fetch(`${API_URL}${company.id}/`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ is_active: nextActive }),
        });
        if (!res.ok) throw new Error("Failed to update company status");
        window.dispatchEvent(new Event("master-data-changed"));
        fetchData();
      } catch (err) {
        Swal.fire("Error", err.message || "Could not update status", "error");
      }
    },
    [API_URL, fetchData]
  );

  const handleDelete = useCallback(async (company) => {
    try {
      const result = await Swal.fire({
        title: `Delete "${company.name}"?`,
        text: company.has_dependent_records
          ? "This company has assigned employees or historical records and cannot be permanently deleted."
          : "This action cannot be undone.",
        icon: "warning",
        showCancelButton: true,
        confirmButtonColor: "#d33",
        cancelButtonColor: "#3085d6",
        confirmButtonText: "Delete",
      });

      if (!result.isConfirmed) return;

      const token =
        localStorage.getItem("access") ||
        localStorage.getItem("access_token") ||
        localStorage.getItem("token") ||
        "";

      const res = await fetch(`${API_URL}${company.id}/`, {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.detail || errorData.message || "Failed to delete company");
      }

      Swal.fire("Deleted!", "Company has been deleted.", "success");
      window.dispatchEvent(new Event("master-data-changed"));
      fetchData();
    } catch (err) {
      console.error("Delete Error:", err);
      Swal.fire("Cannot Delete", err.message || "Failed to delete", "error");
    }
  }, [API_URL, fetchData]);

  const filteredCompanies = useMemo(() => {
    return rows.filter((c) => {
      const q = searchQuery.trim().toLowerCase();
      if (q) {
        const hay = `${c.name || ""} ${c.address || ""} ${c.vendor || ""} ${c.gst || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (statusFilter === "active" && !c.is_active) return false;
      if (statusFilter === "inactive" && c.is_active) return false;
      if (readinessFilter !== "all" && c.readiness?.overall !== readinessFilter) return false;
      return true;
    });
  }, [rows, searchQuery, statusFilter, readinessFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredCompanies.length / PAGE_SIZE));
  const pagedCompanies = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return filteredCompanies.slice(start, start + PAGE_SIZE);
  }, [filteredCompanies, currentPage]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, statusFilter, readinessFilter]);

  const renderReadinessPill = (companyId, item, statusVal) => {
    const meta = READINESS_META[statusVal] || READINESS_META.pending;
    if (statusVal === "not_applicable") {
      return (
        <span
          key={item.key}
          className={`px-2 py-0.5 text-[10px] font-semibold rounded border ${meta.cls}`}
        >
          {item.label}: {meta.label}
        </span>
      );
    }
    return (
      <button
        key={item.key}
        type="button"
        onClick={() => navigate(`/companies/view/${companyId}?section=${item.section}`)}
        className={`px-2 py-0.5 text-[10px] font-semibold rounded border cursor-pointer transition-colors ${meta.cls}`}
        title={`Open ${item.label}`}
      >
        {item.label}: {meta.label}
      </button>
    );
  };

  return (
    <Base title="Companies">
      <div className="space-y-4">
        {/* 1. Compact Page Header */}
        <div className="bg-white p-3.5 sm:p-4 rounded-xl border border-slate-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-base sm:text-lg font-bold text-slate-900">Companies</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Manage registered companies, workforce assignments, and template readiness.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={fetchData}
              className="p-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600 cursor-pointer"
              title="Refresh directory"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin text-blue-600" : ""}`} />
            </button>
            <button
              type="button"
              onClick={() => navigate("/companies/register")}
              className="w-full sm:w-auto flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white font-semibold text-xs hover:bg-blue-700 transition-colors shadow-xs whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Company</span>
            </button>
          </div>
        </div>

        {/* Error Banner */}
        {error && (
          <div className="bg-rose-50 border border-rose-200 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-rose-800">
            <span>{error}</span>
            <button
              type="button"
              onClick={fetchData}
              className="px-3 py-1 rounded bg-rose-600 text-white font-semibold cursor-pointer self-start sm:self-auto"
            >
              Retry
            </button>
          </div>
        )}

        {/* 2. Four Responsive KPI Cards */}
        <div className="grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-slate-500">
              <span>Total Companies</span>
              <Building className="w-4 h-4 text-blue-600" />
            </div>
            <div className="text-xl font-bold text-slate-900 mt-1.5">
              {loading ? "…" : kpis ? kpis.total_companies : "—"}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-slate-500">
              <span>Active Companies</span>
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-xl font-bold text-emerald-700 mt-1.5">
              {loading ? "…" : kpis ? kpis.active_companies : "—"}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-slate-500">
              <span>Assigned Employees</span>
              <Users className="w-4 h-4 text-indigo-600" />
            </div>
            <div className="text-xl font-bold text-indigo-900 mt-1.5">
              {loading ? "…" : kpis ? kpis.assigned_employees : "—"}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-slate-500">
              <span>Pending Configurations</span>
              <Settings className="w-4 h-4 text-amber-600" />
            </div>
            <div className="text-xl font-bold text-amber-700 mt-1.5">
              {loading ? "…" : kpis ? kpis.companies_with_pending_configs : "—"}
            </div>
          </div>
        </div>

        {/* 3. Search, Filters & View Toggle */}
        <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 flex-1">
            <div className="relative flex-1 min-w-[200px] sm:max-w-xs">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search name, address, vendor, GST..."
                className="w-full pl-8 pr-3 py-1.5 border border-slate-300 rounded-lg text-xs outline-none focus:border-blue-500"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs font-medium text-slate-700 bg-white outline-none focus:border-blue-500"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active Only</option>
              <option value="inactive">Inactive Only</option>
            </select>

            <select
              value={readinessFilter}
              onChange={(e) => setReadinessFilter(e.target.value)}
              className="px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs font-medium text-slate-700 bg-white outline-none focus:border-blue-500"
            >
              <option value="all">All Readiness</option>
              <option value="ready">Ready</option>
              <option value="pending">Pending Setup</option>
              <option value="invalid">Invalid Config</option>
            </select>
          </div>

          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200 self-start md:self-auto">
            <button
              type="button"
              onClick={() => handleSetViewMode("grid")}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer transition-all ${
                viewMode === "grid"
                  ? "bg-white text-blue-700 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Grid</span>
            </button>
            <button
              type="button"
              onClick={() => handleSetViewMode("list")}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer transition-all ${
                viewMode === "list"
                  ? "bg-white text-blue-700 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>List</span>
            </button>
          </div>
        </div>

        {/* 4. Directory Content (Grid View Default / List View) */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="bg-white rounded-xl border border-slate-200 p-5 h-56 animate-pulse" />
            ))}
          </div>
        ) : pagedCompanies.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-xs text-slate-500">
            No companies match your search or filters.
          </div>
        ) : viewMode === "grid" ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {pagedCompanies.map((c) => {
              const overallMeta = READINESS_META[c.readiness?.overall] || READINESS_META.pending;
              return (
                <div
                  key={c.id}
                  className="bg-white rounded-xl border border-slate-200 shadow-2xs hover:shadow-md hover:border-blue-300 transition-all p-4 flex flex-col justify-between gap-3.5 relative"
                >
                  {/* Card Top */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div className="p-2.5 rounded-xl bg-blue-50 text-blue-600 shrink-0">
                        <Building className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <h2 className="text-sm font-bold text-slate-900 truncate" title={c.name}>
                          {c.name}
                        </h2>
                        <p className="text-xs text-slate-500 truncate mt-0.5" title={c.address || c.vendor}>
                          {c.address || c.vendor || "Location not specified"}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className={`px-2 py-0.5 text-[10px] font-semibold rounded-full border ${
                          c.is_active
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-slate-100 text-slate-500 border-slate-200"
                        }`}
                      >
                        {c.is_active ? "Active" : "Inactive"}
                      </span>

                      <div className="relative" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => setOpenMenuId((prev) => (prev === c.id ? null : c.id))}
                          className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                          title="More actions"
                        >
                          <MoreVertical className="w-4 h-4" />
                        </button>
                        {openMenuId === c.id && (
                          <div className="absolute right-0 mt-1 w-44 rounded-xl border border-slate-200 bg-white shadow-lg py-1 z-30 text-xs">
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuId(null);
                                handleToggleActive(c);
                              }}
                              className="w-full flex items-center gap-2 px-3 py-2 text-left text-slate-700 hover:bg-slate-50 cursor-pointer"
                            >
                              <Power className="w-3.5 h-3.5" />
                              <span>{c.is_active ? "Deactivate" : "Activate"}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuId(null);
                                handleDelete(c);
                              }}
                              className="w-full flex items-center gap-2 px-3 py-2 text-left text-rose-600 hover:bg-rose-50 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete Company</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Assigned Employees + Overall Readiness */}
                  <div className="flex items-center justify-between gap-2 bg-slate-50 rounded-lg px-3 py-2 border border-slate-100">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                      <Users className="w-3.5 h-3.5 text-blue-600" />
                      <span>{c.total_employees ?? 0} Assigned Employees</span>
                    </div>
                    <span className={`px-2 py-0.5 text-[10px] font-semibold rounded border ${overallMeta.cls}`}>
                      {overallMeta.label}
                    </span>
                  </div>

                  {/* Clickable Configuration Readiness Pills */}
                  <div className="flex flex-wrap gap-1.5">
                    {READINESS_ITEMS.map((item) =>
                      renderReadinessPill(c.id, item, c.readiness?.[item.key])
                    )}
                  </div>

                  {/* Actions Footer */}
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => navigate(`/companies/view/${c.id}`)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 hover:bg-blue-700 text-white text-xs font-semibold transition-colors cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>View Company</span>
                    </button>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => navigate(`/companies/edit/${c.id}`)}
                        className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
                        title="Edit Company"
                      >
                        <MdEdit className="w-3.5 h-3.5 text-sky-600" />
                        <span className="sm:hidden">Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenHistory(c)}
                        className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
                        title="Company History & Records"
                      >
                        <History className="w-3.5 h-3.5 text-purple-600" />
                        <span className="sm:hidden">History</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          /* Compact List View */
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left whitespace-nowrap">
                <thead className="bg-slate-100 border-b border-slate-200 text-[10px] uppercase tracking-wider text-slate-600">
                  <tr>
                    <th className="py-2.5 px-3.5">Company Name</th>
                    <th className="py-2.5 px-3.5">Location</th>
                    <th className="py-2.5 px-3.5 text-center">Employees</th>
                    <th className="py-2.5 px-3.5 text-center">Status</th>
                    <th className="py-2.5 px-3.5 text-center">Configuration Readiness</th>
                    <th className="py-2.5 px-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pagedCompanies.map((c) => {
                    const overallMeta = READINESS_META[c.readiness?.overall] || READINESS_META.pending;
                    return (
                      <tr key={c.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-3.5 font-semibold text-slate-900">{c.name}</td>
                        <td className="py-2.5 px-3.5 text-slate-600 max-w-[220px] truncate">
                          {c.address || c.vendor || "—"}
                        </td>
                        <td className="py-2.5 px-3.5 text-center">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 font-bold">
                            <Users className="w-3 h-3" />
                            <span>{c.total_employees ?? 0}</span>
                          </span>
                        </td>
                        <td className="py-2.5 px-3.5 text-center">
                          <span
                            className={`px-2 py-0.5 text-[10px] font-semibold rounded-full border ${
                              c.is_active
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                : "bg-slate-100 text-slate-500 border-slate-200"
                            }`}
                          >
                            {c.is_active ? "Active" : "Inactive"}
                          </span>
                        </td>
                        <td className="py-2.5 px-3.5 text-center">
                          <span className={`px-2 py-0.5 text-[10px] font-semibold rounded border ${overallMeta.cls}`}>
                            {overallMeta.label}
                          </span>
                        </td>
                        <td className="py-2.5 px-3.5">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => navigate(`/companies/view/${c.id}`)}
                              className="px-2.5 py-1 rounded bg-slate-900 hover:bg-blue-700 text-white font-semibold cursor-pointer"
                            >
                              View
                            </button>
                            <button
                              type="button"
                              onClick={() => navigate(`/companies/edit/${c.id}`)}
                              className="p-1.5 rounded bg-sky-50 text-sky-700 hover:bg-sky-100 cursor-pointer"
                              title="Edit"
                            >
                              <MdEdit className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenHistory(c)}
                              className="p-1.5 rounded bg-purple-50 text-purple-700 hover:bg-purple-100 cursor-pointer"
                              title="History"
                            >
                              <History className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleActive(c)}
                              className="p-1.5 rounded bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer"
                              title={c.is_active ? "Deactivate" : "Activate"}
                            >
                              <Power className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(c)}
                              className="p-1.5 rounded bg-rose-50 text-rose-600 hover:bg-rose-100 cursor-pointer"
                              title="Delete"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="bg-white rounded-xl border border-slate-200 px-4 py-2.5 flex items-center justify-between text-xs text-slate-600">
            <span>
              Page {currentPage} of {totalPages} ({filteredCompanies.length} companies)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="px-2.5 py-1 border border-slate-300 rounded disabled:opacity-40 cursor-pointer"
              >
                Prev
              </button>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="px-2.5 py-1 border border-slate-300 rounded disabled:opacity-40 cursor-pointer"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Monthly History Modal: Rows based on Month (e.g. August-Sept) with View & Download Actions */}
      {showHistoryModal && selectedHistoryCompany && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-3 animate-in fade-in duration-200">
          <div className="bg-white rounded-xl shadow-2xl max-w-3xl w-full p-4 border border-slate-100 flex flex-col max-h-[85vh]">
            {/* Header */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-purple-100 text-purple-700 flex items-center justify-center font-bold shadow-xs">
                  <History className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold text-slate-900">
                      Company History & Records
                    </h3>
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-purple-100 text-purple-700">
                      {monthlyHistory.length} {monthlyHistory.length === 1 ? "Record" : "Records"}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Company: <strong className="text-slate-800 text-xs">{selectedHistoryCompany.name}</strong>
                    {selectedHistoryCompany.vendor && (
                      <span className="ml-1 text-slate-500">• Vendor: {selectedHistoryCompany.vendor}</span>
                    )}
                    {selectedHistoryCompany.gst && (
                      <span className="ml-1 text-slate-400">• GST: {selectedHistoryCompany.gst}</span>
                    )}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => navigate(`/attendance/company/${selectedHistoryCompany.id}`)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold bg-blue-50 text-blue-700 hover:bg-blue-100 rounded-md border border-blue-200 transition-colors shadow-2xs cursor-pointer"
                  title="Open Attendance & Deduction Sheet for this company"
                >
                  <Building className="w-3.5 h-3.5" />
                  <span>Attendance Sheet</span>
                  <ExternalLink className="w-3 h-3 ml-0.5 opacity-60" />
                </button>

                <button
                  onClick={() => {
                    setShowHistoryModal(false);
                    setSelectedHistoryCompany(null);
                    setViewingMonthItem(null);
                    setSelectedWorkerDetail(null);
                  }}
                  className="text-slate-400 hover:text-slate-600 p-1 rounded-md hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Monthly History Table */}
            <div className="py-3 overflow-y-auto grow">
              {loadingHistory ? (
                <div className="py-12 text-center text-slate-500">
                  <div className="inline-block animate-spin rounded-full h-7 w-7 border-b-2 border-purple-600 mb-2"></div>
                  <p className="text-xs font-medium">Loading history records...</p>
                </div>
              ) : monthlyHistory.length > 0 ? (
                <div className="border border-slate-200 rounded-lg overflow-hidden shadow-2xs">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                      <tr>
                        <th className="py-2.5 px-3 text-center w-12">#</th>
                        <th className="py-2.5 px-4 font-semibold">Name</th>
                        <th className="py-2.5 px-4">Period</th>
                        <th className="py-2.5 px-4">Total Workers</th>
                        <th className="py-2.5 px-3 text-center">Status</th>
                        <th className="py-2.5 px-4 text-center w-52">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {monthlyHistory.map((item, idx) => (
                        <tr key={item.period || idx} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-3 px-3 text-center font-medium text-slate-400 text-xs">
                            {idx + 1}
                          </td>
                          <td className="py-3 px-4 font-bold text-slate-900 text-xs">
                            <span className="text-purple-900 font-bold bg-purple-50 border border-purple-200 px-2.5 py-1 rounded-md whitespace-nowrap">
                              {item.name}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-slate-600 font-medium">
                            {item.period}
                          </td>
                          <td className="py-3 px-4 font-semibold text-slate-800">
                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                              <Users className="w-3 h-3 text-blue-600" />
                              {item.worker_count} Workers
                            </span>
                          </td>
                          <td className="py-3 px-3 text-center">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                              Master RBU Ready
                            </span>
                          </td>
                          <td className="py-3 px-4 text-center">
                            <div className="flex items-center justify-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleViewMonth(item)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md transition-colors cursor-pointer border border-slate-200 shadow-2xs"
                                title={`View Master RBU Sheet for ${item.name}`}
                              >
                                <Eye className="w-3 h-3 text-slate-600" />
                                <span>View</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDownloadMonthMasterRbu(item)}
                                disabled={downloadingPeriod === item.period}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white rounded-md transition-colors shadow-2xs cursor-pointer"
                                title={`Download Excel Sheet exactly like MASTER RBU for ${item.name}`}
                              >
                                {downloadingPeriod === item.period ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <Download className="w-3 h-3" />
                                )}
                                <span>Download</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteMonthRecord(item)}
                                disabled={deletingPeriod === item.period}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-md transition-colors shadow-2xs cursor-pointer disabled:opacity-50"
                                title={`Delete all attendance records for ${item.name} (${item.period})`}
                              >
                                {deletingPeriod === item.period ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <Trash2 className="w-3 h-3 text-rose-600" />
                                )}
                                <span>Delete</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="py-12 text-center text-slate-500">
                  <div className="w-12 h-12 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center mx-auto mb-2.5 border border-purple-100">
                    <History className="w-6 h-6" />
                  </div>
                  <p className="text-sm font-bold text-slate-800">No Monthly History Records Found</p>
                  <p className="text-[11px] text-slate-500 mt-1 max-w-sm mx-auto">
                    When attendance and workers are recorded under this company, their monthly Master RBU sheets will appear here with View and Download actions.
                  </p>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between pt-3 border-t border-slate-100 shrink-0 text-[11px] text-slate-400">
              <span>View or Download Excel matching <strong>11JUN 2026 NEW MASTER RBU (.xlsm)</strong></span>
              <button
                onClick={() => {
                  setShowHistoryModal(false);
                  setSelectedHistoryCompany(null);
                  setViewingMonthItem(null);
                  setSelectedWorkerDetail(null);
                }}
                className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md text-xs font-semibold transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Master RBU Month Sheet Viewer Modal (Opened by clicking "View" on a month) */}
      {viewingMonthItem && (
        <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/60 backdrop-blur-sm p-3 animate-in fade-in duration-150">
          <div className="bg-white rounded-xl shadow-2xl max-w-6xl w-full p-4 border border-slate-200 flex flex-col max-h-[92vh]">
            {/* Viewer Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-200 shrink-0 gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold">
                  <FileSpreadsheet className="w-5 h-5 text-emerald-700" />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-base font-bold text-slate-900">
                      {selectedHistoryCompany?.name} • <span className="text-purple-700">{viewingMonthItem.name}</span>
                    </h3>
                    <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                      Master RBU Sheet Preview ({filteredMonthWorkers.length} Workers)
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Period: <strong className="text-slate-700">{viewingMonthItem.period}</strong> • Structure matches 11JUN 2026 NEW MASTER RBU format
                  </p>
                </div>
              </div>

              {/* Action Buttons in Viewer Header */}
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleDownloadMonthMasterRbu(viewingMonthItem)}
                  disabled={downloadingPeriod === viewingMonthItem.period}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white rounded-lg shadow-sm transition-all cursor-pointer"
                  title="Download Excel Sheet (.xlsm)"
                >
                  {downloadingPeriod === viewingMonthItem.period ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                  <span>Download Excel (.xlsm)</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleDeleteMonthRecord(viewingMonthItem)}
                  disabled={deletingPeriod === viewingMonthItem.period}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-lg shadow-xs transition-all cursor-pointer disabled:opacity-50"
                  title="Delete this monthly record"
                >
                  {deletingPeriod === viewingMonthItem.period ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Trash2 className="w-4 h-4 text-rose-600" />
                  )}
                  <span>Delete Record</span>
                </button>

                <button
                  type="button"
                  onClick={() => setViewingMonthItem(null)}
                  className="text-slate-400 hover:text-slate-600 p-1.5 rounded-md hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Viewer Search & Department Toolbar */}
            <div className="py-2.5 px-3 my-2.5 bg-slate-50 rounded-lg border border-slate-200 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
              <div className="flex items-center gap-2 flex-1 min-w-[260px]">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={workerSearchQuery}
                    onChange={(e) => {
                      setWorkerSearchQuery(e.target.value);
                      setViewerPage(1);
                    }}
                    placeholder="Search workers by name, biometric ID, department, mobile, Aadhar..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500 text-slate-800"
                  />
                  {workerSearchQuery && (
                    <button
                      onClick={() => setWorkerSearchQuery("")}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1 text-xs text-slate-500">
                  <Filter className="w-3.5 h-3.5" />
                  <span>Dept:</span>
                  <select
                    value={selectedDepartment}
                    onChange={(e) => {
                      setSelectedDepartment(e.target.value);
                      setViewerPage(1);
                    }}
                    className="py-1 px-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none text-slate-700"
                  >
                    {uniqueMonthDepartments.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Viewer Table */}
            <div className="py-1 overflow-y-auto grow">
              {loadingMonthWorkers ? (
                <div className="py-16 text-center">
                  <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-emerald-600 mb-2"></div>
                  <p className="text-xs font-semibold text-slate-600">Loading Master RBU worker data for {viewingMonthItem.name}...</p>
                </div>
              ) : paginatedMonthWorkers.length > 0 ? (
                <div className="border border-slate-200 rounded-lg overflow-x-auto shadow-2xs">
                  <table className="w-full text-left text-xs border-collapse min-w-[1000px]">
                    <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600 sticky top-0 z-10">
                      <tr>
                        <th className="py-2 px-2.5 text-center w-10">#</th>
                        <th className="py-2 px-3">Biometric ID</th>
                        <th className="py-2 px-3">Worker Name</th>
                        <th className="py-2 px-2.5">Gender</th>
                        <th className="py-2 px-2.5">DOB / DOJ</th>
                        <th className="py-2 px-3">Department</th>
                        <th className="py-2 px-2.5">Designation</th>
                        <th className="py-2 px-2.5">Grade</th>
                        <th className="py-2 px-3">PF UAN / ESIC</th>
                        <th className="py-2 px-3">Bank A/C</th>
                        <th className="py-2 px-3">Mandays</th>
                        <th className="py-2 px-2.5 text-center">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {paginatedMonthWorkers.map((w, idx) => {
                        const actualIdx = (viewerPage - 1) * VIEWER_PAGE_SIZE + (idx + 1);
                        return (
                          <tr key={w.id || w.emp_code || idx} className="hover:bg-slate-50/70 transition-colors">
                            <td className="py-2 px-2.5 text-center font-medium text-slate-400 text-xs">
                              {actualIdx}
                            </td>
                            <td className="py-2 px-3 font-bold text-blue-700">
                              <span className="px-1.5 py-0.5 bg-blue-50 rounded border border-blue-200">
                                {w.emp_code || `EMP${String(actualIdx).padStart(3, '0')}`}
                              </span>
                            </td>
                            <td className="py-2 px-3 font-semibold text-slate-900">
                              <div>{w.salutation ? `${w.salutation} ` : ""}{w.name}</div>
                              {w.mobile_no && (
                                <div className="text-[10px] text-slate-400 font-normal">📱 {w.mobile_no}</div>
                              )}
                            </td>
                            <td className="py-2 px-2.5 text-slate-600">
                              {w.gender ? w.gender.replace(/^\d+\s*/, '') : "Male"}
                            </td>
                            <td className="py-2 px-2.5 text-slate-500 text-[11px]">
                              <div>DOB: {w.dob || "—"}</div>
                              <div className="text-[10px] text-slate-400">DOJ: {w.doj || "—"}</div>
                            </td>
                            <td className="py-2 px-3 text-slate-700">
                              <span className="px-1.5 py-0.5 bg-slate-100 rounded text-[11px] font-medium text-slate-700">
                                {w.department || "Production"}
                              </span>
                            </td>
                            <td className="py-2 px-2.5 text-slate-600 text-[11px]">
                              {w.designation || "Worker"}
                            </td>
                            <td className="py-2 px-2.5">
                              <span className="px-1.5 py-0.5 bg-purple-50 text-purple-700 rounded border border-purple-200 text-[10px] font-semibold">
                                {w.category || "SKILLED"}
                              </span>
                            </td>
                            <td className="py-2 px-3 text-[11px] text-slate-600">
                              <div>UAN: <strong className="text-slate-800">{w.uan_no || "—"}</strong></div>
                              <div className="text-[10px] text-slate-400">ESIC: {w.esic_no || "—"}</div>
                            </td>
                            <td className="py-2 px-3 text-[11px]">
                              {w.account_no ? (
                                <div>
                                  <div className="font-medium text-slate-800">{w.bank_name || "Bank"}</div>
                                  <div className="text-[10px] text-slate-500 font-mono">A/C: {w.account_no}</div>
                                </div>
                              ) : (
                                <span className="text-slate-400 italic">No Bank Info</span>
                              )}
                            </td>
                            <td className="py-2 px-3 text-[11px]">
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                {w.total_mandays || 0} Mandays
                              </span>
                            </td>
                            <td className="py-2 px-2.5 text-center">
                              <button
                                type="button"
                                onClick={() => setSelectedWorkerDetail(w)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md transition-colors cursor-pointer border border-slate-200 shadow-2xs"
                                title="View Complete Master RBU Worker Profile"
                              >
                                <Eye className="w-3 h-3 text-slate-600" />
                                <span>View</span>
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="py-12 text-center text-slate-500">
                  <div className="w-12 h-12 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center mx-auto mb-2.5 border border-purple-100">
                    <Users className="w-6 h-6" />
                  </div>
                  <p className="text-sm font-bold text-slate-800">No Workers Found</p>
                  <p className="text-[11px] text-slate-500 mt-1 max-w-md mx-auto">
                    No workers matched your search criteria in this period.
                  </p>
                </div>
              )}
            </div>

            {/* Viewer Footer with Pagination */}
            <div className="flex flex-col sm:flex-row items-center justify-between pt-3 border-t border-slate-200 shrink-0 text-xs text-slate-500 gap-2">
              <div>
                Showing <strong>{filteredMonthWorkers.length === 0 ? 0 : (viewerPage - 1) * VIEWER_PAGE_SIZE + 1}</strong> to{" "}
                <strong>{Math.min(viewerPage * VIEWER_PAGE_SIZE, filteredMonthWorkers.length)}</strong> of{" "}
                <strong>{filteredMonthWorkers.length}</strong> workers
              </div>

              <div className="flex items-center gap-2">
                {totalViewerPages > 1 && (
                  <div className="flex items-center gap-1">
                    <button
                      disabled={viewerPage <= 1}
                      onClick={() => setViewerPage((p) => Math.max(1, p - 1))}
                      className="p-1 rounded border border-slate-200 disabled:opacity-40 hover:bg-slate-100 cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <span className="px-2 text-xs">
                      Page {viewerPage} of {totalViewerPages}
                    </span>
                    <button
                      disabled={viewerPage >= totalViewerPages}
                      onClick={() => setViewerPage((p) => Math.min(totalViewerPages, p + 1))}
                      className="p-1 rounded border border-slate-200 disabled:opacity-40 hover:bg-slate-100 cursor-pointer"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setViewingMonthItem(null)}
                  className="px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md text-xs font-semibold transition-colors cursor-pointer"
                >
                  Back to Monthly List
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Complete Master RBU Worker Detail View Modal */}
      {selectedWorkerDetail && (
        <div className="fixed inset-0 z-70 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-150">
          <div className="bg-white rounded-xl shadow-2xl max-w-3xl w-full flex flex-col max-h-[90vh] overflow-hidden border border-slate-200">
            {/* Modal Header */}
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center font-bold">
                  <UserCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    {selectedWorkerDetail.salutation ? `${selectedWorkerDetail.salutation} ` : ""}
                    {selectedWorkerDetail.name}
                    <span className="text-xs px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 font-semibold border border-blue-200">
                      {selectedWorkerDetail.emp_code || "Biometric ID"}
                    </span>
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {selectedWorkerDetail.designation || "Worker"} • {selectedWorkerDetail.department || "Production"} • {selectedWorkerDetail.job_location || selectedHistoryCompany?.name}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSelectedWorkerDetail(null)}
                className="text-slate-400 hover:text-slate-600 p-1.5 rounded-md hover:bg-slate-200/60 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body: 46 Master RBU Fields Organized in Dossier */}
            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              {/* Section 1: Personal & Biometric Details */}
              <div className="bg-slate-50/70 p-3.5 rounded-lg border border-slate-200">
                <h4 className="font-bold text-slate-800 mb-2.5 flex items-center gap-1.5 text-xs text-purple-700">
                  <Users className="w-3.5 h-3.5" />
                  <span>Personal & Biometric Information</span>
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-slate-600">
                  <div>
                    <span className="text-[10px] text-slate-400 block">Biometric ID</span>
                    <strong className="text-slate-800">{selectedWorkerDetail.emp_code || "—"}</strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">Salutation</span>
                    <strong className="text-slate-800">{selectedWorkerDetail.salutation || "Mr."}</strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">First Name</span>
                    <strong className="text-slate-800">{selectedWorkerDetail.first_name || "—"}</strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">Last Name</span>
                    <strong className="text-slate-800">{selectedWorkerDetail.last_name || "—"}</strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">Gender</span>
                    <strong className="text-slate-800">{selectedWorkerDetail.gender || "1 Male"}</strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">Date of Birth</span>
                    <strong className="text-slate-800">{selectedWorkerDetail.dob || "—"}</strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">Date of Joining</span>
                    <strong className="text-slate-800">{selectedWorkerDetail.doj || "—"}</strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">Marital Status</span>
                    <strong className="text-slate-800">{selectedWorkerDetail.marital_status || "MARRIED"}</strong>
                  </div>
                </div>
              </div>

              {/* Section 2: Deployment & Service Specifications */}
              <div className="bg-slate-50/70 p-3.5 rounded-lg border border-slate-200">
                <h4 className="font-bold text-slate-800 mb-2.5 flex items-center gap-1.5 text-xs text-blue-700">
                  <Briefcase className="w-3.5 h-3.5" />
                  <span>Deployment & Service Specifications</span>
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-slate-600">
                  <div>
                    <span className="text-[10px] text-slate-400 block">Job Location</span>
                    <strong className="text-slate-800">{selectedWorkerDetail.job_location || "5 RBU Dhule"}</strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">Department</span>
                    <strong className="text-slate-800">{selectedWorkerDetail.department || "4 Production"}</strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">Designation</span>
                    <strong className="text-slate-800">{selectedWorkerDetail.designation || "Worker"}</strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">Grade & Category</span>
                    <strong className="text-slate-800">{selectedWorkerDetail.grade || "1 L1"} ({selectedWorkerDetail.category || "SKILLED"})</strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">Employee Type</span>
                    <strong className="text-slate-800">{selectedWorkerDetail.employee_type || "9 Contactor Workers"}</strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">Working Hours</span>
                    <strong className="text-slate-800">{selectedWorkerDetail.working_hr || "12HR"}</strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">Holiday Group & Shift</span>
                    <strong className="text-slate-800">{selectedWorkerDetail.holiday_group || "4 Dhule"} • {selectedWorkerDetail.shift || "11 G Shift"}</strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">Week Off</span>
                    <strong className="text-slate-800">{selectedWorkerDetail.week_off || "4 Sunday"}</strong>
                  </div>
                </div>
              </div>

              {/* Section 3: Statutory Numbers & Identification */}
              <div className="bg-slate-50/70 p-3.5 rounded-lg border border-slate-200">
                <h4 className="font-bold text-slate-800 mb-2.5 flex items-center gap-1.5 text-xs text-emerald-700">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Statutory Identification & Contact</span>
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-slate-600">
                  <div>
                    <span className="text-[10px] text-slate-400 block">Aadhar Number</span>
                    <strong className="text-slate-800">{selectedWorkerDetail.adhar_no || "—"}</strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">PAN Number</span>
                    <strong className="text-slate-800">{selectedWorkerDetail.pan_number || "—"}</strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">PF UAN</span>
                    <strong className="text-slate-800">{selectedWorkerDetail.uan_no || "—"}</strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">ESIC Number</span>
                    <strong className="text-slate-800">{selectedWorkerDetail.esic_no || "—"}</strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">Mobile Number</span>
                    <strong className="text-slate-800">{selectedWorkerDetail.mobile_no || "—"}</strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">Emergency Contact</span>
                    <strong className="text-slate-800">{selectedWorkerDetail.emergency_contact_person || "—"} ({selectedWorkerDetail.emergency_contact_no || "—"})</strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">Total Mandays in Period</span>
                    <strong className="text-emerald-700 font-bold">{selectedWorkerDetail.total_mandays || 0} Days</strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">Recorded Periods</span>
                    <strong className="text-slate-800">{selectedWorkerDetail.attendance_dates?.join(", ") || "Active"}</strong>
                  </div>
                </div>
              </div>

              {/* Section 4: Bank Account & Address */}
              <div className="bg-slate-50/70 p-3.5 rounded-lg border border-slate-200">
                <h4 className="font-bold text-slate-800 mb-2.5 flex items-center gap-1.5 text-xs text-amber-700">
                  <CreditCard className="w-3.5 h-3.5" />
                  <span>Bank & Address Details</span>
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-slate-600">
                  <div className="p-2.5 bg-white rounded border border-slate-200/80">
                    <span className="text-[10px] text-slate-400 font-semibold block mb-1">Banking Information</span>
                    <div className="space-y-0.5">
                      <div>Bank: <strong className="text-slate-800">{selectedWorkerDetail.bank_name || "—"}</strong></div>
                      <div>A/C No: <strong className="text-slate-800 font-mono">{selectedWorkerDetail.account_no || "—"}</strong></div>
                      <div>IFSC: <strong className="text-slate-800 font-mono">{selectedWorkerDetail.ifsc_code || "—"}</strong></div>
                      <div>Name in Bank: <strong className="text-slate-800">{selectedWorkerDetail.bank_holder_name || selectedWorkerDetail.name}</strong></div>
                    </div>
                  </div>

                  <div className="p-2.5 bg-white rounded border border-slate-200/80">
                    <span className="text-[10px] text-slate-400 font-semibold block mb-1">Residential Address</span>
                    <div className="space-y-0.5 text-slate-700">
                      <div>
                        {selectedWorkerDetail.current_address_line1 || selectedWorkerDetail.current_address_city || "No address on record"}
                      </div>
                      {selectedWorkerDetail.current_address_line2 && (
                        <div>{selectedWorkerDetail.current_address_line2}</div>
                      )}
                      <div>
                        {selectedWorkerDetail.current_address_city && `${selectedWorkerDetail.current_address_city}, `}
                        {selectedWorkerDetail.current_address_state && `${selectedWorkerDetail.current_address_state} `}
                        {selectedWorkerDetail.current_address_pincode && ` - ${selectedWorkerDetail.current_address_pincode}`}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between shrink-0">
              <span className="text-xs text-slate-500">
                Data formatted in conformance with <strong>11JUN 2026 NEW MASTER RBU</strong> standards
              </span>
              <button
                type="button"
                onClick={() => setSelectedWorkerDetail(null)}
                className="px-4 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-800 rounded-md text-xs font-semibold transition-colors cursor-pointer"
              >
                Close View
              </button>
            </div>
          </div>
        </div>
      )}
    </Base>
  );
}
