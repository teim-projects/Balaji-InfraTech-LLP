import React, { useEffect, useMemo, useState } from "react";
import Swal from "sweetalert2";
import {
  CalendarCheck,
  Plus,
  RotateCcw,
  Trash2,
  Save,
  X,
  Edit3,
  Sparkles,
  History,
  EyeOff,
} from "lucide-react";
import { DEFAULT_ATTENDANCE_HEADINGS, getAttColColor } from "../../utils/attendanceTemplateDefaults";

const COLUMN_TYPES = [
  { value: "auto_number", label: "Auto Number" },
  { value: "employee_master", label: "Employee Master" },
  { value: "company_config", label: "Company Configuration" },
  { value: "manual_input", label: "Manual Input" },
  { value: "calculated", label: "Calculated Field" },
  { value: "payroll_result", label: "Payroll Result (Future)" },
];

const DATA_TYPES = [
  { value: "text", label: "Text" },
  { value: "integer", label: "Integer" },
  { value: "decimal", label: "Decimal" },
  { value: "currency", label: "Currency (₹)" },
  { value: "date", label: "Date" },
];

const EMPLOYEE_MASTER_MAPPINGS = [
  { value: "balaji_emp_code", label: "Employee Code (balaji_emp_code)" },
  { value: "hrms_id", label: "Gate No. / HRMS ID (hrms_id)" },
  { value: "name", label: "Full Name (name)" },
  { value: "company_name", label: "Company / Site (company_name)" },
  { value: "department", label: "Department (department)" },
  { value: "designation", label: "Designation (designation)" },
  { value: "category", label: "Category (category)" },
  { value: "calculation_days", label: "Default Calculation Days (calculation_days)" },
  { value: "sex", label: "Gender (sex)" },
  { value: "doj", label: "Date of Joining (doj)" },
  { value: "mobile_no", label: "Mobile Number (mobile_no)" },
  { value: "uan_no", label: "UAN Number (uan_no)" },
  { value: "esic_no", label: "ESIC Number (esic_no)" },
  { value: "qualification", label: "Qualification (qualification)" },
  { value: "basic", label: "Basic Salary (basic)" },
  { value: "hra", label: "HRA (hra)" },
  { value: "da", label: "DA (da)" },
  { value: "cca_site_allowance", label: "CCA / Site Allowance (cca_site_allowance)" },
  { value: "transport_allowance", label: "Transport Allowance (transport_allowance)" },
  { value: "attendance_bonus", label: "Attendance Bonus (attendance_bonus)" },
  { value: "bonus", label: "Bonus (bonus)" },
  { value: "leave_encashment", label: "Leave Encashment (leave_encashment)" },
  { value: "gross_salary", label: "Gross Salary (gross_salary)" },
  { value: "ctc", label: "Monthly CTC (ctc)" },
];

const COMPANY_CONFIG_MAPPINGS = [
  { value: "standard_hours", label: "Standard Working Hours (standard_hours)" },
  { value: "canteen_rate", label: "Canteen Daily Rate (canteen_rate)" },
  { value: "monthly_threshold", label: "Monthly Days Threshold (monthly_threshold)" },
  { value: "extra_day_ot_factor", label: "Extra Day OT Factor (extra_day_ot_factor)" },
];

const EMPTY_COLUMN = {
  id: "",
  field_code: "",
  label: "",
  group: "ATTENDANCE DATA",
  column_type: "manual_input",
  data_type: "decimal",
  field_mapping: "",
  default_value: "0",
  decimal_precision: 2,
  required: false,
  visible: true,
  editable: true,
  width: 120,
  color: "#2563eb",
  font_color: "#ffffff",
  font_size: 11,
  text_align: "right",
  status: "active",
  formula_expression: "",
};

function toFieldCode(label) {
  return String(label || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

export default function AttendanceTemplateBuilder({
  companyId,
  companyName,
  columns,
  setColumns,
  baseApi,
  token,
  onSaved,
}) {
  const apiRoot = useMemo(() => baseApi.replace(/\/$/, ""), [baseApi]);
  const headers = useMemo(
    () => ({
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    }),
    [token]
  );

  const [quickLabel, setQuickLabel] = useState("");
  const [quickGroup, setQuickGroup] = useState("ATTENDANCE DATA");
  const [quickColor, setQuickColor] = useState("#2563eb");
  const [saving, setSaving] = useState(false);

  const [draggedIdx, setDraggedIdx] = useState(null);
  const [dragOverIdx, setDragOverIdx] = useState(null);

  const [showColModal, setShowColModal] = useState(false);
  const [editingIdx, setEditingIdx] = useState(null);
  const [colForm, setColForm] = useState(EMPTY_COLUMN);

  const [versions, setVersions] = useState([]);
  const [showVersions, setShowVersions] = useState(false);

  useEffect(() => {
    if (!companyId) return;
    fetch(`${apiRoot}/payroll/attendance-batches/template-versions/?company=${companyId}`, { headers })
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => setVersions(Array.isArray(d) ? d : []))
      .catch(() => setVersions([]));
  }, [apiRoot, companyId, headers]);

  const handleQuickAdd = () => {
    const trimmed = quickLabel.trim();
    if (!trimmed) return;
    const code = toFieldCode(trimmed) || `col_${Date.now()}`;
    const norm = trimmed.toLowerCase().replace(/[^a-z0-9]/g, "");
    let inferred = {
      column_type: "manual_input",
      data_type: "decimal",
      field_mapping: "",
      default_value: "0",
      editable: true,
    };
    if (["srno", "sno", "serialno"].includes(norm)) {
      inferred = { column_type: "auto_number", data_type: "integer", field_mapping: "", default_value: "", editable: false };
    } else if (["gateno", "hrmsid", "gate", "biometricid"].includes(norm)) {
      inferred = { column_type: "employee_master", data_type: "text", field_mapping: "hrms_id", default_value: "", editable: false };
    } else if (["balajiempcode", "empcode", "employeecode", "empid"].includes(norm)) {
      inferred = { column_type: "employee_master", data_type: "text", field_mapping: "balaji_emp_code", default_value: "", editable: true };
    } else if (["name", "employeename", "fullname"].includes(norm)) {
      inferred = { column_type: "employee_master", data_type: "text", field_mapping: "name", default_value: "", editable: false };
    } else if (["8hrs", "4hrs", "dutysalary", "otsalary", "netsalary"].includes(norm)) {
      inferred = { column_type: "payroll_result", data_type: "currency", field_mapping: "", default_value: "Pending Payroll", editable: false };
    } else if (["remark", "remarks"].includes(norm)) {
      inferred = { column_type: "manual_input", data_type: "text", field_mapping: "", default_value: "", editable: true };
    }

    setColumns((prev) => [
      ...prev,
      {
        ...EMPTY_COLUMN,
        ...inferred,
        id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        field_code: code,
        label: trimmed,
        group: quickGroup.trim() || "CUSTOM",
        color: quickColor || "#2563eb",
      },
    ]);
    setQuickLabel("");
  };

  const openAddModal = () => {
    setEditingIdx(null);
    setColForm({
      ...EMPTY_COLUMN,
      id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    });
    setShowColModal(true);
  };

  const openEditModal = (col, idx) => {
    setEditingIdx(idx);
    setColForm({
      ...EMPTY_COLUMN,
      ...col,
      field_code: col.field_code || toFieldCode(col.label),
    });
    setShowColModal(true);
  };

  const handleSaveColumnModal = (e) => {
    e.preventDefault();
    if (!colForm.label.trim()) {
      Swal.fire("Validation", "Heading Name is required.", "warning");
      return;
    }
    const finalCode = (colForm.field_code || toFieldCode(colForm.label))
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, "_")
      .replace(/^_+|_+$/g, "");
    if (!finalCode) {
      Swal.fire("Validation", "Unique Internal Field Code is required.", "warning");
      return;
    }
    const duplicate = columns.some(
      (c, i) => i !== editingIdx && (c.field_code || toFieldCode(c.label)) === finalCode
    );
    if (duplicate) {
      Swal.fire("Validation", `Field code "${finalCode}" is already used by another column.`, "warning");
      return;
    }
    const isIdentifierCol =
      colForm.column_type === "employee_master" &&
      ["balaji_emp_code", "hrms_id"].includes(colForm.field_mapping);
    const isTextOrDate = ["text", "date"].includes(colForm.data_type) || colForm.column_type === "employee_master";
    const normalized = {
      ...colForm,
      field_code: finalCode,
      label: colForm.label.trim(),
      group: (colForm.group || "").trim(),
      editable:
        colForm.column_type === "manual_input" || isIdentifierCol
          ? Boolean(colForm.editable)
          : false,
      default_value:
        colForm.column_type === "payroll_result"
          ? "Pending Payroll"
          : isTextOrDate && String(colForm.default_value) === "0"
          ? ""
          : colForm.default_value,
    };
    setColumns((prev) => {
      if (editingIdx !== null && editingIdx >= 0) {
        const oldCode = prev[editingIdx]?.field_code || toFieldCode(prev[editingIdx]?.label);
        const renameRegex = oldCode && oldCode !== finalCode ? new RegExp(`\\b${oldCode}\\b`, "g") : null;
        return prev.map((c, i) => {
          if (i === editingIdx) return normalized;
          if (renameRegex && c.formula_expression) {
            return { ...c, formula_expression: c.formula_expression.replace(renameRegex, finalCode) };
          }
          return c;
        });
      }
      return [...prev, normalized];
    });
    setShowColModal(false);
    Swal.fire({
      toast: true,
      position: "top-end",
      icon: "success",
      title: "Changes applied",
      timer: 1400,
      showConfirmButton: false,
    });
  };

  const handleLoadAnantapurReference = async () => {
    try {
      const res = await fetch(`${apiRoot}/payroll/attendance-batches/anantapur-reference/`, { headers });
      if (!res.ok) throw new Error("Failed to load reference template");
      const data = await res.json();
      setColumns(data.columns || []);
      Swal.fire({
        icon: "info",
        title: "Anantapur Reference Loaded",
        text: "Review or customize columns, then click Save Template to persist for this company.",
        timer: 1800,
        showConfirmButton: false,
      });
    } catch (err) {
      Swal.fire("Error", err.message, "error");
    }
  };

  const handleSaveTemplate = async () => {
    if (!companyId) return;
    setSaving(true);
    try {
      const res = await fetch(`${apiRoot}/payroll/attendance-batches/validate-and-save-template/`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          company: Number(companyId),
          columns,
          change_summary: `Updated attendance template (${columns.length} columns)`,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || "Failed to validate and save attendance template");
      }
      setColumns(data.columns || columns);
      if (data.version) {
        setVersions((prev) => [data.version, ...prev]);
      }
      if (onSaved) onSaved(data.columns || columns);
      Swal.fire({
        icon: "success",
        title: "Attendance Template Saved",
        text: `Saved template v${data.version?.version_number || 1} for ${companyName}.`,
        timer: 1500,
        showConfirmButton: false,
      });
    } catch (err) {
      Swal.fire("Template Validation Error", err.message, "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs p-4 sm:p-5 space-y-4">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            <CalendarCheck className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-bold text-slate-900">
              Attendance Template — {companyName}
            </h2>
            <p className="text-xs text-slate-400">
              Configure columns, field mappings, typed background formulas, formatting, and drag-and-drop order.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => setShowVersions((p) => !p)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg border border-slate-200 cursor-pointer"
          >
            <History className="w-3.5 h-3.5" />
            <span>Versions ({versions.length})</span>
          </button>
          <button
            type="button"
            onClick={handleLoadAnantapurReference}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Anantapur 17-Col Reference</span>
          </button>
          <button
            type="button"
            onClick={() => setColumns(DEFAULT_ATTENDANCE_HEADINGS)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
          <button
            type="button"
            onClick={() => setColumns([])}
            disabled={columns.length === 0}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer disabled:opacity-35"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear</span>
          </button>
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Column</span>
          </button>
          <button
            type="button"
            onClick={handleSaveTemplate}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? "Saving..." : "Save Template"}</span>
          </button>
        </div>
      </div>

      {/* Version History Drawer */}
      {showVersions && (
        <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2 text-xs">
          <div className="font-bold text-slate-800">Template Version History</div>
          {versions.length === 0 ? (
            <div className="text-slate-500">No saved versions yet. Click Save Template to create v1.</div>
          ) : (
            <div className="max-h-40 overflow-y-auto divide-y divide-slate-200">
              {versions.map((v) => (
                <div key={v.id} className="py-1.5 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-bold text-blue-700">v{v.version_number}</span>{" "}
                    <span className="text-slate-700">{v.change_summary}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-slate-400">{new Date(v.created_at).toLocaleString()}</span>
                    <button
                      type="button"
                      onClick={() => setColumns(v.columns || [])}
                      className="px-2 py-0.5 bg-white border border-slate-300 rounded text-[11px] font-semibold hover:bg-slate-100 cursor-pointer"
                    >
                      Load
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Quick Add Heading Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
        <input
          type="text"
          value={quickLabel}
          onChange={(e) => setQuickLabel(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), handleQuickAdd())}
          placeholder="Quick add heading (e.g. Paid Days, OT Hours, Canteen Charges)..."
          className="flex-1 h-9 px-3 bg-slate-50/70 focus:bg-white border border-slate-200 rounded-lg text-xs outline-none focus:border-blue-500"
        />
        <input
          type="text"
          value={quickGroup}
          onChange={(e) => setQuickGroup(e.target.value)}
          placeholder="Section / Group..."
          className="sm:w-44 h-9 px-3 bg-slate-50/70 focus:bg-white border border-slate-200 rounded-lg text-xs outline-none focus:border-blue-500"
        />
        <label className="h-9 px-3 bg-slate-50/70 border border-slate-200 rounded-lg flex items-center justify-between sm:justify-center gap-2 cursor-pointer shrink-0">
          <span className="w-3.5 h-3.5 rounded-full ring-1 ring-black/10" style={{ backgroundColor: quickColor }} />
          <span className="text-xs font-medium text-slate-600">Color</span>
          <input type="color" value={quickColor} onChange={(e) => setQuickColor(e.target.value)} className="sr-only" />
        </label>
        <button
          type="button"
          onClick={handleQuickAdd}
          disabled={!quickLabel.trim()}
          className="h-9 px-4 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg disabled:opacity-40 cursor-pointer shrink-0"
        >
          Quick Add
        </button>
      </div>

      {/* Interactive Table Preview */}
      {columns.length === 0 ? (
        <div className="text-center py-12 bg-slate-50/60 rounded-xl border border-dashed border-slate-200 space-y-2">
          <CalendarCheck className="w-8 h-8 mx-auto text-slate-300" />
          <p className="text-sm font-semibold text-slate-600">No attendance columns configured</p>
          <p className="text-xs text-slate-400">
            Click <strong>Add Column</strong>, <strong>Anantapur 17-Col Reference</strong>, or <strong>Reset</strong>.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200/90 bg-white">
          <table className="w-full text-left text-xs whitespace-nowrap border-collapse">
            <thead className="border-b border-slate-200">
              <tr className="divide-x divide-slate-100">
                {columns.map((col, idx) => {
                  const isDragging = draggedIdx === idx;
                  const isDragOver = dragOverIdx === idx && draggedIdx !== idx;
                  const colColor = getAttColColor(col);
                  const fieldCode = col.field_code || toFieldCode(col.label);
                  return (
                    <th
                      key={col.id || `${fieldCode}_${idx}`}
                      draggable
                      onDragStart={(e) => {
                        setDraggedIdx(idx);
                        e.dataTransfer.effectAllowed = "move";
                        e.dataTransfer.setData("text/plain", String(idx));
                      }}
                      onDragOver={(e) => {
                        e.preventDefault();
                        if (dragOverIdx !== idx) setDragOverIdx(idx);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        const src = draggedIdx !== null ? draggedIdx : parseInt(e.dataTransfer.getData("text/plain"), 10);
                        if (!isNaN(src) && src !== idx) {
                          setColumns((prev) => {
                            const next = [...prev];
                            const [moved] = next.splice(src, 1);
                            next.splice(idx, 0, moved);
                            return next;
                          });
                        }
                        setDraggedIdx(null);
                        setDragOverIdx(null);
                      }}
                      onDragEnd={() => {
                        setDraggedIdx(null);
                        setDragOverIdx(null);
                      }}
                      style={{
                        backgroundColor: isDragOver ? `${colColor}28` : `${colColor}14`,
                        minWidth: `${Math.max(170, Number(col.width || 170))}px`,
                      }}
                      className={`px-3 py-2.5 align-top transition-all select-none ${
                        isDragging ? "opacity-40" : isDragOver ? "ring-2 ring-inset ring-blue-400" : ""
                      } ${col.status === "inactive" ? "opacity-50" : ""}`}
                    >
                      <div className="flex items-center justify-between gap-1 mb-1">
                        <span className="text-[10px] font-bold uppercase tracking-wide truncate" style={{ color: colColor }}>
                          {col.group || ""}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          {col.visible === false && <EyeOff className="w-3 h-3 text-slate-400" title="Hidden column" />}
                          <button
                            type="button"
                            onClick={() => openEditModal(col, idx)}
                            title="Configure Column"
                            className="p-1 rounded bg-white/80 hover:bg-white text-slate-700 cursor-pointer"
                          >
                            <Edit3 className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setColumns((prev) => prev.filter((_, i) => i !== idx))}
                            title="Remove Column"
                            className="p-1 rounded hover:bg-rose-50 text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                      <div className="font-bold text-slate-900 text-xs truncate">{col.label}</div>
                      <div className="flex items-center gap-1.5 mt-1 text-[10px]">
                        <span className="font-mono text-slate-500">{fieldCode}</span>
                        <span className="px-1.5 py-0.5 rounded bg-white/90 border border-slate-200 text-slate-600 capitalize">
                          {(col.column_type || "manual_input").replace("_", " ")}
                        </span>
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {[1, 2].map((r) => (
                <tr key={r} className="divide-x divide-slate-100 text-slate-400">
                  {columns.map((col, idx) => (
                    <td key={`${r}_${idx}`} className="px-3 py-2 text-xs">
                      {col.column_type === "auto_number"
                        ? r
                        : col.column_type === "payroll_result"
                        ? "Pending Payroll"
                        : col.column_type === "calculated"
                        ? `= ${col.formula_expression || "0"}`
                        : "—"}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Add / Edit Column Configuration Modal */}
      {showColModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveColumnModal}
            className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-5 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-sm font-bold text-slate-900">
                {editingIdx !== null ? `Edit Column: ${colForm.label}` : "Add Attendance Column"}
              </h3>
              <button type="button" onClick={() => setShowColModal(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Heading Name *</label>
                <input
                  type="text"
                  required
                  value={colForm.label}
                  onChange={(e) => {
                    const val = e.target.value;
                    setColForm((p) => ({
                      ...p,
                      label: val,
                      field_code: editingIdx === null && !p.field_code ? toFieldCode(val) : p.field_code,
                    }));
                  }}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-md"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Unique Field Code *</label>
                <input
                  type="text"
                  required
                  value={colForm.field_code}
                  onChange={(e) =>
                    setColForm((p) => ({
                      ...p,
                      field_code: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "_"),
                    }))
                  }
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-md font-mono bg-white text-slate-800"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Section / Group</label>
                <input
                  type="text"
                  value={colForm.group}
                  onChange={(e) => setColForm((p) => ({ ...p, group: e.target.value }))}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-md"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Column Type</label>
                <select
                  value={colForm.column_type}
                  onChange={(e) => {
                    const ctype = e.target.value;
                    setColForm((p) => ({
                      ...p,
                      column_type: ctype,
                      data_type: ctype === "employee_master" ? "text" : p.data_type,
                      default_value: ctype === "employee_master" || ctype === "auto_number" ? "" : p.default_value,
                    }));
                  }}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-md bg-white"
                >
                  {COLUMN_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>{t.label}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Data Type</label>
                <select
                  value={colForm.data_type}
                  onChange={(e) => {
                    const dtype = e.target.value;
                    setColForm((p) => ({
                      ...p,
                      data_type: dtype,
                      default_value:
                        ["text", "date"].includes(dtype) && String(p.default_value) === "0" ? "" : p.default_value,
                    }));
                  }}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-md bg-white"
                >
                  {DATA_TYPES.map((d) => (
                    <option key={d.value} value={d.value}>{d.label}</option>
                  ))}
                </select>
              </div>

              {!["text", "date"].includes(colForm.data_type) && (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Decimal Precision</label>
                  <input
                    type="number"
                    min={0}
                    max={4}
                    value={colForm.decimal_precision}
                    onChange={(e) => setColForm((p) => ({ ...p, decimal_precision: Number(e.target.value || 0) }))}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-md"
                  />
                </div>
              )}

              {colForm.column_type === "employee_master" && (
                <div className="sm:col-span-2 lg:col-span-3">
                  <label className="block font-semibold text-slate-700 mb-1">Employee Master Field Mapping</label>
                  <select
                    value={colForm.field_mapping}
                    onChange={(e) => setColForm((p) => ({ ...p, field_mapping: e.target.value }))}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-md bg-white"
                  >
                    <option value="">-- Select Employee Attribute --</option>
                    {EMPLOYEE_MASTER_MAPPINGS.map((m) => (
                      <option key={m.value} value={m.value}>{m.label}</option>
                    ))}
                  </select>
                </div>
              )}

              {colForm.column_type === "company_config" && (
                <div className="sm:col-span-2 lg:col-span-3">
                  <label className="block font-semibold text-slate-700 mb-1">Company / Policy Variable Mapping</label>
                  <select
                    value={colForm.field_mapping}
                    onChange={(e) => setColForm((p) => ({ ...p, field_mapping: e.target.value }))}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-md bg-white"
                  >
                    <option value="">-- Select Policy Variable --</option>
                    {COMPANY_CONFIG_MAPPINGS.map((m) => (
                      <option key={m.value} value={m.value}>{m.label}</option>
                    ))}
                  </select>
                </div>
              )}

              {colForm.column_type === "calculated" && (
                <div className="sm:col-span-2 lg:col-span-3">
                  <label className="block font-semibold text-slate-700 mb-1">
                    Formula Expression (type expression without &quot;=&quot;)
                  </label>
                  <textarea
                    rows={2}
                    value={colForm.formula_expression}
                    onChange={(e) => setColForm((p) => ({ ...p, formula_expression: e.target.value }))}
                    placeholder="e.g. other_deduction + shoes_deduction + rashan + room_rent + light_bill + lpg"
                    className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono text-xs"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Available field codes:{" "}
                    <span className="font-mono">
                      {columns
                        .map((c) => c.field_code || toFieldCode(c.label))
                        .filter((fc) => fc && fc !== colForm.field_code)
                        .join(", ")}
                      , standard_hours, canteen_rate, monthly_threshold
                    </span>
                  </p>
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Default Value</label>
                <input
                  type="text"
                  value={colForm.default_value}
                  onChange={(e) => setColForm((p) => ({ ...p, default_value: e.target.value }))}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-md"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Column Width (px)</label>
                <input
                  type="number"
                  min={60}
                  max={400}
                  value={colForm.width}
                  onChange={(e) => setColForm((p) => ({ ...p, width: Number(e.target.value || 120) }))}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-md"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Text Alignment</label>
                <select
                  value={colForm.text_align}
                  onChange={(e) => setColForm((p) => ({ ...p, text_align: e.target.value }))}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-md bg-white"
                >
                  <option value="left">Left</option>
                  <option value="center">Center</option>
                  <option value="right">Right</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Header Background</label>
                <input
                  type="color"
                  value={colForm.color}
                  onChange={(e) => setColForm((p) => ({ ...p, color: e.target.value }))}
                  className="w-full h-8 border border-slate-300 rounded-md cursor-pointer"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Header Font Color</label>
                <input
                  type="color"
                  value={colForm.font_color}
                  onChange={(e) => setColForm((p) => ({ ...p, font_color: e.target.value }))}
                  className="w-full h-8 border border-slate-300 rounded-md cursor-pointer"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Font Size &amp; Status</label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={9}
                    max={18}
                    value={colForm.font_size}
                    onChange={(e) => setColForm((p) => ({ ...p, font_size: Number(e.target.value || 11) }))}
                    className="w-20 px-2 py-1.5 border border-slate-300 rounded-md"
                  />
                  <select
                    value={colForm.status}
                    onChange={(e) => setColForm((p) => ({ ...p, status: e.target.value }))}
                    className="flex-1 px-2 py-1.5 border border-slate-300 rounded-md bg-white"
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>
              </div>

              <div className="sm:col-span-2 lg:col-span-3 flex flex-wrap items-center gap-5 pt-2 border-t border-slate-200">
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={Boolean(colForm.required)}
                    onChange={(e) => setColForm((p) => ({ ...p, required: e.target.checked }))}
                  />
                  <span>Required</span>
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={colForm.visible !== false}
                    onChange={(e) => setColForm((p) => ({ ...p, visible: e.target.checked }))}
                  />
                  <span>Visible</span>
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={Boolean(colForm.editable)}
                    disabled={
                      colForm.column_type !== "manual_input" &&
                      !(colForm.column_type === "employee_master" && ["balaji_emp_code", "hrms_id"].includes(colForm.field_mapping))
                    }
                    onChange={(e) => setColForm((p) => ({ ...p, editable: e.target.checked }))}
                  />
                  <span>Editable (Manual / Identifier Lookup)</span>
                </label>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button type="button" onClick={() => setShowColModal(false)} className="px-4 py-1.5 border border-slate-300 rounded-md font-semibold">
                Cancel
              </button>
              <button type="submit" className="px-4 py-1.5 bg-blue-600 text-white rounded-md font-semibold">
                Apply Column
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
