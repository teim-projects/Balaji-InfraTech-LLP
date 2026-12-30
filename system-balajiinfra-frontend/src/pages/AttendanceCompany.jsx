import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import Base from "../components/Base";
import Swal from "sweetalert2";
import {
  ArrowLeft,
  Building,
  Upload,
  Download,
  Save,
  Plus,
  Users,
  Search,
  Send,
  CheckCircle2,
  Lock,
  Unlock,
  Trash2,
  AlertTriangle,
  X,
  FileSpreadsheet,
  Clock,
  CalendarCheck,
  IndianRupee,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import ResponsiveActionBar from "../components/common/ResponsiveActionBar";
import { DEFAULT_ATTENDANCE_HEADINGS, getAttColColor } from "../utils/attendanceTemplateDefaults";

function toFieldCode(col, idx = 0) {
  if (col?.field_code) return col.field_code;
  const cleaned = String(col?.label || `col_${idx + 1}`)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return cleaned || `col_${idx + 1}`;
}

const EMP_MAPPING_ALIASES = {
  employee_code: "balaji_emp_code",
  emp_code: "balaji_emp_code",
  gate_no: "hrms_id",
  employee_name: "name",
  full_name: "name",
  basic_salary: "basic",
  cca: "cca_site_allowance",
  transport: "transport_allowance",
};

function resolveEmployeeField(emp, col) {
  if (!emp) return "";
  const rawMap = col?.field_mapping || toFieldCode(col);
  const key = EMP_MAPPING_ALIASES[rawMap] || rawMap;
  const val = emp[key] ?? emp[rawMap] ?? "";
  return val === null || val === undefined ? "" : String(val);
}

function inferColumnMetadata(col, idx = 0) {
  const c = { ...col, field_code: toFieldCode(col, idx) };
  const norm = String(c.label || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const ctype = c.column_type;
  const fmap = c.field_mapping || "";

  if (!ctype || (ctype === "manual_input" && !fmap)) {
    if (["srno", "sno", "serialno"].includes(norm)) {
      return { ...c, column_type: "auto_number", data_type: "integer", editable: false, default_value: "" };
    }
    if (["gateno", "hrmsid", "gate", "biometricid"].includes(norm)) {
      return { ...c, column_type: "employee_master", data_type: "text", field_mapping: "hrms_id", editable: false, default_value: "" };
    }
    if (["balajiempcode", "empcode", "employeecode", "empid"].includes(norm)) {
      return { ...c, column_type: "employee_master", data_type: "text", field_mapping: "balaji_emp_code", editable: true, default_value: "" };
    }
    if (["name", "employeename", "fullname"].includes(norm)) {
      return { ...c, column_type: "employee_master", data_type: "text", field_mapping: "name", editable: false, default_value: "" };
    }
    if (["department", "designation", "category"].includes(norm)) {
      return { ...c, column_type: "employee_master", data_type: "text", field_mapping: norm, editable: false, default_value: "" };
    }
    if (["8hrs", "4hrs", "dutysalary", "otsalary", "netsalary"].includes(norm)) {
      return { ...c, column_type: "payroll_result", data_type: "currency", editable: false, default_value: "Pending Payroll" };
    }
    if (["remark", "remarks"].includes(norm)) {
      return { ...c, data_type: "text", default_value: "" };
    }
  } else if (ctype === "employee_master") {
    return {
      ...c,
      data_type: "text",
      default_value: String(c.default_value || "") === "0" ? "" : c.default_value,
    };
  }
  return c;
}

export default function AttendanceCompany() {
  const { id } = useParams();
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
  const authHeaders = useMemo(
    () => ({
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    }),
    [token]
  );

  const [company, setCompany] = useState(null);
  const [applicableEmployeesCount, setApplicableEmployeesCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

  const [payrollMonth, setPayrollMonth] = useState(
    () => new URLSearchParams(window.location.search).get("month") || new Date().toISOString().slice(0, 7)
  );
  const [periodStart, setPeriodStart] = useState("");
  const [periodEnd, setPeriodEnd] = useState("");
  const [batch, setBatch] = useState(null);
  const [rows, setRows] = useState([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [rowStatusFilter, setRowStatusFilter] = useState("all"); // all | completed | pending | invalid
  const [page, setPage] = useState(1);
  const pageSize = 20;

  // Add Employee modal
  const [showAddEmpModal, setShowAddEmpModal] = useState(false);
  const [empLookupCode, setEmpLookupCode] = useState("");
  const [lookingUpEmp, setLookingUpEmp] = useState(false);
  const [lookedUpEmp, setLookedUpEmp] = useState(null);
  const [empLookupError, setEmpLookupError] = useState("");

  // Excel Import Preview modal
  const fileInputRef = useRef(null);
  const [importPreview, setImportPreview] = useState(null);
  const [importingPreview, setImportingPreview] = useState(false);
  const [expandedCards, setExpandedCards] = useState({});

  const isLockedOrApproved = batch?.status === "approved" || batch?.status === "locked";

  const activeColumns = useMemo(() => {
    const rawCols =
      (isLockedOrApproved && batch?.template_snapshot && batch.template_snapshot.length > 0
        ? batch.template_snapshot
        : company?.attendance_template && company.attendance_template.length > 0
          ? company.attendance_template
          : batch?.template_snapshot) || DEFAULT_ATTENDANCE_HEADINGS;
    return rawCols
      .map((c, idx) => inferColumnMetadata(c, idx))
      .filter((c) => c.status !== "inactive" && c.visible !== false);
  }, [batch, company, isLockedOrApproved]);

  const groupedHeaders = useMemo(() => {
    const groups = [];
    activeColumns.forEach((col) => {
      const grp = (col.group || "").trim();
      if (!grp) {
        groups.push({
          isSingleMain: true,
          col,
          group: "",
          color: getAttColColor(col),
          fontColor: col.font_color || "#ffffff",
          span: 1,
        });
        return;
      }
      const last = groups[groups.length - 1];
      if (last && !last.isSingleMain && last.group === grp) {
        last.span += 1;
      } else {
        groups.push({
          isSingleMain: false,
          group: grp,
          color: getAttColColor(col),
          fontColor: col.font_color || "#ffffff",
          span: 1,
        });
      }
    });
    return groups;
  }, [activeColumns]);

  const isLockedOrApprovedCheck = isLockedOrApproved;

  // Row completeness & validation classifier (distinguishes actual 0 from blank!)
  const getRowStatus = useCallback(
    (row) => {
      if (row.errors && row.errors.length > 0) return "invalid";
      const vals = row.values || {};
      const requiredManualCols = activeColumns.filter(
        (c) => c.column_type === "manual_input" && c.required
      );
      if (requiredManualCols.length > 0) {
        const missingReq = requiredManualCols.some((c) => {
          const v = vals[c.field_code];
          return v === undefined || v === null || String(v).trim() === "";
        });
        if (missingReq) return "pending";
      } else {
        // Fallback: require at least paid_days / mandays to be explicitly entered (0 is valid, blank is pending)
        const pdCol = activeColumns.find((c) => ["paid_days", "mandays", "manday"].includes(c.field_code));
        if (pdCol) {
          const v = vals[pdCol.field_code];
          if (v === undefined || v === null || String(v).trim() === "") return "pending";
        }
      }
      return "completed";
    },
    [activeColumns]
  );

  // Dynamic KPIs computed from current rows & company applicable employees
  const kpiMetrics = useMemo(() => {
    const paidDaysCol = activeColumns.find((c) => ["paid_days", "mandays", "manday"].includes(c.field_code));
    const otCol = activeColumns.find((c) => ["ot_hours", "ot"].includes(c.field_code));
    const totalDedCol = activeColumns.find((c) => c.field_code === "total_deduction");
    const manualDedCols = activeColumns.filter(
      (c) =>
        c.column_type === "manual_input" &&
        c.field_code !== "total_deduction" &&
        (String(c.group || "").toLowerCase().includes("ded") ||
          ["other_deduction", "shoes_deduction", "rashan", "room_rent", "light_bill", "lpg", "advance", "canteen"].includes(c.field_code))
    );

    const uniqueCompleted = new Set();
    let totalPaidDays = 0;
    let totalOtHours = 0;
    let totalDeductions = 0;

    rows.forEach((r) => {
      const st = getRowStatus(r);
      const empKey = r.employee_id || r.employee_code || r._rowKey;
      if (st === "completed") uniqueCompleted.add(empKey);

      const v = r.values || {};
      if (paidDaysCol) {
        const n = parseFloat(v[paidDaysCol.field_code]);
        if (!isNaN(n)) totalPaidDays += n;
      }
      if (otCol) {
        const n = parseFloat(v[otCol.field_code]);
        if (!isNaN(n)) totalOtHours += n;
      }
      if (totalDedCol) {
        const n = parseFloat(v[totalDedCol.field_code]);
        if (!isNaN(n)) totalDeductions += n;
      } else {
        manualDedCols.forEach((dc) => {
          const n = parseFloat(v[dc.field_code]);
          if (!isNaN(n)) totalDeductions += n;
        });
      }
    });

    const applicable = Math.max(applicableEmployeesCount, rows.length);
    const completed = uniqueCompleted.size;
    const pending = Math.max(0, applicable - completed);
    const completionPct = applicable > 0 ? Math.round((completed / applicable) * 1000) / 10 : 0;

    return {
      applicable,
      completed,
      pending,
      completionPct,
      hasPaidDays: Boolean(paidDaysCol),
      totalPaidDays: Math.round(totalPaidDays * 100) / 100,
      hasOt: Boolean(otCol),
      totalOtHours: Math.round(totalOtHours * 100) / 100,
      totalDeductions: Math.round(totalDeductions * 100) / 100,
    };
  }, [activeColumns, applicableEmployeesCount, getRowStatus, rows]);

  // Fetch company + batch + records + applicable employee count
  const fetchCompanyAndBatch = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const [compRes, batchRes, recRes, empCountRes] = await Promise.all([
        fetch(`${apiRoot}/payroll/companies/${id}/`, { headers: authHeaders }),
        fetch(`${apiRoot}/payroll/attendance-batches/?company=${id}&payroll_month=${payrollMonth}`, {
          headers: authHeaders,
        }),
        fetch(`${apiRoot}/payroll/attendance-records/?company=${id}&attendance_date=${payrollMonth}`, {
          headers: authHeaders,
        }),
        fetch(`${apiRoot}/payroll/attendance-batches/load-company-employees/`, {
          method: "POST",
          headers: authHeaders,
          body: JSON.stringify({ company: Number(id) }),
        }),
      ]);

      let compData = null;
      if (compRes.ok) {
        compData = await compRes.json();
        setCompany(compData);
      }
      let companyEmps = [];
      if (empCountRes.ok) {
        const empData = await empCountRes.json();
        companyEmps = empData.employees || [];
        setApplicableEmployeesCount(companyEmps.length);
      }
      const empById = new Map(companyEmps.map((e) => [e.id, e]));
      const empByCode = new Map(
        companyEmps.filter((e) => e.balaji_emp_code).map((e) => [String(e.balaji_emp_code).trim().toUpperCase(), e])
      );
      const empByHrms = new Map(
        companyEmps.filter((e) => e.hrms_id).map((e) => [String(e.hrms_id).trim().toUpperCase(), e])
      );

      let activeBatch = null;
      if (batchRes.ok) {
        const bData = await batchRes.json();
        const bList = Array.isArray(bData) ? bData : bData.results || [];
        activeBatch = bList[0] || null;
        setBatch(activeBatch);
        if (activeBatch?.period_start) setPeriodStart(activeBatch.period_start);
        if (activeBatch?.period_end) setPeriodEnd(activeBatch.period_end);
      }

      const rawColsForLoad =
        (activeBatch?.status === "approved" || activeBatch?.status === "locked") &&
          activeBatch?.template_snapshot?.length > 0
          ? activeBatch.template_snapshot
          : compData?.attendance_template?.length > 0
            ? compData.attendance_template
            : DEFAULT_ATTENDANCE_HEADINGS;
      const colsForLoad = rawColsForLoad
        .map((c, i) => inferColumnMetadata(c, i))
        .filter((c) => c.status !== "inactive" && c.visible !== false);

      if (recRes.ok) {
        const rData = await recRes.json();
        const rList = Array.isArray(rData) ? rData : rData.results || [];
        const mapped = rList.map((r, idx) => {
          const baseVals =
            r.values && Object.keys(r.values).length > 0
              ? r.values
              : {
                employee_code: r.emp_code || "",
                hrms_id: r.hrms_id || "",
                employee_name: r.emp_name || "",
                paid_days: r.mandays ?? "",
                mandays: r.mandays ?? "",
                ot_hours: r.ot ?? "",
                ot: r.ot ?? "",
                other_deduction: r.deduction_other ?? 0,
                shoes_deduction: r.deduction_shows_tshirt ?? 0,
                rashan: r.deduction_rashan ?? 0,
                room_rent: r.deduction_room_rent ?? 0,
                light_bill: r.deduction_light_bill ?? 0,
                lpg: r.deduction_lpg ?? 0,
                total_deduction: r.total_deduction ?? 0,
                remark: r.remark || "",
                ...(r.custom_fields || {}),
              };
          const codeLookup = String(r.emp_code || baseVals.employee_code || baseVals.balaji_emp_code || "").trim().toUpperCase();
          const hrmsLookup = String(r.hrms_id || baseVals.hrms_id || baseVals.gate_no || "").trim().toUpperCase();
          const empObj =
            r.employee_data ||
            (r.employee && empById.get(r.employee)) ||
            (codeLookup && empByCode.get(codeLookup)) ||
            (hrmsLookup && empByHrms.get(hrmsLookup)) || {
              id: r.employee,
              balaji_emp_code: String(r.emp_code || baseVals.employee_code || ""),
              hrms_id: String(r.hrms_id || baseVals.hrms_id || ""),
              name: String(r.emp_name || baseVals.employee_name || ""),
            };
          const mergedVals = { ...baseVals };
          colsForLoad.forEach((col) => {
            if (col.column_type === "employee_master") {
              const resolved = resolveEmployeeField(empObj, col);
              if (resolved !== "") {
                mergedVals[col.field_code] = resolved;
              } else if (String(mergedVals[col.field_code] ?? "") === "0") {
                mergedVals[col.field_code] = "";
              }
            } else if (col.column_type === "payroll_result") {
              mergedVals[col.field_code] = "Pending Payroll";
            }
          });
          return {
            _rowKey: `db_${r.id || idx}`,
            employee_id: empObj.id || r.employee || null,
            employee_code: String(empObj.balaji_emp_code || ""),
            hrms_id: String(empObj.hrms_id || ""),
            employee_name: String(empObj.name || ""),
            employee_data: empObj,
            values: mergedVals,
            overrides: r.overrides || {},
            override_reason: r.override_reason || "",
            errors: [],
          };
        });
        setRows(mapped);
        setHasUnsavedChanges(false);
      }
    } catch (err) {
      console.error("Failed to load attendance data:", err);
    } finally {
      setLoading(false);
    }
  }, [apiRoot, authHeaders, id, payrollMonth]);

  useEffect(() => {
    fetchCompanyAndBatch();
  }, [fetchCompanyAndBatch]);

  const recalcRow = useCallback(
    async (rowIndex, nextValues) => {
      const targetRow = rows[rowIndex];
      if (!targetRow) return;
      try {
        const res = await fetch(`${apiRoot}/payroll/attendance-batches/calculate-row/`, {
          method: "POST",
          headers: authHeaders,
          body: JSON.stringify({
            company: Number(id),
            columns: activeColumns,
            values: nextValues,
            employee_data: targetRow.employee_data || {},
            overrides: targetRow.overrides || {},
          }),
        });
        if (!res.ok) return;
        const data = await res.json();
        setRows((prev) =>
          prev.map((r, i) =>
            i === rowIndex ? { ...r, values: data.values || nextValues, errors: data.errors || [] } : r
          )
        );
      } catch {
        // keep local input
      }
    },
    [activeColumns, apiRoot, authHeaders, id, rows]
  );

  const handleCellChange = (rowIndex, fieldCode, val) => {
    if (isLockedOrApproved) return;
    setHasUnsavedChanges(true);
    const nextValues = { ...(rows[rowIndex]?.values || {}), [fieldCode]: val };
    setRows((prev) => prev.map((r, i) => (i === rowIndex ? { ...r, values: nextValues } : r)));
    recalcRow(rowIndex, nextValues);
  };

  const handleRemoveRow = async (globalIdx, empName) => {
    const confirm = await Swal.fire({
      title: "Remove Employee Row?",
      text: `Remove ${empName || "this employee"} from the ${payrollMonth} attendance sheet?`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#e11d48",
      confirmButtonText: "Remove",
    });
    if (!confirm.isConfirmed) return;
    setRows((prev) => prev.filter((_, i) => i !== globalIdx));
    setHasUnsavedChanges(true);
  };

  const handleLookupEmployee = async () => {
    const ident = empLookupCode.trim();
    setLookedUpEmp(null);
    setEmpLookupError("");
    if (!ident) return;
    setLookingUpEmp(true);
    try {
      const res = await fetch(`${apiRoot}/payroll/attendance-batches/lookup-employee/`, {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ company: Number(id), identifier: ident }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setEmpLookupError(data.detail || "Employee not found in this company.");
        return;
      }
      setLookedUpEmp(data.employee);
    } catch {
      setEmpLookupError("Unable to search employee.");
    } finally {
      setLookingUpEmp(false);
    }
  };

  const handleConfirmAddEmployee = async () => {
    const rawIdent = empLookupCode.trim();
    if (!lookedUpEmp && !rawIdent) return;

    const isUnregistered = !lookedUpEmp;
    const duplicate = rows.some((r) => {
      if (lookedUpEmp?.id && r.employee_id && r.employee_id === lookedUpEmp.id) return true;
      const codeToCheck = (lookedUpEmp?.balaji_emp_code || rawIdent).toLowerCase();
      return codeToCheck && String(r.employee_code || "").toLowerCase() === codeToCheck;
    });
    if (duplicate) {
      Swal.fire(
        "Duplicate Prevented",
        `${lookedUpEmp?.name || rawIdent} is already in this attendance sheet.`,
        "warning"
      );
      return;
    }

    const initialValues = {};
    if (isUnregistered) {
      activeColumns.forEach((col) => {
        const fc = col.field_code;
        const fmap = col.field_mapping || fc;
        if (col.column_type === "employee_master" && ["balaji_emp_code", "employee_code", "hrms_id"].includes(fmap)) {
          initialValues[fc] = rawIdent;
        }
      });
    }

    const res = await fetch(`${apiRoot}/payroll/attendance-batches/calculate-row/`, {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        company: Number(id),
        columns: activeColumns,
        values: initialValues,
        employee_data: lookedUpEmp || { balaji_emp_code: rawIdent },
      }),
    });
    const calc = res.ok ? await res.json() : { values: initialValues, errors: [] };

    setRows((prev) => [
      ...prev,
      {
        _rowKey: isUnregistered ? `unreg_${rawIdent}_${Date.now()}` : `emp_${lookedUpEmp.id}_${Date.now()}`,
        employee_id: lookedUpEmp?.id || null,
        is_unregistered: isUnregistered,
        employee_code: lookedUpEmp?.balaji_emp_code || rawIdent,
        hrms_id: lookedUpEmp?.hrms_id || "",
        employee_name: lookedUpEmp?.name || "",
        employee_data: lookedUpEmp || null,
        values: calc.values || initialValues,
        overrides: {},
        errors: calc.errors || [],
      },
    ]);
    setHasUnsavedChanges(true);
    setShowAddEmpModal(false);
    setEmpLookupCode("");
    setLookedUpEmp(null);
    setEmpLookupError("");
  };

  const handleLoadAllEmployees = async () => {
    if (isLockedOrApproved) return;
    try {
      const res = await fetch(`${apiRoot}/payroll/attendance-batches/load-company-employees/`, {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ company: Number(id) }),
      });
      if (!res.ok) throw new Error("Failed to load company employees");
      const data = await res.json();
      const emps = data.employees || [];
      setApplicableEmployeesCount(emps.length);
      const existingIds = new Set(rows.map((r) => r.employee_id).filter(Boolean));
      const toAdd = emps.filter((e) => !existingIds.has(e.id));

      if (toAdd.length === 0) {
        Swal.fire("Up to Date", "All active employees for this company are already loaded.", "info");
        return;
      }

      const newRows = toAdd.map((emp) => {
        const initVals = {};
        activeColumns.forEach((col) => {
          const fc = col.field_code;
          if (col.column_type === "employee_master") {
            initVals[fc] = resolveEmployeeField(emp, col);
          } else if (col.column_type === "payroll_result") {
            initVals[fc] = "Pending Payroll";
          } else if (col.required || ["text", "date"].includes(col.data_type)) {
            initVals[fc] = col.default_value && String(col.default_value) !== "0" ? String(col.default_value) : "";
          } else {
            initVals[fc] = col.default_value ?? 0;
          }
        });
        return {
          _rowKey: `emp_${emp.id}`,
          employee_id: emp.id,
          employee_code: String(emp.balaji_emp_code || ""),
          hrms_id: String(emp.hrms_id || ""),
          employee_name: String(emp.name || ""),
          employee_data: emp,
          values: initVals,
          overrides: {},
          errors: [],
        };
      });

      setRows((prev) => [...prev, ...newRows]);
      setHasUnsavedChanges(true);
      Swal.fire({
        icon: "success",
        title: `Loaded ${newRows.length} Employees`,
        timer: 1300,
        showConfirmButton: false,
      });
    } catch (err) {
      Swal.fire("Error", err.message, "error");
    }
  };

  const handleRefreshEmployeeMasterFields = async () => {
    if (isLockedOrApproved || rows.length === 0) return;
    try {
      const res = await fetch(`${apiRoot}/payroll/attendance-batches/load-company-employees/`, {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ company: Number(id) }),
      });
      if (!res.ok) throw new Error("Failed to fetch company employees");
      const data = await res.json();
      const emps = data.employees || [];
      const byId = new Map(emps.map((e) => [e.id, e]));
      const byCode = new Map(
        emps.filter((e) => e.balaji_emp_code).map((e) => [String(e.balaji_emp_code).trim().toUpperCase(), e])
      );
      const byHrms = new Map(
        emps.filter((e) => e.hrms_id).map((e) => [String(e.hrms_id).trim().toUpperCase(), e])
      );

      setRows((prev) =>
        prev.map((r) => {
          const emp =
            (r.employee_id && byId.get(r.employee_id)) ||
            (r.employee_code && byCode.get(String(r.employee_code).trim().toUpperCase())) ||
            (r.hrms_id && byHrms.get(String(r.hrms_id).trim().toUpperCase()));
          if (!emp) return r;
          const nextVals = { ...(r.values || {}) };
          activeColumns.forEach((col) => {
            if (col.column_type === "employee_master") {
              nextVals[col.field_code] = resolveEmployeeField(emp, col);
            }
          });
          return {
            ...r,
            employee_id: emp.id,
            employee_code: String(emp.balaji_emp_code || ""),
            hrms_id: String(emp.hrms_id || ""),
            employee_name: String(emp.name || ""),
            employee_data: emp,
            values: nextVals,
          };
        })
      );
      setHasUnsavedChanges(true);
      Swal.fire({
        toast: true,
        position: "top-end",
        icon: "success",
        title: "Employee Master fields refreshed",
        timer: 1400,
        showConfirmButton: false,
      });
    } catch (err) {
      Swal.fire("Error", err.message, "error");
    }
  };

  const handleInlineIdentifierLookup = async (globalIdx, identifierVal) => {
    const ident = String(identifierVal || "").trim();
    if (!ident || isLockedOrApproved) return;
    try {
      const res = await fetch(`${apiRoot}/payroll/attendance-batches/lookup-employee/`, {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ company: Number(id), identifier: ident }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        Swal.fire("Employee Not Found", data.detail || `No employee '${ident}' in this company.`, "warning");
        return;
      }
      const emp = data.employee;
      const dup = rows.some((r, i) => i !== globalIdx && r.employee_id === emp.id);
      if (dup) {
        Swal.fire("Duplicate Prevented", `${emp.name} is already in this sheet.`, "warning");
        return;
      }
      setRows((prev) =>
        prev.map((r, i) => {
          if (i !== globalIdx) return r;
          const nextVals = { ...(r.values || {}) };
          activeColumns.forEach((col) => {
            if (col.column_type === "employee_master") {
              nextVals[col.field_code] = resolveEmployeeField(emp, col);
            }
          });
          return {
            ...r,
            employee_id: emp.id,
            employee_code: String(emp.balaji_emp_code || ""),
            hrms_id: String(emp.hrms_id || ""),
            employee_name: String(emp.name || ""),
            employee_data: emp,
            values: nextVals,
          };
        })
      );
      setHasUnsavedChanges(true);
    } catch {
      Swal.fire("Error", "Unable to lookup employee.", "error");
    }
  };

  const handleExcelFileSelected = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setImportingPreview(true);
    try {
      const fd = new FormData();
      fd.append("company", id);
      fd.append("payroll_month", payrollMonth);
      fd.append("file", file);
      const res = await fetch(`${apiRoot}/payroll/attendance-batches/import-preview/`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "Failed to parse Excel file");
      setImportPreview(data);
    } catch (err) {
      Swal.fire("Excel Import Error", err.message, "error");
    } finally {
      setImportingPreview(false);
    }
  };

  const handleConfirmImport = () => {
    if (!importPreview) return;
    const matched = importPreview.matched_rows || [];
    const existingIds = new Set(rows.map((r) => r.employee_id).filter(Boolean));
    const added = matched
      .filter((m) => !existingIds.has(m.employee_id))
      .map((m) => ({
        _rowKey: `imp_${m.employee_id}_${Date.now()}`,
        employee_id: m.employee_id,
        employee_code: m.employee_code,
        hrms_id: m.hrms_id,
        employee_name: m.employee_name,
        employee_data: {
          id: m.employee_id,
          balaji_emp_code: m.employee_code,
          hrms_id: m.hrms_id,
          name: m.employee_name,
        },
        values: m.values,
        overrides: {},
        errors: m.errors || [],
      }));

    setRows((prev) => [...prev, ...added]);
    setHasUnsavedChanges(true);
    setImportPreview(null);
    Swal.fire({
      icon: "success",
      title: `Imported ${added.length} Employee Rows`,
      timer: 1400,
      showConfirmButton: false,
    });
  };

  const validatePeriod = () => {
    if (periodStart && periodEnd && periodEnd < periodStart) {
      Swal.fire("Invalid Billing Period", "Period End Date cannot be earlier than Period Start Date.", "warning");
      return false;
    }
    return true;
  };

  const handleSaveDraft = async () => {
    if (!validatePeriod()) return;
    setSaving(true);
    try {
      const res = await fetch(`${apiRoot}/payroll/attendance-batches/save-draft/`, {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          company: Number(id),
          payroll_month: payrollMonth,
          period_start: periodStart || null,
          period_end: periodEnd || null,
          records: rows.map((r) => ({
            employee_id: r.employee_id,
            emp_code: r.employee_code,
            hrms_id: r.hrms_id,
            emp_name: r.employee_name,
            values: r.values,
            overrides: r.overrides,
          })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || "Validation failed while saving draft.");
      }
      setBatch(data.batch);
      setHasUnsavedChanges(false);
      Swal.fire({
        icon: "success",
        title: "Draft Saved",
        text: `Saved ${data.saved_count} attendance records.`,
        timer: 1400,
        showConfirmButton: false,
      });
    } catch (err) {
      Swal.fire("Validation Error", err.message, "error");
    } finally {
      setSaving(false);
    }
  };

  const handleTransition = async (targetStatus) => {
    if (!validatePeriod()) return;
    if (hasUnsavedChanges) {
      Swal.fire("Unsaved Changes", "Please Save Draft before changing the attendance status.", "warning");
      return;
    }
    if (!batch?.id) {
      Swal.fire("Save First", "Please Save Draft before submitting or approving attendance.", "info");
      return;
    }
    if (targetStatus === "submitted" && rows.some((r) => getRowStatus(r) !== "completed")) {
      Swal.fire("Incomplete Records", "All loaded rows must be valid and complete before submitting.", "warning");
      return;
    }

    let reason = "";
    if (isLockedOrApproved && targetStatus === "draft") {
      const prompt = await Swal.fire({
        title: "Reopen for Authorized Revision",
        input: "text",
        inputLabel: "Authorization Reason (Required)",
        inputPlaceholder: "Enter reason for reopening...",
        showCancelButton: true,
        inputValidator: (v) => (!v || !v.trim() ? "Reason is required" : null),
      });
      if (!prompt.isConfirmed) return;
      reason = prompt.value;
    }

    try {
      const res = await fetch(`${apiRoot}/payroll/attendance-batches/${batch.id}/transition/`, {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ status: targetStatus, reason }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "Failed to update batch status");
      setBatch(data);
      Swal.fire({
        icon: "success",
        title: `Batch ${targetStatus.toUpperCase()}`,
        timer: 1300,
        showConfirmButton: false,
      });
    } catch (err) {
      Swal.fire("Error", err.message, "error");
    }
  };

  const handleDownloadTemplate = async () => {
    try {
      const res = await fetch(`${apiRoot}/payroll/attendance-batches/export-template/?company=${id}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error("Failed to download template");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${company?.name || "Company"}_Attendance_Template.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      Swal.fire("Error", err.message, "error");
    }
  };

  const handleDownloadSheet = async () => {
    try {
      const res = await fetch(`${apiRoot}/payroll/attendance-batches/export-sheet/`, {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          company: Number(id),
          payroll_month: payrollMonth,
          records: rows.map((r) => ({ values: r.values })),
        }),
      });
      if (!res.ok) throw new Error("Failed to export attendance sheet");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${company?.name || "Company"}_Attendance_${payrollMonth}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      Swal.fire("Error", err.message, "error");
    }
  };

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rows.filter((r) => {
      if (rowStatusFilter !== "all" && getRowStatus(r) !== rowStatusFilter) return false;
      if (!q) return true;
      return (
        String(r.employee_name || "").toLowerCase().includes(q) ||
        String(r.employee_code || "").toLowerCase().includes(q) ||
        String(r.hrms_id || "").toLowerCase().includes(q)
      );
    });
  }, [getRowStatus, rowStatusFilter, rows, searchQuery]);

  // Dynamic Totals Footer across filtered rows (never sum Employee Master or Text/Date columns!)
  const columnTotals = useMemo(() => {
    const totals = {};
    activeColumns.forEach((col) => {
      if (
        ["integer", "decimal", "currency"].includes(col.data_type) &&
        !["auto_number", "payroll_result", "employee_master"].includes(col.column_type)
      ) {
        let sum = 0;
        let hasVal = false;
        filteredRows.forEach((r) => {
          const n = parseFloat(r.values?.[col.field_code]);
          if (!isNaN(n)) {
            sum += n;
            hasVal = true;
          }
        });
        if (hasVal) totals[col.field_code] = Math.round(sum * 100) / 100;
      }
    });
    return totals;
  }, [activeColumns, filteredRows]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const paginatedRows = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredRows.slice(start, start + pageSize);
  }, [filteredRows, page]);

  const statusBadgeClass = {
    draft: "bg-slate-100 text-slate-700 border-slate-300",
    submitted: "bg-amber-100 text-amber-800 border-amber-300",
    approved: "bg-emerald-100 text-emerald-800 border-emerald-300",
    locked: "bg-purple-100 text-purple-800 border-purple-300",
  }[batch?.status || "draft"];

  const kpiCards = [
    { label: "Applicable Employees", value: kpiMetrics.applicable, icon: Users, tone: "navy" },
    { label: "Attendance Completed", value: kpiMetrics.completed, icon: CalendarCheck, tone: "green" },
    { label: "Pending Attendance", value: kpiMetrics.pending, icon: Clock, tone: kpiMetrics.pending > 0 ? "amber" : "green" },
    { label: "Total Paid Days", value: kpiMetrics.hasPaidDays ? kpiMetrics.totalPaidDays : "N/A", icon: CheckCircle2, tone: "blue" },
    { label: "Total OT Hours", value: kpiMetrics.hasOt ? kpiMetrics.totalOtHours : "Not Applicable", icon: Clock, tone: "blue" },
    { label: "Total Deductions", value: `₹${kpiMetrics.totalDeductions.toLocaleString("en-IN")}`, icon: IndianRupee, tone: "navy" },
  ];

  return (
    <Base title={null}>
      <div className="space-y-4">
        {/* 1. Dedicated Page Header (Full Company Name, Status, Version, Count) */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-3.5 sm:p-4 space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <button
                type="button"
                onClick={() => navigate("/attendance")}
                className="p-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer shrink-0 mt-0.5"
                title="Back to Attendance Companies"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Building className="w-4 h-4 text-blue-600 shrink-0" />
                  <h1 className="text-base sm:text-lg font-bold text-slate-900 break-words leading-snug">
                    {loading ? "Loading..." : company?.name || "Company"}
                  </h1>
                </div>
                <p className="text-xs font-semibold text-slate-600 mt-0.5">
                  Attendance &amp; Deduction
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border uppercase ${statusBadgeClass}`}>
                {batch?.status || "draft"}
              </span>
              <span className="px-2.5 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200 text-[11px] font-semibold">
                Template v{batch?.template_version || 1}
              </span>
              <span className="px-2.5 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-semibold">
                {rows.length} Employees
              </span>
              {hasUnsavedChanges && (
                <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300 text-[11px] font-bold">
                  Unsaved Changes
                </span>
              )}
            </div>
          </div>

          {isLockedOrApproved && (
            <div className="px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
              <Lock className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
              <span>
                This attendance sheet is <strong>{batch?.status?.toUpperCase()}</strong> and read-only. Use{" "}
                <strong>Authorized Revision</strong> to reopen for edits.
              </span>
            </div>
          )}
        </div>

        {/* 2. Responsive Payroll Period Filter Section */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-3.5 sm:p-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="min-w-0">
              <label className="block font-semibold text-slate-600 mb-1">Payroll Month</label>
              <input
                type="month"
                value={payrollMonth}
                onChange={(e) => {
                  setPayrollMonth(e.target.value);
                  setPage(1);
                }}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-800 font-medium outline-none focus:border-blue-500"
              />
            </div>
            <div className="min-w-0">
              <label className="block font-semibold text-slate-600 mb-1">Period Start</label>
              <input
                type="date"
                value={periodStart}
                onChange={(e) => {
                  setPeriodStart(e.target.value);
                  setHasUnsavedChanges(true);
                }}
                disabled={isLockedOrApproved}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-800 font-medium outline-none focus:border-blue-500 disabled:bg-slate-50"
              />
            </div>
            <div className="min-w-0">
              <label className="block font-semibold text-slate-600 mb-1">Period End</label>
              <input
                type="date"
                value={periodEnd}
                onChange={(e) => {
                  setPeriodEnd(e.target.value);
                  setHasUnsavedChanges(true);
                }}
                disabled={isLockedOrApproved}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-800 font-medium outline-none focus:border-blue-500 disabled:bg-slate-50"
              />
            </div>
          </div>
        </div>

        {/* 3. Attendance KPI Cards + Completion Progress */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-3.5 space-y-3">
          <div className="grid grid-cols-1 min-[420px]:grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2.5">
            {kpiCards.map((k) => {
              const Icon = k.icon;
              const isNavy = k.tone === "navy";
              return (
                <div
                  key={k.label}
                  className={`rounded-lg p-3 border flex items-center justify-between gap-2 min-w-0 ${isNavy ? "bg-slate-900 border-slate-800 text-white" : "bg-slate-50/60 border-slate-200 text-slate-900"
                    }`}
                >
                  <div className="min-w-0">
                    <div className={`text-[10.5px] font-semibold truncate ${isNavy ? "text-slate-300" : "text-slate-500"}`}>
                      {k.label}
                    </div>
                    <div className="text-base sm:text-lg font-extrabold mt-0.5 truncate">{k.value}</div>
                  </div>
                  <Icon className={`w-4 h-4 shrink-0 ${isNavy ? "text-blue-400" : "text-blue-600"}`} />
                </div>
              );
            })}
          </div>

          <div className="flex items-center gap-3 text-xs">
            <span className="font-semibold text-slate-600 whitespace-nowrap">
              Completion: <strong className="text-slate-900">{kpiMetrics.completionPct}%</strong>
            </span>
            <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${kpiMetrics.completionPct >= 100 ? "bg-emerald-600" : "bg-blue-600"
                  }`}
                style={{ width: `${Math.min(100, kpiMetrics.completionPct)}%` }}
              />
            </div>
          </div>
        </div>

        {/* 4. Smart Action Toolbar (State-Aware) */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <input ref={fileInputRef} type="file" accept=".xlsx,.xlsm" onChange={handleExcelFileSelected} className="hidden" />
            <ResponsiveActionBar
              actions={[
                {
                  id: "add_emp",
                  label: "Add Employee",
                  icon: <Plus className="w-3.5 h-3.5" />,
                  primary: true,
                  hidden: isLockedOrApproved,
                  onClick: () => {
                    setEmpLookupCode("");
                    setLookedUpEmp(null);
                    setEmpLookupError("");
                    setShowAddEmpModal(true);
                  },
                  className: "inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-md text-xs font-semibold cursor-pointer",
                },
                {
                  id: "load_all",
                  label: "Load All Applicable",
                  icon: <Users className="w-3.5 h-3.5" />,
                  hidden: isLockedOrApproved,
                  onClick: handleLoadAllEmployees,
                  className: "inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-md text-xs font-semibold cursor-pointer",
                },
                {
                  id: "refresh_emp",
                  label: "Refresh Employee Data",
                  icon: <Users className="w-3.5 h-3.5" />,
                  hidden: isLockedOrApproved,
                  disabled: rows.length === 0,
                  onClick: handleRefreshEmployeeMasterFields,
                  title: "Refresh Employee Master mapped columns without clearing attendance inputs",
                  className: "inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 rounded-md text-xs font-semibold cursor-pointer disabled:opacity-40",
                },
                {
                  id: "upload_excel",
                  label: importingPreview ? "Parsing..." : "Upload Excel",
                  icon: <Upload className="w-3.5 h-3.5" />,
                  hidden: isLockedOrApproved,
                  disabled: importingPreview,
                  onClick: () => fileInputRef.current?.click(),
                  className: "inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-md text-xs font-semibold cursor-pointer disabled:opacity-40",
                },
                {
                  id: "download_sheet",
                  label: "Download Sheet",
                  icon: <Download className="w-3.5 h-3.5" />,
                  primary: isLockedOrApproved,
                  onClick: handleDownloadSheet,
                  className: isLockedOrApproved
                    ? "inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-md text-xs font-semibold cursor-pointer"
                    : "inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 rounded-md text-xs font-semibold cursor-pointer",
                },
                {
                  id: "download_template",
                  label: "Download Template",
                  icon: <FileSpreadsheet className="w-3.5 h-3.5" />,
                  onClick: handleDownloadTemplate,
                  className: "inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 rounded-md text-xs font-semibold cursor-pointer",
                },
              ]}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isLockedOrApproved && (
              <button
                type="button"
                onClick={handleSaveDraft}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-md text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? "Saving..." : "Save Draft"}</span>
              </button>
            )}
            {(!batch || batch.status === "draft") && (
              <button
                type="button"
                onClick={() => handleTransition("submitted")}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-md text-xs font-semibold cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Submit</span>
              </button>
            )}
            {batch?.status === "submitted" && (
              <button
                type="button"
                onClick={() => handleTransition("approved")}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-md text-xs font-semibold cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Approve</span>
              </button>
            )}
            {batch?.status === "approved" && (
              <button
                type="button"
                onClick={() => handleTransition("locked")}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-md text-xs font-semibold cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Lock Sheet</span>
              </button>
            )}
            {isLockedOrApproved && (
              <button
                type="button"
                onClick={() => handleTransition("draft")}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-md text-xs font-semibold cursor-pointer"
              >
                <Unlock className="w-3.5 h-3.5" />
                <span>Authorized Revision</span>
              </button>
            )}
          </div>
        </div>

        {/* 5. Dedicated Table Toolbar + Dynamic Attendance Table / Tablet & Mobile Cards */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="p-3 sm:p-3.5 border-b border-slate-200 bg-slate-50/50 flex flex-col md:flex-row md:items-center justify-between gap-2.5">
            <div className="relative w-full md:w-72">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Search employee code, gate or name..."
                className="w-full pl-8 pr-3 py-1.5 border border-slate-300 rounded-lg bg-white text-xs outline-none focus:border-blue-500"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200 text-xs self-start md:self-auto">
              {[
                { key: "all", label: `All (${rows.length})` },
                { key: "completed", label: "Completed" },
                { key: "pending", label: "Pending" },
                { key: "invalid", label: "Invalid" },
              ].map((chip) => (
                <button
                  key={chip.key}
                  type="button"
                  onClick={() => {
                    setRowStatusFilter(chip.key);
                    setPage(1);
                  }}
                  className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${rowStatusFilter === chip.key ? "bg-white text-blue-700 shadow-2xs" : "text-slate-600"
                    }`}
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </div>

          {/* Tablet & Mobile Expandable Employee Cards (< lg) */}
          <div className="lg:hidden divide-y divide-slate-200">
            {paginatedRows.length === 0 ? (
              <div className="py-10 px-4 text-center text-xs text-slate-500">
                No matching attendance records for {payrollMonth}.
              </div>
            ) : (
              paginatedRows.map((row, localIdx) => {
                const globalIdx = rows.indexOf(row);
                const displayIdx = (page - 1) * pageSize + localIdx;
                const isExpanded = !!expandedCards[row._rowKey];
                const rowStatus = getRowStatus(row);
                const statusPill =
                  rowStatus === "completed"
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : rowStatus === "invalid"
                      ? "bg-rose-50 text-rose-700 border-rose-200"
                      : "bg-amber-50 text-amber-700 border-amber-200";

                const empCols = activeColumns.filter(
                  (c) => c.column_type === "employee_master" || c.column_type === "auto_number"
                );
                const attCols = activeColumns.filter(
                  (c) =>
                    c.column_type !== "employee_master" &&
                    c.column_type !== "auto_number" &&
                    c.column_type !== "payroll_result" &&
                    !String(c.group || "").toLowerCase().includes("deduction")
                );
                const dedCols = activeColumns.filter(
                  (c) =>
                    c.column_type !== "employee_master" &&
                    c.column_type !== "auto_number" &&
                    c.column_type !== "payroll_result" &&
                    String(c.group || "").toLowerCase().includes("deduction")
                );
                const salaryCols = activeColumns.filter((c) => c.column_type === "payroll_result");

                const paidDaysVal = row.values?.paid_days ?? row.values?.payable_mandays ?? "—";
                const otHoursVal = row.values?.ot_hours ?? row.values?.payable_ot ?? "—";

                const renderCardField = (col) => {
                  const fc = col.field_code;
                  const ctype = col.column_type || "manual_input";
                  const dtype = col.data_type || "decimal";
                  const val = row.values?.[fc] ?? "";
                  const isEditable =
                    !isLockedOrApproved && ctype === "manual_input" && col.editable !== false;
                  const isMissingReq =
                    ctype === "manual_input" &&
                    col.required &&
                    (val === undefined || val === null || String(val).trim() === "");

                  return (
                    <div key={fc} className="p-2 rounded-lg border border-slate-200 bg-slate-50/50 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-slate-700">
                          {col.label}
                          {col.required && <span className="text-rose-500 ml-0.5">*</span>}
                        </span>
                        <span className="text-[10px] text-slate-400 uppercase">{col.group}</span>
                      </div>

                      {ctype === "payroll_result" ? (
                        <div className="text-xs italic text-slate-400">Pending Payroll</div>
                      ) : !isEditable ? (
                        <div
                          className={`text-xs font-bold ${ctype === "calculated" ? "text-blue-700" : "text-slate-700"
                            }`}
                        >
                          {val === "" || val === null || val === undefined ? "-" : String(val)}
                        </div>
                      ) : (
                        <input
                          type={dtype === "text" || dtype === "date" ? "text" : "number"}
                          step={dtype === "integer" ? "1" : "any"}
                          value={val}
                          onChange={(e) => handleCellChange(globalIdx, fc, e.target.value)}
                          className={`w-full px-2.5 py-1.5 border rounded-md text-xs bg-white outline-none ${isMissingReq
                            ? "border-rose-400 bg-rose-50/40 focus:border-rose-500"
                            : "border-slate-300 focus:border-blue-500"
                            }`}
                        />
                      )}
                    </div>
                  );
                };

                return (
                  <div key={row._rowKey} className="p-3.5 space-y-3 bg-white">
                    <div className="flex items-start justify-between gap-2">
                      <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 flex-1 min-w-0">
                        {empCols.slice(0, 4).map((col) => {
                          const fc = col.field_code;
                          const ctype = col.column_type;
                          const val = ctype === "auto_number" ? displayIdx + 1 : row.values?.[fc];
                          const isIdentifierEditable =
                            !isLockedOrApproved &&
                            ctype === "employee_master" &&
                            col.editable === true &&
                            ["balaji_emp_code", "hrms_id", "employee_code"].includes(col.field_mapping || fc);

                          return (
                            <div key={fc} className="min-w-0">
                              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 truncate">
                                {col.label}
                              </div>
                              {isIdentifierEditable ? (
                                <input
                                  type="text"
                                  value={val === 0 ? "" : String(val ?? "")}
                                  onChange={(e) => handleCellChange(globalIdx, fc, e.target.value)}
                                  onBlur={(e) => handleInlineIdentifierLookup(globalIdx, e.target.value)}
                                  onKeyDown={(e) => e.key === "Enter" && handleInlineIdentifierLookup(globalIdx, e.target.value)}
                                  placeholder="Code / Gate..."
                                  className="w-full mt-0.5 px-2 py-1 border border-blue-200 rounded text-xs bg-white font-mono outline-none focus:border-blue-500"
                                />
                              ) : (
                                <div className="text-xs font-semibold text-slate-800 truncate mt-0.5">
                                  {val === "" || val === null || val === undefined ? "-" : String(val)}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {(!row.employee_id || row.is_unregistered) && (
                          <span
                            title="Not registered in this company's Employee Master"
                            className="px-2 py-0.5 rounded-full text-[10px] font-bold border bg-amber-100 text-amber-800 border-amber-300"
                          >
                            Not Registered
                          </span>
                        )}
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border capitalize ${statusPill}`}>
                          {rowStatus}
                        </span>
                        {!isLockedOrApproved && (
                          <button
                            type="button"
                            onClick={() => handleRemoveRow(globalIdx)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 rounded-md hover:bg-rose-50 cursor-pointer"
                            title="Remove row"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Quick Summary Strip: Paid Days & OT Hours */}
                    <div className="grid grid-cols-2 gap-2 bg-slate-50 rounded-lg p-2 border border-slate-100 text-xs">
                      <div>
                        <span className="text-[10px] text-slate-400 uppercase font-semibold">Paid Days: </span>
                        <span className="font-bold text-slate-800">{String(paidDaysVal)}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-400 uppercase font-semibold">OT Hours: </span>
                        <span className="font-bold text-blue-700">{String(otHoursVal)}</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setExpandedCards((prev) => ({
                          ...prev,
                          [row._rowKey]: !prev[row._rowKey],
                        }))
                      }
                      className="w-full flex items-center justify-between px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
                    >
                      <span>
                        {isExpanded
                          ? "Hide Attendance, Deductions & Salary"
                          : "Expand Attendance, Deductions & Salary"}
                      </span>
                      {isExpanded ? (
                        <ChevronUp className="w-4 h-4 text-slate-500" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-slate-500" />
                      )}
                    </button>

                    {isExpanded && (
                      <div className="space-y-3 pt-1">
                        {attCols.length > 0 && (
                          <div className="space-y-1.5">
                            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                              Attendance Details
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              {attCols.map(renderCardField)}
                            </div>
                          </div>
                        )}
                        {dedCols.length > 0 && (
                          <div className="space-y-1.5">
                            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                              Deduction Details
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              {dedCols.map(renderCardField)}
                            </div>
                          </div>
                        )}
                        {salaryCols.length > 0 && (
                          <div className="space-y-1.5">
                            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                              Salary / Payroll Results
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              {salaryCols.map(renderCardField)}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          <div className="hidden lg:block overflow-auto max-h-[65vh]">
            <table className="w-full text-xs text-left border-collapse whitespace-nowrap">
              <thead className="sticky top-0 z-20">
                <tr>
                  {groupedHeaders.map((g, i) => {
                    if (g.isSingleMain) {
                      const colWidth = Math.max(80, Number(g.col.width || 110));
                      return (
                        <th
                          key={`main_${g.col.field_code}_${i}`}
                          rowSpan={2}
                          style={{
                            backgroundColor: g.color,
                            color: g.fontColor,
                            minWidth: `${colWidth}px`,
                          }}
                          className="px-2.5 py-2 text-center font-bold border-r border-white/20 text-xs align-middle"
                        >
                          {g.col.label}
                          {g.col.required && <span className="text-rose-300 ml-0.5">*</span>}
                        </th>
                      );
                    }
                    return (
                      <th
                        key={`${g.group}_${i}`}
                        colSpan={g.span}
                        style={{ backgroundColor: g.color, color: g.fontColor }}
                        className="px-3 py-2 text-center font-bold uppercase tracking-wider border-r border-white/20 text-[11px]"
                      >
                        {g.group}
                      </th>
                    );
                  })}
                  {!isLockedOrApproved && (
                    <th
                      rowSpan={2}
                      className="px-2 py-2 bg-slate-700 text-white text-center font-bold text-[11px] align-middle"
                    >
                      Action
                    </th>
                  )}
                </tr>
                <tr className="border-b border-slate-200 bg-white">
                  {activeColumns
                    .filter((col) => (col.group || "").trim() !== "")
                    .map((col) => {
                      const bg = getAttColColor(col);
                      const colWidth = Math.max(80, Number(col.width || 110));
                      return (
                        <th
                          key={col.field_code}
                          style={{
                            backgroundColor: `${bg}18`,
                            color: "#0f172a",
                            minWidth: `${colWidth}px`,
                          }}
                          className="px-2.5 py-2 font-bold border-r border-slate-200 text-xs"
                        >
                          {col.label}
                          {col.required && <span className="text-rose-600 ml-0.5">*</span>}
                        </th>
                      );
                    })}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginatedRows.length === 0 ? (
                  <tr>
                    <td colSpan={activeColumns.length + 1} className="px-4 py-10 text-center text-slate-500">
                      No matching attendance records for {payrollMonth}.
                    </td>
                  </tr>
                ) : (
                  paginatedRows.map((row, localIdx) => {
                    const globalIdx = rows.indexOf(row);
                    const displayIdx = (page - 1) * pageSize + localIdx;
                    const isUnreg = !row.employee_id || row.is_unregistered;
                    return (
                      <tr key={row._rowKey} className={isUnreg ? "bg-amber-50/40 hover:bg-amber-50/70" : "hover:bg-slate-50/70"}>
                        {activeColumns.map((col) => {
                          const fc = col.field_code;
                          const ctype = col.column_type || "manual_input";
                          const dtype = col.data_type || "decimal";
                          const val = row.values?.[fc] ?? "";
                          const stickyStyle = undefined;
                          const stickyCls = "";
                          const isIdentifierEditable =
                            !isLockedOrApproved &&
                            ctype === "employee_master" &&
                            col.editable === true &&
                            ["balaji_emp_code", "hrms_id", "employee_code"].includes(col.field_mapping || fc);
                          const isEditable =
                            !isLockedOrApproved && ctype === "manual_input" && col.editable !== false;
                          const isMissingReq =
                            ctype === "manual_input" &&
                            col.required &&
                            (val === undefined || val === null || String(val).trim() === "");

                          if (isIdentifierEditable) {
                            return (
                              <td key={fc} style={stickyStyle} className={`px-1.5 py-1 border-r border-slate-100 ${stickyCls}`}>
                                <input
                                  type="text"
                                  value={val === 0 ? "" : String(val ?? "")}
                                  onChange={(e) => handleCellChange(globalIdx, fc, e.target.value)}
                                  onBlur={(e) => handleInlineIdentifierLookup(globalIdx, e.target.value)}
                                  onKeyDown={(e) => e.key === "Enter" && handleInlineIdentifierLookup(globalIdx, e.target.value)}
                                  placeholder="Code / Gate..."
                                  className="w-full px-2 py-1 border border-blue-200 rounded text-xs bg-white font-mono outline-none focus:border-blue-500"
                                />
                              </td>
                            );
                          }

                          if (ctype === "auto_number") {
                            return (
                              <td
                                key={fc}
                                style={stickyStyle}
                                className={`px-2.5 py-1.5 text-center text-slate-500 border-r border-slate-100 ${stickyCls}`}
                              >
                                <div className="flex items-center justify-center gap-1">
                                  <span>{displayIdx + 1}</span>
                                  {isUnreg && (
                                    <span
                                      title="Not registered in this company"
                                      className="px-1.5 py-0.5 text-[9px] font-bold bg-amber-100 text-amber-800 border border-amber-300 rounded"
                                    >
                                      Unreg
                                    </span>
                                  )}
                                </div>
                              </td>
                            );
                          }
                          if (ctype === "payroll_result") {
                            return (
                              <td
                                key={fc}
                                className="px-2.5 py-1.5 text-right text-slate-400 italic border-r border-slate-100 bg-slate-50/50"
                              >
                                Pending Payroll
                              </td>
                            );
                          }
                          if (!isEditable) {
                            const isEmptyVal = val === "" || val === null || val === undefined;
                            const showNotFetched = isUnreg && ctype === "employee_master" && isEmptyVal;
                            return (
                              <td
                                key={fc}
                                style={stickyStyle}
                                className={`px-2.5 py-1.5 border-r border-slate-100 ${ctype === "calculated"
                                  ? "text-right font-bold text-slate-900 bg-blue-50/30"
                                  : showNotFetched
                                    ? "text-amber-700 italic text-[11px] bg-amber-50/60"
                                    : "text-slate-700 font-medium"
                                  } ${stickyCls}`}
                                title={showNotFetched ? "Could not be fetched — employee not registered in this company" : ""}
                              >
                                {showNotFetched ? "Not Fetched" : isEmptyVal ? "-" : String(val)}
                              </td>
                            );
                          }
                          return (
                            <td key={fc} className="px-1.5 py-1 border-r border-slate-100">
                              <input
                                type={dtype === "text" || dtype === "date" ? "text" : "number"}
                                step={dtype === "integer" ? "1" : "any"}
                                value={val}
                                onChange={(e) => handleCellChange(globalIdx, fc, e.target.value)}
                                title={isMissingReq ? `${col.label} is required` : ""}
                                className={`w-full px-2 py-1 border rounded text-xs bg-white outline-none text-right ${isMissingReq
                                  ? "border-rose-400 bg-rose-50/40 focus:border-rose-500"
                                  : "border-slate-200 focus:border-blue-500"
                                  }`}
                              />
                            </td>
                          );
                        })}
                        {!isLockedOrApproved && (
                          <td className="px-2 py-1 text-center">
                            <button
                              type="button"
                              onClick={() => handleRemoveRow(globalIdx, row.employee_name)}
                              className="p-1 text-rose-500 hover:bg-rose-50 rounded cursor-pointer"
                              title="Remove row"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
              {filteredRows.length > 0 && (
                <tfoot className="bg-slate-100 border-t-2 border-slate-300 font-bold text-slate-900">
                  <tr>
                    {activeColumns.map((col, idx) => (
                      <td
                        key={`tot_${col.field_code}`}
                        className={`px-2.5 py-2 border-r border-slate-200 ${idx === 0 ? "text-left" : "text-right"
                          }`}
                      >
                        {idx === 0
                          ? `TOTAL (${filteredRows.length})`
                          : columnTotals[col.field_code] !== undefined
                            ? columnTotals[col.field_code].toLocaleString("en-IN")
                            : ""}
                      </td>
                    ))}
                    {!isLockedOrApproved && <td className="px-2 py-2" />}
                  </tr>
                </tfoot>
              )}
            </table>
          </div>

          {totalPages > 1 && (
            <div className="px-4 py-2.5 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
              <span>
                Page {page} of {totalPages} ({filteredRows.length} records)
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-2.5 py-1 border border-slate-300 rounded disabled:opacity-40 cursor-pointer"
                >
                  Prev
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-2.5 py-1 border border-slate-300 rounded disabled:opacity-40 cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Add Employee Lookup Modal */}
        {showAddEmpModal && (
          <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
            <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md p-5 space-y-4 text-xs">
              <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
                <h3 className="text-sm font-bold text-slate-900">Add Employee to Attendance</h3>
                <button type="button" onClick={() => setShowAddEmpModal(false)} className="text-slate-400 hover:text-slate-700">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={empLookupCode}
                  onChange={(e) => setEmpLookupCode(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleLookupEmployee()}
                  placeholder="Enter Employee Code or Gate/HRMS ID..."
                  className="flex-1 px-3 py-1.5 border border-slate-300 rounded-md"
                />
                <button
                  type="button"
                  onClick={handleLookupEmployee}
                  disabled={lookingUpEmp}
                  className="px-3 py-1.5 bg-blue-600 text-white rounded-md font-semibold cursor-pointer"
                >
                  {lookingUpEmp ? "..." : "Fetch"}
                </button>
              </div>
              {empLookupError && (
                <div className="p-2.5 bg-amber-50 border border-amber-200 text-amber-900 rounded-md flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold">{empLookupError}</div>
                    <div className="text-[11px] text-amber-700 mt-0.5">
                      You can still add this person to the sheet — they will be marked as{" "}
                      <strong>Not Registered</strong> and unfetched fields will be flagged.
                    </div>
                  </div>
                </div>
              )}
              {lookedUpEmp && (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
                  <div className="font-bold text-slate-900">{lookedUpEmp.name}</div>
                  <div className="text-slate-600">
                    Code: <span className="font-mono">{lookedUpEmp.balaji_emp_code}</span> | Gate/HRMS:{" "}
                    <span className="font-mono">{lookedUpEmp.hrms_id || "-"}</span>
                  </div>
                  <div className="text-slate-600">
                    {lookedUpEmp.department || "-"} • {lookedUpEmp.designation || "-"} • {lookedUpEmp.category || "-"}
                  </div>
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button type="button" onClick={() => setShowAddEmpModal(false)} className="px-3 py-1.5 border border-slate-300 rounded-md font-semibold">
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!lookedUpEmp && !empLookupCode.trim()}
                  onClick={handleConfirmAddEmployee}
                  className={`px-4 py-1.5 text-white rounded-md font-semibold disabled:opacity-40 cursor-pointer ${
                    lookedUpEmp ? "bg-emerald-600 hover:bg-emerald-700" : "bg-amber-600 hover:bg-amber-700"
                  }`}
                >
                  {lookedUpEmp ? "Add to Sheet" : "Add Unregistered"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Interactive Excel Import Preview Modal */}
        {importPreview && (
          <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
            <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-3xl max-h-[90vh] overflow-y-auto p-5 space-y-4 text-xs">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <h3 className="text-sm font-bold text-slate-900">Excel Import Preview</h3>
                <button type="button" onClick={() => setImportPreview(null)} className="text-slate-400 hover:text-slate-700">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                <div className="p-2.5 bg-slate-50 rounded border border-slate-200">
                  <div className="text-slate-500">Total Rows</div>
                  <div className="text-base font-bold">{importPreview.summary?.total_rows || 0}</div>
                </div>
                <div className="p-2.5 bg-emerald-50 rounded border border-emerald-200">
                  <div className="text-emerald-700">Valid Matched</div>
                  <div className="text-base font-bold text-emerald-800">{importPreview.summary?.valid_count || 0}</div>
                </div>
                <div className="p-2.5 bg-amber-50 rounded border border-amber-200">
                  <div className="text-amber-700">Unmatched</div>
                  <div className="text-base font-bold text-amber-800">{importPreview.summary?.unmatched_count || 0}</div>
                </div>
                <div className="p-2.5 bg-blue-50 rounded border border-blue-200">
                  <div className="text-blue-700">Duplicates</div>
                  <div className="text-base font-bold text-blue-800">{importPreview.summary?.duplicate_count || 0}</div>
                </div>
                <div className="p-2.5 bg-rose-50 rounded border border-rose-200">
                  <div className="text-rose-700">Invalid</div>
                  <div className="text-base font-bold text-rose-800">{importPreview.summary?.invalid_count || 0}</div>
                </div>
              </div>

              {importPreview.unmatched_employees?.length > 0 && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg space-y-1">
                  <div className="font-bold text-amber-900">Unmatched Employees ({importPreview.unmatched_employees.length})</div>
                  <div className="max-h-28 overflow-y-auto text-[11px] text-amber-800">
                    {importPreview.unmatched_employees.map((u, i) => (
                      <div key={i}>• {u.identifier} — {u.reason}</div>
                    ))}
                  </div>
                </div>
              )}

              {importPreview.validation_errors?.length > 0 && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg space-y-1">
                  <div className="font-bold text-rose-900">Validation Errors ({importPreview.validation_errors.length})</div>
                  <div className="max-h-28 overflow-y-auto text-[11px] text-rose-800">
                    {importPreview.validation_errors.map((ve, i) => (
                      <div key={i}>• {ve.identifier} ({ve.employee_name}): {ve.errors.join("; ")}</div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button type="button" onClick={() => setImportPreview(null)} className="px-4 py-1.5 border border-slate-300 rounded-md font-semibold">
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmImport}
                  disabled={(importPreview.matched_rows || []).length === 0}
                  className="px-4 py-1.5 bg-emerald-600 text-white rounded-md font-semibold disabled:opacity-40 cursor-pointer"
                >
                  Import {(importPreview.matched_rows || []).length} Matched Rows
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </Base>
  );
}
