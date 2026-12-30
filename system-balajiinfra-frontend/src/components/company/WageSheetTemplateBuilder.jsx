import React, { useEffect, useMemo, useState } from "react";
import Swal from "sweetalert2";
import {
  FileSpreadsheet,
  Plus,
  RotateCcw,
  Trash2,
  Save,
  X,
  Edit3,
  Sparkles,
  Download,
  AlertTriangle,
  EyeOff,
} from "lucide-react";
import { DEFAULT_WAGESHEET_HEADINGS, getColColor } from "../../utils/wageSheetTemplateDefaults";

const WS_COLUMN_TYPES = [
  { value: "auto_number", label: "Auto Number", source: "System" },
  { value: "employee_master", label: "Employee Master Field", source: "Employee Master" },
  { value: "salary_structure", label: "Employee Salary Structure Field", source: "Salary Structure" },
  { value: "attendance", label: "Attendance Field", source: "Attendance" },
  { value: "deduction", label: "Deduction Field", source: "Attendance & Deduction" },
  { value: "company_config", label: "Company Configuration Field", source: "Company Configuration" },
  { value: "statutory_config", label: "Statutory Configuration Field", source: "Statutory Configuration" },
  { value: "manual_input", label: "Manual Input", source: "Manual" },
  { value: "calculated", label: "Calculated Field", source: "Calculated" },
];

const DATA_TYPES = [
  { value: "text", label: "Text" },
  { value: "integer", label: "Integer" },
  { value: "decimal", label: "Decimal" },
  { value: "currency", label: "Currency (₹)" },
  { value: "date", label: "Date" },
];

const ROUNDING_METHODS = [
  { value: "two_decimals", label: "2 Decimals (0.00)" },
  { value: "round", label: "Nearest Integer" },
  { value: "ceil", label: "Round Up (Ceil)" },
  { value: "floor", label: "Round Down (Floor)" },
  { value: "none", label: "No Rounding" },
];

const EMPTY_WS_COL = {
  id: "",
  field_code: "",
  label: "",
  group: "EARNINGS",
  column_type: "manual_input",
  data_source: "Manual",
  field_mapping: "",
  formula_expression: "",
  data_type: "currency",
  decimal_precision: 2,
  rounding_method: "two_decimals",
  default_value: "0",
  required: false,
  visible: true,
  editable: true,
  color: "#059669",
  width: 120,
  text_align: "right",
  status: "active",
};

function toCode(val) {
  return String(val || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

export default function WageSheetTemplateBuilder({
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

  const [newHeading, setNewHeading] = useState("");
  const [newHeadingGroup, setNewHeadingGroup] = useState("");
  const [newHeadingColor, setNewHeadingColor] = useState("#2563eb");
  const [saving, setSaving] = useState(false);

  const [draggedIdx, setDraggedIdx] = useState(null);
  const [dragOverIdx, setDragOverIdx] = useState(null);

  const [fieldCatalog, setFieldCatalog] = useState({});
  const [showModal, setShowModal] = useState(false);
  const [editingIdx, setEditingIdx] = useState(null);
  const [colForm, setColForm] = useState(EMPTY_WS_COL);

  useEffect(() => {
    if (!companyId) return;
    fetch(`${apiRoot}/payroll/wage-sheets/field-catalog/?company=${companyId}`, { headers })
      .then((r) => (r.ok ? r.json() : {}))
      .then((d) => setFieldCatalog(d || {}))
      .catch(() => setFieldCatalog({}));
  }, [apiRoot, companyId, headers]);

  const handleQuickAdd = () => {
    const trimmed = newHeading.trim();
    if (!trimmed) return;
    const code = toCode(trimmed) || `ws_${Date.now()}`;
    setColumns((prev) => [
      ...prev,
      {
        ...EMPTY_WS_COL,
        id: `h_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        field_code: code,
        label: trimmed,
        group: newHeadingGroup.trim() || "Custom",
        color: newHeadingColor || "#2563eb",
      },
    ]);
    setNewHeading("");
  };

  const openAddModal = () => {
    setEditingIdx(null);
    setColForm({
      ...EMPTY_WS_COL,
      id: `ws_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    });
    setShowModal(true);
  };

  const openEditModal = (col, idx) => {
    setEditingIdx(idx);
    setColForm({
      ...EMPTY_WS_COL,
      ...col,
      field_code: col.field_code || toCode(col.label),
      color: getColColor(col),
    });
    setShowModal(true);
  };

  const handleApplyModal = (e) => {
    e.preventDefault();
    if (!colForm.label.trim()) {
      Swal.fire("Validation", "Heading Name is required.", "warning");
      return;
    }
    const finalCode = (colForm.field_code || toCode(colForm.label))
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, "_")
      .replace(/^_+|_+$/g, "");
    if (!finalCode) {
      Swal.fire("Validation", "Unique Field Code is required.", "warning");
      return;
    }
    const duplicate = columns.some(
      (c, i) => i !== editingIdx && (c.field_code || toCode(c.label)) === finalCode
    );
    if (duplicate) {
      Swal.fire("Validation", `Field code "${finalCode}" is already used by another column.`, "warning");
      return;
    }
    const typeSpec = WS_COLUMN_TYPES.find((t) => t.value === colForm.column_type);
    const normalized = {
      ...colForm,
      field_code: finalCode,
      label: colForm.label.trim(),
      group: (colForm.group || "").trim(),
      data_source: typeSpec ? typeSpec.source : colForm.data_source,
      editable: colForm.column_type === "manual_input" ? Boolean(colForm.editable) : false,
      mapping_status:
        ["employee_master", "salary_structure", "attendance", "deduction", "company_config", "statutory_config"].includes(
          colForm.column_type
        ) && !colForm.field_mapping
          ? "unmapped"
          : "mapped",
    };

    setColumns((prev) => {
      if (editingIdx !== null && editingIdx >= 0) {
        const oldCode = prev[editingIdx]?.field_code || toCode(prev[editingIdx]?.label);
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
    setShowModal(false);
    Swal.fire({
      toast: true,
      position: "top-end",
      icon: "success",
      title: "Changes applied",
      timer: 1400,
      showConfirmButton: false,
    });
  };

  const handleLoadAnantapur = async () => {
    try {
      const res = await fetch(`${apiRoot}/payroll/wage-sheets/anantapur-reference/`, { headers });
      if (!res.ok) throw new Error("Failed to load Anantapur reference");
      const data = await res.json();
      setColumns(data.columns || []);
      Swal.fire({
        icon: "info",
        title: "Anantapur Duty Payroll Reference Loaded",
        text: "Review mappings & formulas, then click Save Template.",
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
      const res = await fetch(`${apiRoot}/payroll/wage-sheets/validate-and-save-template/`, {
        method: "POST",
        headers,
        body: JSON.stringify({ company: Number(companyId), columns }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "Failed to validate and save wage sheet template");

      setColumns(data.columns || columns);
      if (onSaved) onSaved(data.columns || columns);
      Swal.fire({
        icon: "success",
        title: "Template Saved",
        text:
          data.unmapped_count > 0
            ? `Saved! Note: ${data.unmapped_count} column(s) are flagged as unmapped.`
            : `Wage sheet template updated for ${companyName}.`,
        timer: 1700,
        showConfirmButton: false,
      });
    } catch (err) {
      Swal.fire("Template Validation Error", err.message, "error");
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadEmptyTemplate = async () => {
    try {
      const res = await fetch(`${apiRoot}/payroll/wage-sheets/export-template/?company=${companyId}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error("Failed to download template");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${companyName || "Company"}_WageSheet_Template.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      Swal.fire("Error", err.message, "error");
    }
  };

  const mappingOptions = fieldCatalog[colForm.column_type] || [];
  const needsMapping = [
    "auto_number",
    "employee_master",
    "salary_structure",
    "attendance",
    "deduction",
    "company_config",
    "statutory_config",
  ].includes(colForm.column_type);

  return (
    <div className="bg-white rounded-xl border border-slate-200/90 shadow-xs p-4 sm:p-5 space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-100">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-100 flex items-center justify-center shrink-0">
            <FileSpreadsheet className="w-4 h-4 text-blue-600" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm sm:text-base font-bold text-slate-900">Wage Sheet Template</h2>
              <span className="text-[11px] font-medium text-slate-400">
                &bull; {columns.length} {columns.length === 1 ? "column" : "columns"}
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Configure field mappings, typed background formulas, colors, and drag columns to reorder
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={handleLoadAnantapur}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Anantapur 42-Col Reference</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadEmptyTemplate}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download .xlsx</span>
          </button>
          <button
            type="button"
            onClick={() => setColumns(DEFAULT_WAGESHEET_HEADINGS)}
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

      {/* Quick Add Toolbar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
        <input
          type="text"
          value={newHeading}
          onChange={(e) => setNewHeading(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), handleQuickAdd())}
          placeholder="Heading name (e.g. UAN No, Bonus)..."
          className="flex-1 h-9 px-3 bg-slate-50/70 focus:bg-white border border-slate-200 rounded-lg text-xs outline-none focus:border-blue-500"
        />
        <input
          type="text"
          value={newHeadingGroup}
          onChange={(e) => setNewHeadingGroup(e.target.value)}
          placeholder="Section / Group..."
          className="sm:w-44 h-9 px-3 bg-slate-50/70 focus:bg-white border border-slate-200 rounded-lg text-xs outline-none focus:border-blue-500"
        />
        <label className="h-9 px-3 bg-slate-50/70 border border-slate-200 rounded-lg flex items-center justify-between sm:justify-center gap-2 cursor-pointer shrink-0">
          <span className="w-3.5 h-3.5 rounded-full ring-1 ring-black/10" style={{ backgroundColor: newHeadingColor }} />
          <span className="text-xs font-medium text-slate-600">Color</span>
          <input type="color" value={newHeadingColor} onChange={(e) => setNewHeadingColor(e.target.value)} className="sr-only" />
        </label>
        <button
          type="button"
          onClick={handleQuickAdd}
          disabled={!newHeading.trim()}
          className="h-9 px-4 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg disabled:opacity-40 cursor-pointer shrink-0"
        >
          Add Heading
        </button>
      </div>

      {/* Table Structure */}
      {columns.length === 0 ? (
        <div className="text-center py-12 bg-slate-50/60 rounded-xl border border-dashed border-slate-200 space-y-2">
          <FileSpreadsheet className="w-8 h-8 mx-auto text-slate-300" />
          <p className="text-sm font-semibold text-slate-600">No table headings configured</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200/90 bg-white">
          <table className="w-full text-left text-xs whitespace-nowrap border-collapse">
            <thead className="border-b border-slate-200">
              <tr className="divide-x divide-slate-100">
                {columns.map((col, idx) => {
                  const isDragging = draggedIdx === idx;
                  const isDragOver = dragOverIdx === idx && draggedIdx !== idx;
                  const colColor = getColColor(col);
                  const fieldCode = col.field_code || toCode(col.label);
                  const isUnmapped = col.mapping_status === "unmapped";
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
                        minWidth: `${Math.max(185, Number(col.width || 185))}px`,
                      }}
                      className={`px-3 pt-2.5 pb-2 align-top transition-all select-none ${
                        isDragging ? "opacity-40" : isDragOver ? "ring-2 ring-inset ring-blue-400" : ""
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 mb-1">
                        <span className="text-[10px] font-bold uppercase tracking-wide truncate" style={{ color: colColor }}>
                          {col.group || ""}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          {isUnmapped && (
                            <AlertTriangle className="w-3 h-3 text-amber-600" title="Unmapped / ambiguous column — click Edit to map" />
                          )}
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
                      <div className="font-bold text-slate-800 text-xs truncate">{col.label}</div>
                      <div className="flex items-center gap-1 mt-1 text-[10px]">
                        <span className="font-mono text-slate-500">{fieldCode}</span>
                        {col.column_type && (
                          <span className="px-1.5 py-0.5 rounded bg-white/90 border border-slate-200 text-slate-600 capitalize">
                            {col.column_type.replace("_", " ")}
                          </span>
                        )}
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

      {/* Column Configuration Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleApplyModal}
            className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-5 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-sm font-bold text-slate-900">
                {editingIdx !== null ? `Configure Column: ${colForm.label}` : "Add Wage Sheet Column"}
              </h3>
              <button type="button" onClick={() => setShowModal(false)} className="text-slate-400 hover:text-slate-700">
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
                    const v = e.target.value;
                    setColForm((p) => ({
                      ...p,
                      label: v,
                      field_code: editingIdx === null && !p.field_code ? toCode(v) : p.field_code,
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
                    const spec = WS_COLUMN_TYPES.find((t) => t.value === ctype);
                    setColForm((p) => ({
                      ...p,
                      column_type: ctype,
                      data_source: spec ? spec.source : p.data_source,
                      field_mapping: "",
                    }));
                  }}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-md bg-white"
                >
                  {WS_COLUMN_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>{t.label}</option>
                  ))}
                </select>
              </div>

              {needsMapping && (
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">
                    Field Mapping ({colForm.data_source})
                  </label>
                  <select
                    value={colForm.field_mapping}
                    onChange={(e) => setColForm((p) => ({ ...p, field_mapping: e.target.value }))}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-md bg-white"
                  >
                    <option value="">-- Select Source Field --</option>
                    {mappingOptions.map((m) => (
                      <option key={m.code} value={m.code}>{m.label} ({m.code})</option>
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
                    placeholder="e.g. basic / actual_days * paid_days"
                    className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono text-xs"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Available variables include all template field codes plus{" "}
                    <span className="font-mono">basic, da, cca_site_allowance, actual_days, paid_days, ot_hours, ot_day_divisor, standard_hours, canteen_rate, employee_pf_pct, employer_pf_pct, pf_wage_ceiling, esic_wage_ceiling</span>.
                  </p>
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Data Type</label>
                <select
                  value={colForm.data_type}
                  onChange={(e) => setColForm((p) => ({ ...p, data_type: e.target.value }))}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-md bg-white"
                >
                  {DATA_TYPES.map((d) => (
                    <option key={d.value} value={d.value}>{d.label}</option>
                  ))}
                </select>
              </div>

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

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Rounding Method</label>
                <select
                  value={colForm.rounding_method}
                  onChange={(e) => setColForm((p) => ({ ...p, rounding_method: e.target.value }))}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-md bg-white"
                >
                  {ROUNDING_METHODS.map((r) => (
                    <option key={r.value} value={r.value}>{r.label}</option>
                  ))}
                </select>
              </div>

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
                <label className="block font-semibold text-slate-700 mb-1">Header Color</label>
                <input
                  type="color"
                  value={colForm.color}
                  onChange={(e) => setColForm((p) => ({ ...p, color: e.target.value }))}
                  className="w-full h-8 border border-slate-300 rounded-md cursor-pointer"
                />
              </div>

              <div className="sm:col-span-2 flex flex-wrap items-center gap-5 pt-5">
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
                    disabled={colForm.column_type !== "manual_input"}
                    onChange={(e) => setColForm((p) => ({ ...p, editable: e.target.checked }))}
                  />
                  <span>Editable</span>
                </label>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button type="button" onClick={() => setShowModal(false)} className="px-4 py-1.5 border border-slate-300 rounded-md font-semibold">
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
