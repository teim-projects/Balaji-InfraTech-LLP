import React, { useCallback, useEffect, useMemo, useState } from "react";
import Swal from "sweetalert2";
import {
  Receipt,
  Plus,
  Save,
  History,
  Edit3,
  RotateCcw,
  Calculator,
  AlertTriangle,
  X,
  Info,
} from "lucide-react";

const DEFAULT_BILLING_SEED = [
  { name: "PF Billing Rate", code: "pf_billing", calculation_mode: "percentage", calculation_base: "basic_plus_da", rate_or_amount: "13.00", unit: "monthly", rounding_mode: "nearest_rupee", formula_expression: "", is_active: true, is_custom: false },
  { name: "ESIC Billing Rate", code: "esic_billing", calculation_mode: "percentage", calculation_base: "earned_gross", rate_or_amount: "3.25", unit: "monthly", rounding_mode: "ceil", formula_expression: "", is_active: true, is_custom: false },
  { name: "LWF Charges", code: "lwf_charges", calculation_mode: "fixed", calculation_base: "earned_gross", rate_or_amount: "75.00", unit: "per_employee", rounding_mode: "two_decimals", formula_expression: "", is_active: true, is_custom: false },
  { name: "Uniform and Shoes Charges", code: "uniform_charges", calculation_mode: "fixed", calculation_base: "earned_gross", rate_or_amount: "300.00", unit: "per_employee", rounding_mode: "two_decimals", formula_expression: "", is_active: true, is_custom: false },
  { name: "Administration / Service Charges", code: "admin_service_charges", calculation_mode: "percentage", calculation_base: "ctc", rate_or_amount: "7.00", unit: "monthly", rounding_mode: "two_decimals", formula_expression: "", is_active: true, is_custom: false },
];

export default function BillingConfigSection({ companyId, companyName, baseApi, token }) {
  const apiRoot = useMemo(() => (baseApi || "http://127.0.0.1:8000").replace(/\/$/, ""), [baseApi]);
  const [isConfigured, setIsConfigured] = useState(true);
  const [components, setComponents] = useState([]);
  const [versions, setVersions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [effectiveFrom, setEffectiveFrom] = useState(new Date().toISOString().slice(0, 10));
  const [changeReason, setChangeReason] = useState("");
  const [showHistory, setShowHistory] = useState(false);
  const [compareVersion, setCompareVersion] = useState(null);
  const [editingComp, setEditingComp] = useState(null);

  // Live preview inputs
  const [sampleGross, setSampleGross] = useState(18000);
  const [sampleBasicDa, setSampleBasicDa] = useState(15000);

  const fetchBilling = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    try {
      const res = await fetch(`${apiRoot}/payroll/companies/${companyId}/billing-config/`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error("Failed to load billing configuration");
      const data = await res.json();
      setIsConfigured(Boolean(data.is_configured));
      setComponents(Array.isArray(data.components) ? data.components : []);
      setVersions(Array.isArray(data.versions) ? data.versions : []);
    } catch (err) {
      Swal.fire("Error", err.message || "Could not load billing configuration", "error");
    } finally {
      setLoading(false);
    }
  }, [apiRoot, companyId, token]);

  useEffect(() => {
    fetchBilling();
  }, [fetchBilling]);

  const handleInitializeDefaults = () => {
    setComponents(DEFAULT_BILLING_SEED.map((c) => ({ ...c, effective_from: effectiveFrom })));
  };

  const handleSave = async () => {
    if (components.length === 0) {
      Swal.fire("Validation", "Add at least one billing component before saving.", "warning");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`${apiRoot}/payroll/companies/${companyId}/billing-config/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          components,
          effective_from: effectiveFrom,
          reason: changeReason.trim() || "Updated billing configuration",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Failed to save billing configuration");
      setIsConfigured(Boolean(data.is_configured));
      setComponents(data.components || []);
      setVersions(data.versions || []);
      setChangeReason("");
      Swal.fire({
        icon: "success",
        title: "Billing Configuration Saved",
        text: "A new version has been recorded and synced across consumers.",
        timer: 1800,
        showConfirmButton: false,
      });
    } catch (err) {
      Swal.fire("Validation Error", err.message || "Could not save configuration", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleRestoreVersion = async (ver) => {
    const { value: reason, isConfirmed } = await Swal.fire({
      title: `Restore Version v${ver.version_number}?`,
      input: "text",
      inputLabel: "Reason for restoring (creates a new version)",
      inputValue: `Restored from v${ver.version_number}`,
      showCancelButton: true,
    });
    if (!isConfirmed) return;

    try {
      const res = await fetch(`${apiRoot}/payroll/companies/${companyId}/billing-restore/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ version_id: ver.id, reason }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Restore failed");
      setIsConfigured(Boolean(data.is_configured));
      setComponents(data.components || []);
      setVersions(data.versions || []);
      setCompareVersion(null);
      Swal.fire({ icon: "success", title: "Restored as New Version", timer: 1600, showConfirmButton: false });
    } catch (err) {
      Swal.fire("Error", err.message || "Restore failed", "error");
    }
  };

  const saveCompModal = (e) => {
    e.preventDefault();
    if (!editingComp?.name?.trim()) return;
    const cleanCode =
      (editingComp.code || editingComp.name)
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_]+/g, "_")
        .replace(/^_+|_+$/g, "") || `bill_${Date.now()}`;

    const finalObj = { ...editingComp, code: cleanCode };
    delete finalObj._isNew;

    setComponents((prev) =>
      editingComp._isNew
        ? [...prev, finalObj]
        : prev.map((c) => (c.code === editingComp._origCode ? finalObj : c))
    );
    setEditingComp(null);
  };

  const previewRows = useMemo(() => {
    const basicDa = Number(sampleBasicDa) || 0;
    const gross = Number(sampleGross) || 0;
    let totalBill = gross;
    const rows = components
      .filter((c) => c.is_active !== false)
      .map((c) => {
        const rate = Number(c.rate_or_amount) || 0;
        let baseAmt = gross;
        if (c.calculation_base === "basic_plus_da") baseAmt = Math.min(basicDa, 15000);
        else if (c.calculation_base === "ctc") baseAmt = totalBill;

        let amt = 0;
        if (c.calculation_mode === "fixed") amt = rate;
        else if (c.calculation_mode === "percentage") amt = (baseAmt * rate) / 100;
        else amt = rate;

        if (c.rounding_mode === "nearest_rupee") amt = Math.round(amt);
        else if (c.rounding_mode === "ceil") amt = Math.ceil(amt);
        else if (c.rounding_mode === "floor") amt = Math.floor(amt);
        else amt = Math.round(amt * 100) / 100;

        if (c.code !== "admin_service_charges") totalBill += amt;
        return { ...c, previewAmount: amt };
      });
    const grandTotal = gross + rows.reduce((s, r) => s + r.previewAmount, 0);
    return { rows, grandTotal };
  }, [components, sampleBasicDa, sampleGross]);

  if (loading) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-xs text-slate-500">
        Loading billing configuration...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header Bar */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Receipt className="w-5 h-5 text-blue-600" />
            <span>Billing Configuration — {companyName}</span>
            {!isConfigured && (
              <span className="px-2 py-0.5 text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200 rounded">
                Configuration Pending
              </span>
            )}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Authoritative client billing rates, custom charges, effective dates, and version history.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
          >
            <History className="w-3.5 h-3.5" />
            <span>View History ({versions.length})</span>
          </button>
          <button
            type="button"
            onClick={() =>
              setEditingComp({
                _isNew: true,
                name: "",
                code: "",
                calculation_mode: "fixed",
                calculation_base: "earned_gross",
                rate_or_amount: "0.00",
                unit: "monthly",
                rounding_mode: "two_decimals",
                formula_expression: "",
                is_active: true,
                is_custom: true,
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Custom Component</span>
          </button>
        </div>
      </div>

      {/* Separation Notice */}
      <div className="bg-blue-50/70 border border-blue-200 rounded-xl px-4 py-2.5 flex items-start gap-2.5 text-xs text-blue-900">
        <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
        <span>
          Client billing rates are isolated from <strong>Employee Statutory Formula</strong>. Updating billing rates
          creates a new version and does not alter employee deductions or previously finalized historical records.
        </span>
      </div>

      {/* Configuration Pending Banner for new companies */}
      {!isConfigured && components.length === 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-900">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              <strong>Configuration Pending:</strong> This company has no billing components configured yet.
            </span>
          </div>
          <button
            type="button"
            onClick={handleInitializeDefaults}
            className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold cursor-pointer shrink-0"
          >
            Load Standard Billing Defaults
          </button>
        </div>
      )}

      {/* Effective Date, Reason & Save Bar */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end text-xs">
        <div>
          <label className="block font-semibold text-slate-700 mb-1">Effective From *</label>
          <input
            type="date"
            value={effectiveFrom}
            onChange={(e) => setEffectiveFrom(e.target.value)}
            className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
          />
        </div>
        <div>
          <label className="block font-semibold text-slate-700 mb-1">Reason for Change</label>
          <input
            type="text"
            value={changeReason}
            onChange={(e) => setChangeReason(e.target.value)}
            placeholder="e.g. Annual client rate revision"
            className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
          />
        </div>
        <div className="flex justify-end">
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? "Saving..." : "Save Billing Configuration"}</span>
          </button>
        </div>
      </div>

      {/* Billing Components Table */}
      {components.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left whitespace-nowrap">
              <thead className="bg-slate-100 border-b border-slate-200 text-[10px] uppercase tracking-wider text-slate-600">
                <tr>
                  <th className="py-2.5 px-3.5">Component</th>
                  <th className="py-2.5 px-3.5">Code</th>
                  <th className="py-2.5 px-3.5">Mode</th>
                  <th className="py-2.5 px-3.5">Base</th>
                  <th className="py-2.5 px-3.5 text-right">Rate / Amount</th>
                  <th className="py-2.5 px-3.5">Unit</th>
                  <th className="py-2.5 px-3.5 text-center">Status</th>
                  <th className="py-2.5 px-3.5 text-right">Edit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {components.map((c) => (
                  <tr key={c.code} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3.5 font-semibold text-slate-900">{c.name}</td>
                    <td className="py-2.5 px-3.5 font-mono text-[11px] text-slate-500">{c.code}</td>
                    <td className="py-2.5 px-3.5 capitalize">{c.calculation_mode}</td>
                    <td className="py-2.5 px-3.5 text-slate-600">{c.calculation_base}</td>
                    <td className="py-2.5 px-3.5 text-right font-bold text-slate-900">
                      {c.calculation_mode === "percentage"
                        ? `${c.rate_or_amount}%`
                        : c.calculation_mode === "formula"
                          ? c.formula_expression
                          : `₹${c.rate_or_amount}`}
                    </td>
                    <td className="py-2.5 px-3.5 capitalize text-slate-600">{c.unit?.replace("_", " ")}</td>
                    <td className="py-2.5 px-3.5 text-center">
                      <span
                        className={`px-2 py-0.5 text-[10px] font-semibold rounded ${
                          c.is_active !== false ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        {c.is_active !== false ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td className="py-2.5 px-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => setEditingComp({ ...c, _isNew: false, _origCode: c.code })}
                        className="p-1.5 text-blue-600 hover:bg-blue-50 rounded cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Live Billing Calculation Preview */}
      {components.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
              <Calculator className="w-4 h-4 text-blue-600" />
              <span>Live Billing Calculation Preview</span>
            </h3>
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <label className="flex items-center gap-1.5">
                <span className="text-slate-500">Basic+DA:</span>
                <input
                  type="number"
                  value={sampleBasicDa}
                  onChange={(e) => setSampleBasicDa(e.target.value)}
                  className="w-24 px-2 py-1 border border-slate-300 rounded"
                />
              </label>
              <label className="flex items-center gap-1.5">
                <span className="text-slate-500">Earned Gross:</span>
                <input
                  type="number"
                  value={sampleGross}
                  onChange={(e) => setSampleGross(e.target.value)}
                  className="w-24 px-2 py-1 border border-slate-300 rounded"
                />
              </label>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
            {previewRows.rows.map((r) => (
              <div key={r.code} className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                <div className="text-[10px] text-slate-500 truncate">{r.name}</div>
                <div className="font-bold text-slate-900 mt-0.5">₹{r.previewAmount.toFixed(2)}</div>
              </div>
            ))}
            <div className="p-2.5 rounded-lg bg-slate-900 text-white">
              <div className="text-[10px] text-slate-300">Estimated Total Bill</div>
              <div className="font-bold mt-0.5">₹{previewRows.grandTotal.toFixed(2)}</div>
            </div>
          </div>
        </div>
      )}

      {/* Version History & Comparison Panel */}
      {showHistory && (
        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
            Billing Version History
          </h3>
          {versions.length === 0 ? (
            <p className="text-xs text-slate-500">No saved versions yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {versions.map((v) => (
                <div key={v.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-slate-900">
                      Version v{v.version_number} &bull; Effective {v.effective_from}
                      {v.is_restored_from && (
                        <span className="ml-2 text-[10px] font-semibold text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded">
                          Restored from v{v.is_restored_from}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {v.reason || "—"} &bull; Changed: {(v.changed_fields || []).join(", ")} &bull; By{" "}
                      {v.updated_by_name || "Admin"} ({new Date(v.updated_at).toLocaleString()})
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setCompareVersion(compareVersion?.id === v.id ? null : v)}
                      className="px-2.5 py-1 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 font-semibold cursor-pointer"
                    >
                      {compareVersion?.id === v.id ? "Hide Diff" : "Compare"}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRestoreVersion(v)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 font-semibold cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Restore</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {compareVersion && (
            <div className="mt-3 p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-2">
              <div className="font-bold text-slate-800">
                Version v{compareVersion.version_number} Snapshot Comparison
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-500 mb-1">Previous Values</div>
                  <pre className="text-[11px] bg-white p-2 rounded border border-slate-200 overflow-x-auto max-h-40">
                    {JSON.stringify(compareVersion.previous_values || [], null, 2)}
                  </pre>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-500 mb-1">Updated Values</div>
                  <pre className="text-[11px] bg-white p-2 rounded border border-slate-200 overflow-x-auto max-h-40">
                    {JSON.stringify(compareVersion.updated_values || [], null, 2)}
                  </pre>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Add / Edit Billing Component Modal */}
      {editingComp && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-2 sm:p-4">
          <form
            onSubmit={saveCompModal}
            className="bg-white rounded-xl shadow-xl w-[95vw] sm:w-full max-w-lg max-h-[90vh] overflow-y-auto p-4 sm:p-5 space-y-3 text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h3 className="text-sm font-bold text-slate-900">
                {editingComp._isNew ? "Add Billing Component" : `Edit ${editingComp.name}`}
              </h3>
              <button type="button" onClick={() => setEditingComp(null)} className="p-1 text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Component Name *</label>
                <input
                  type="text"
                  required
                  value={editingComp.name || ""}
                  onChange={(e) => setEditingComp({ ...editingComp, name: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Unique Code</label>
                <input
                  type="text"
                  value={editingComp.code || ""}
                  onChange={(e) =>
                    setEditingComp({
                      ...editingComp,
                      code: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "_"),
                    })
                  }
                  placeholder="auto_from_name"
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-mono bg-white"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Calculation Mode</label>
                <select
                  value={editingComp.calculation_mode || "fixed"}
                  onChange={(e) => setEditingComp({ ...editingComp, calculation_mode: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
                >
                  <option value="fixed">Fixed Amount</option>
                  <option value="percentage">Percentage</option>
                  <option value="formula">Typed Formula</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Calculation Base</label>
                <select
                  value={editingComp.calculation_base || "earned_gross"}
                  onChange={(e) => setEditingComp({ ...editingComp, calculation_base: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
                >
                  <option value="basic_plus_da">Basic + DA</option>
                  <option value="earned_gross">Earned Gross</option>
                  <option value="gross_pay">Gross Pay</option>
                  <option value="ctc">CTC</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Rate / Amount</label>
                <input
                  type="number"
                  step="0.01"
                  value={editingComp.rate_or_amount ?? "0"}
                  onChange={(e) => setEditingComp({ ...editingComp, rate_or_amount: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Unit</label>
                <select
                  value={editingComp.unit || "monthly"}
                  onChange={(e) => setEditingComp({ ...editingComp, unit: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
                >
                  <option value="monthly">Monthly</option>
                  <option value="daily">Daily</option>
                  <option value="hourly">Hourly</option>
                  <option value="per_employee">Per Employee</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Rounding</label>
                <select
                  value={editingComp.rounding_mode || "two_decimals"}
                  onChange={(e) => setEditingComp({ ...editingComp, rounding_mode: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
                >
                  <option value="two_decimals">2 Decimals</option>
                  <option value="nearest_rupee">Nearest Rupee</option>
                  <option value="ceil">Round Up</option>
                  <option value="floor">Round Down</option>
                  <option value="none">No Rounding</option>
                </select>
              </div>
              <div className="flex items-center pt-5">
                <label className="flex items-center gap-2 font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={editingComp.is_active !== false}
                    onChange={(e) => setEditingComp({ ...editingComp, is_active: e.target.checked })}
                  />
                  <span>Active</span>
                </label>
              </div>
              {editingComp.calculation_mode === "formula" && (
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">Typed Formula Expression *</label>
                  <input
                    type="text"
                    required
                    value={editingComp.formula_expression || ""}
                    onChange={(e) => setEditingComp({ ...editingComp, formula_expression: e.target.value })}
                    placeholder="e.g. earned_gross * 0.02 + 100"
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-mono"
                  />
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setEditingComp(null)}
                className="px-3 py-1.5 rounded-md border border-slate-300 font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-md bg-blue-600 text-white font-semibold"
              >
                Apply Component
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
