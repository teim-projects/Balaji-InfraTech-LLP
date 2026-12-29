import React, { useCallback, useEffect, useMemo, useState } from "react";
import Swal from "sweetalert2";
import {
  ShieldCheck,
  Save,
  Plus,
  Edit3,
  Trash2,
  ArrowUp,
  ArrowDown,
  History,
  Info,
  X,
} from "lucide-react";
import ResponsiveTabNav from "../common/ResponsiveTabNav";

const SECTION_TABS = [
  { id: "epfo", label: "EPFO / PF Return" },
  { id: "esic", label: "ESIC Return" },
  { id: "pt", label: "Professional Tax" },
  { id: "lwf", label: "Labour Welfare Fund" },
];

const FIELD_MAPPING_OPTIONS = [
  { value: "uan_number", label: "UAN Number (Employee Master)" },
  { value: "esic_number", label: "ESIC Number (Employee Master)" },
  { value: "employee_code", label: "Employee Code (Employee Master)" },
  { value: "employee_name", label: "Employee Name (Employee Master)" },
  { value: "basic", label: "Basic Salary (Salary & Allowances)" },
  { value: "hra", label: "HRA (Salary & Allowances)" },
  { value: "da", label: "DA (Salary & Allowances)" },
  { value: "cca_site_allowance", label: "CCA / Site Allowance (Salary & Allowances)" },
  { value: "transport_allowance", label: "Transport Allowance (Salary & Allowances)" },
  { value: "attendance_bonus", label: "Attendance Bonus (Salary & Allowances)" },
  { value: "bonus", label: "Bonus (Salary & Allowances)" },
  { value: "leave_encashment", label: "Leave Encashment (Salary & Allowances)" },
  { value: "gross_salary", label: "Nominal Gross Salary (Salary & Allowances)" },
  { value: "ctc", label: "Monthly CTC (Salary & Allowances)" },
  { value: "gross_wages", label: "Gross Wages (Wage Sheet)" },
  { value: "epf_wages", label: "EPF Wages (Wage Sheet)" },
  { value: "eps_wages", label: "EPS Wages (Wage Sheet)" },
  { value: "edli_wages", label: "EDLI Wages (Wage Sheet)" },
  { value: "esic_wages", label: "ESIC Wages (Wage Sheet)" },
  { value: "ee_pf", label: "Employee PF (Statutory)" },
  { value: "er_pf", label: "Employer PF (Statutory)" },
  { value: "ee_eps", label: "EPS Contribution (Statutory)" },
  { value: "epf_eps_diff", label: "EPF-EPS Diff (Statutory)" },
  { value: "ee_esic", label: "Employee ESIC (Statutory)" },
  { value: "er_esic", label: "Employer ESIC (Statutory)" },
  { value: "pt", label: "Professional Tax (Statutory)" },
  { value: "ee_lwf", label: "Employee LWF (Statutory)" },
  { value: "er_lwf", label: "Employer LWF (Statutory)" },
  { value: "ncp_days", label: "NCP Days (Attendance)" },
  { value: "paid_days", label: "Paid Days (Attendance)" },
  { value: "ot_hours", label: "OT Hours (Attendance)" },
];

export default function ComplianceTemplateBuilder({ companyId, companyName, baseApi, token }) {
  const apiRoot = useMemo(() => (baseApi || "http://127.0.0.1:8000").replace(/\/$/, ""), [baseApi]);
  const [template, setTemplate] = useState(null);
  const [versions, setVersions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [activeSec, setActiveSec] = useState("epfo");
  const [showVersions, setShowVersions] = useState(false);
  const [editingCol, setEditingCol] = useState(null);

  const fetchTemplate = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    try {
      const res = await fetch(`${apiRoot}/payroll/companies/${companyId}/compliance-template/`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error("Failed to load compliance template");
      const data = await res.json();
      setTemplate(data.template);
      setVersions(Array.isArray(data.versions) ? data.versions : []);
    } catch (err) {
      Swal.fire("Error", err.message || "Could not load compliance template", "error");
    } finally {
      setLoading(false);
    }
  }, [apiRoot, companyId, token]);

  useEffect(() => {
    fetchTemplate();
  }, [fetchTemplate]);

  const handleSaveTemplate = async () => {
    if (!template) return;
    setSaving(true);
    try {
      const res = await fetch(`${apiRoot}/payroll/companies/${companyId}/compliance-template/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ template }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || "Failed to save compliance template");
      }
      setTemplate(data.template);
      setVersions(Array.isArray(data.versions) ? data.versions : []);
      Swal.fire({
        icon: "success",
        title: "Compliance Template Saved",
        text: `Saved as Version v${data.template?.version || 1}. Historical filed returns remain unchanged.`,
        timer: 2000,
        showConfirmButton: false,
      });
    } catch (err) {
      Swal.fire("Validation Error", err.message || "Could not save template", "error");
    } finally {
      setSaving(false);
    }
  };

  const updateReg = (field, value) => {
    setTemplate((prev) => ({
      ...prev,
      registration: { ...(prev?.registration || {}), [field]: value },
    }));
  };

  const toggleApplicable = (key) => {
    setTemplate((prev) => ({
      ...prev,
      applicable_types: {
        ...(prev?.applicable_types || {}),
        [key]: !prev?.applicable_types?.[key],
      },
    }));
  };

  const updateDueDay = (field, value) => {
    setTemplate((prev) => ({
      ...prev,
      due_dates: { ...(prev?.due_dates || {}), [field]: Number(value) || 15 },
    }));
  };

  const currentCols = template?.sections?.[activeSec] || [];

  const moveCol = (idx, dir) => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= currentCols.length) return;
    const copy = [...currentCols];
    const [moved] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, moved);
    setTemplate((prev) => ({
      ...prev,
      sections: { ...(prev?.sections || {}), [activeSec]: copy },
    }));
  };

  const deleteCol = (idx) => {
    const copy = currentCols.filter((_, i) => i !== idx);
    setTemplate((prev) => ({
      ...prev,
      sections: { ...(prev?.sections || {}), [activeSec]: copy },
    }));
  };

  const openAddCol = () => {
    setEditingCol({
      _isNew: true,
      id: `c_${activeSec}_${Date.now()}`,
      field_code: "",
      label: "",
      group: activeSec.toUpperCase(),
      color: "#1e40af",
      data_source: "compliance",
      field_mapping: "",
      data_type: "currency",
      width: 125,
      align: "right",
      formula_expression: "",
      required: false,
      visible: true,
    });
  };

  const saveEditingCol = (e) => {
    e.preventDefault();
    if (!editingCol.label?.trim()) {
      Swal.fire("Validation", "Heading Name is required.", "warning");
      return;
    }
    const cleanCode =
      (editingCol.field_code || editingCol.label)
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_]+/g, "_")
        .replace(/^_+|_+$/g, "") || `col_${Date.now()}`;

    const finalCol = {
      ...editingCol,
      field_code: cleanCode,
      field_mapping: editingCol.field_mapping || cleanCode,
    };
    delete finalCol._isNew;

    setTemplate((prev) => {
      const existing = prev?.sections?.[activeSec] || [];
      const nextList = editingCol._isNew
        ? [...existing, finalCol]
        : existing.map((c) => (c.id === finalCol.id ? finalCol : c));
      return {
        ...prev,
        sections: { ...(prev?.sections || {}), [activeSec]: nextList },
      };
    });
    setEditingCol(null);
  };

  if (loading || !template) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-xs text-slate-500">
        Loading compliance template configuration...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header & Save Bar */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-blue-600" />
            <span>Compliance Template — {companyName}</span>
            <span className="px-2 py-0.5 text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200 rounded">
              v{template.version || 1}
            </span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Configure employer registrations, applicable statutory returns, due dates, and internal report columns.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowVersions((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
          >
            <History className="w-3.5 h-3.5" />
            <span>Versions ({versions.length})</span>
          </button>
          <button
            type="button"
            onClick={handleSaveTemplate}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? "Saving..." : "Save Template"}</span>
          </button>
        </div>
      </div>

      {/* Authoritative Formula Notice */}
      <div className="bg-blue-50/70 border border-blue-200 rounded-xl px-4 py-2.5 flex items-start gap-2.5 text-xs text-blue-900">
        <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
        <span>
          Statutory contribution percentages, wage caps, and eligibility rules are governed by the{" "}
          <strong>Employee Statutory Formula</strong> tab and <strong>Wage Sheet</strong> calculations. Official EPFO ECR
          exports always follow the authority-prescribed schema regardless of visual report column settings.
        </span>
      </div>

      {/* Registration, Applicability & Due Dates */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
            Employer Registration &amp; Jurisdiction
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-semibold text-slate-600 mb-1">EPFO Establishment Code</label>
              <input
                type="text"
                value={template.registration?.epf_code || ""}
                onChange={(e) => updateReg("epf_code", e.target.value)}
                placeholder="e.g. MHBAN0012345000"
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">ESIC Employer Code</label>
              <input
                type="text"
                value={template.registration?.esic_code || ""}
                onChange={(e) => updateReg("esic_code", e.target.value)}
                placeholder="e.g. 31000123450001001"
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">PT Registration (PTRC)</label>
              <input
                type="text"
                value={template.registration?.pt_rc || ""}
                onChange={(e) => updateReg("pt_rc", e.target.value)}
                placeholder="e.g. 27990012345P"
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">LWF Registration No.</label>
              <input
                type="text"
                value={template.registration?.lwf_reg || ""}
                onChange={(e) => updateReg("lwf_reg", e.target.value)}
                placeholder="State LWF Code"
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">State / Jurisdiction</label>
              <input
                type="text"
                value={template.registration?.jurisdiction || ""}
                onChange={(e) => updateReg("jurisdiction", e.target.value)}
                placeholder="e.g. Maharashtra / Andhra Pradesh"
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Effective From</label>
              <input
                type="date"
                value={template.effective_from || ""}
                onChange={(e) => setTemplate((prev) => ({ ...prev, effective_from: e.target.value }))}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md outline-none focus:border-blue-500"
              />
            </div>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
            Applicable Returns &amp; Monthly Due Dates
          </h3>
          <div className="space-y-2.5 text-xs">
            {[
              { key: "epfo", dayKey: "epfo_day", label: "EPFO / PF Return" },
              { key: "esic", dayKey: "esic_day", label: "ESIC Return" },
              { key: "pt", dayKey: "pt_day", label: "Professional Tax (PT)" },
              { key: "lwf", dayKey: "lwf_day", label: "Labour Welfare Fund (LWF)" },
            ].map((item) => (
              <div
                key={item.key}
                className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-slate-50 border border-slate-200"
              >
                <label className="flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={!!template.applicable_types?.[item.key]}
                    onChange={() => toggleApplicable(item.key)}
                    className="rounded border-slate-300 text-blue-600"
                  />
                  <span>{item.label}</span>
                </label>
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] text-slate-500">Due day:</span>
                  <input
                    type="number"
                    min={1}
                    max={31}
                    value={template.due_dates?.[item.dayKey] ?? 15}
                    onChange={(e) => updateDueDay(item.dayKey, e.target.value)}
                    className="w-14 px-2 py-1 border border-slate-300 rounded text-center bg-white"
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Column Configuration per Compliance Type */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-3.5 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3 bg-slate-50/50">
          <ResponsiveTabNav
            tabs={SECTION_TABS}
            activeTab={activeSec}
            onChange={setActiveSec}
            label="Compliance template sections"
            className="w-full md:w-auto"
          />
          <button
            type="button"
            onClick={openAddCol}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Column</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left whitespace-nowrap">
            <thead className="bg-slate-100 border-b border-slate-200 text-[10px] uppercase tracking-wider text-slate-600">
              <tr>
                <th className="py-2.5 px-3">#</th>
                <th className="py-2.5 px-3">Heading Name</th>
                <th className="py-2.5 px-3">Field Code</th>
                <th className="py-2.5 px-3">Section</th>
                <th className="py-2.5 px-3">Mapping / Formula</th>
                <th className="py-2.5 px-3">Color</th>
                <th className="py-2.5 px-3 text-center">Visible</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {currentCols.map((col, idx) => (
                <tr key={col.id || idx} className="hover:bg-slate-50">
                  <td className="py-2.5 px-3 text-slate-500">{idx + 1}</td>
                  <td className="py-2.5 px-3 font-semibold text-slate-800">{col.label}</td>
                  <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600">{col.field_code}</td>
                  <td className="py-2.5 px-3 text-slate-600">{col.group}</td>
                  <td className="py-2.5 px-3 text-slate-600">
                    {col.formula_expression ? (
                      <span className="font-mono text-[11px] text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded">
                        = {col.formula_expression}
                      </span>
                    ) : (
                      <span>{col.field_mapping || col.field_code}</span>
                    )}
                  </td>
                  <td className="py-2.5 px-3">
                    <span
                      className="inline-block w-5 h-5 rounded border border-slate-200 align-middle"
                      style={{ backgroundColor: col.color || "#1e40af" }}
                    />
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    {col.visible !== false ? (
                      <span className="px-2 py-0.5 text-[10px] font-semibold bg-emerald-50 text-emerald-700 rounded">
                        Yes
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 text-[10px] font-semibold bg-slate-100 text-slate-500 rounded">
                        Hidden
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => moveCol(idx, -1)}
                        disabled={idx === 0}
                        className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                        title="Move up"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveCol(idx, 1)}
                        disabled={idx === currentCols.length - 1}
                        className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                        title="Move down"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingCol({ ...col, _isNew: false })}
                        className="p-1 text-blue-600 hover:bg-blue-50 rounded cursor-pointer"
                        title="Edit column"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteCol(idx)}
                        className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                        title="Remove column"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Version History Drawer/Panel */}
      {showVersions && (
        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
            Compliance Template Version History
          </h3>
          {versions.length === 0 ? (
            <p className="text-xs text-slate-500">No saved versions yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {versions.map((v) => (
                <div key={v.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-bold text-slate-800">Version v{v.version_number}</span>
                    <span className="text-slate-500 ml-2">Effective: {v.effective_from}</span>
                  </div>
                  <span className="text-[11px] text-slate-400">
                    {v.created_by_name || "Admin"} &bull; {new Date(v.created_at).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Add / Edit Column Modal */}
      {editingCol && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-2 sm:p-4">
          <form
            onSubmit={saveEditingCol}
            className="bg-white rounded-xl shadow-xl w-[95vw] sm:w-full max-w-lg max-h-[90vh] overflow-y-auto p-4 sm:p-5 space-y-3"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
              <h3 className="text-sm font-bold text-slate-900">
                {editingCol._isNew ? "Add Compliance Column" : `Edit Column: ${editingCol.label}`}
              </h3>
              <button
                type="button"
                onClick={() => setEditingCol(null)}
                className="p-1 rounded-md text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Heading Name *</label>
                <input
                  type="text"
                  required
                  value={editingCol.label || ""}
                  onChange={(e) => setEditingCol({ ...editingCol, label: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Unique Field Code</label>
                <input
                  type="text"
                  value={editingCol.field_code || ""}
                  onChange={(e) => setEditingCol({ ...editingCol, field_code: e.target.value })}
                  placeholder="auto_from_heading"
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Section / Group</label>
                <input
                  type="text"
                  value={editingCol.group || ""}
                  onChange={(e) => setEditingCol({ ...editingCol, group: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Field Mapping</label>
                <select
                  value={editingCol.field_mapping || ""}
                  onChange={(e) => setEditingCol({ ...editingCol, field_mapping: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
                >
                  <option value="">-- Custom / Formula --</option>
                  {FIELD_MAPPING_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">
                  Typed Formula Expression (Optional — for derived reporting columns)
                </label>
                <input
                  type="text"
                  value={editingCol.formula_expression || ""}
                  onChange={(e) => setEditingCol({ ...editingCol, formula_expression: e.target.value })}
                  placeholder="e.g. ee_pf + er_pf"
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Data Type</label>
                <select
                  value={editingCol.data_type || "currency"}
                  onChange={(e) => setEditingCol({ ...editingCol, data_type: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
                >
                  <option value="text">Text</option>
                  <option value="currency">Currency</option>
                  <option value="decimal">Decimal</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Alignment</label>
                <select
                  value={editingCol.align || "right"}
                  onChange={(e) => setEditingCol({ ...editingCol, align: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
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
                  value={editingCol.color || "#1e40af"}
                  onChange={(e) => setEditingCol({ ...editingCol, color: e.target.value })}
                  className="w-full h-8 border border-slate-300 rounded-md cursor-pointer"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Column Width (px)</label>
                <input
                  type="number"
                  min={60}
                  max={400}
                  value={editingCol.width || 125}
                  onChange={(e) => setEditingCol({ ...editingCol, width: Number(e.target.value) || 125 })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                />
              </div>
            </div>

            <div className="flex items-center gap-4 pt-1 text-xs">
              <label className="flex items-center gap-1.5 font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={editingCol.visible !== false}
                  onChange={(e) => setEditingCol({ ...editingCol, visible: e.target.checked })}
                />
                <span>Visible</span>
              </label>
              <label className="flex items-center gap-1.5 font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={!!editingCol.required}
                  onChange={(e) => setEditingCol({ ...editingCol, required: e.target.checked })}
                />
                <span>Required</span>
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setEditingCol(null)}
                className="px-3 py-1.5 rounded-md border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
              >
                Apply Column
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
