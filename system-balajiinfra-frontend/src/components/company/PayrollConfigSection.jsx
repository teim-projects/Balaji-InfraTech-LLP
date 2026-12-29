import React, { useCallback, useEffect, useMemo, useState } from "react";
import Swal from "sweetalert2";
import { CreditCard, Save, Info } from "lucide-react";

const ALL_METHODS = ["NEFT", "RTGS", "IMPS", "Cheque", "UPI / Cash"];

export default function PayrollConfigSection({ companyId, companyName, baseApi, token }) {
  const apiRoot = useMemo(() => (baseApi || "http://127.0.0.1:8000").replace(/\/$/, ""), [baseApi]);
  const [config, setConfig] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const fetchConfig = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    try {
      const res = await fetch(`${apiRoot}/payroll/companies/${companyId}/payroll-config/`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error("Failed to load payroll configuration");
      const data = await res.json();
      setConfig(data.config);
    } catch (err) {
      Swal.fire("Error", err.message || "Could not load payroll configuration", "error");
    } finally {
      setLoading(false);
    }
  }, [apiRoot, companyId, token]);

  useEffect(() => {
    fetchConfig();
  }, [fetchConfig]);

  const handleSave = async () => {
    if (!config) return;
    setSaving(true);
    try {
      const res = await fetch(`${apiRoot}/payroll/companies/${companyId}/payroll-config/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ config }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Failed to save configuration");
      setConfig(data.config);
      Swal.fire({
        icon: "success",
        title: "Payroll Configuration Saved",
        timer: 1600,
        showConfirmButton: false,
      });
    } catch (err) {
      Swal.fire("Error", err.message || "Save failed", "error");
    } finally {
      setSaving(false);
    }
  };

  const toggleMethod = (method) => {
    setConfig((prev) => {
      const cur = prev?.enabled_methods || [];
      const next = cur.includes(method) ? cur.filter((m) => m !== method) : [...cur, method];
      return { ...prev, enabled_methods: next };
    });
  };

  const toggleExportCol = (key) => {
    setConfig((prev) => ({
      ...prev,
      export_columns: (prev?.export_columns || []).map((c) =>
        c.key === key ? { ...c, visible: !c.visible } : c
      ),
    }));
  };

  if (loading || !config) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-xs text-slate-500">
        Loading payroll configuration...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <CreditCard className="w-5 h-5 text-blue-600" />
            <span>Payroll Configuration — {companyName}</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Configure payment methods, bank export format, validation rules, and payroll export columns.
          </p>
        </div>
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50 self-start sm:self-auto"
        >
          <Save className="w-3.5 h-3.5" />
          <span>{saving ? "Saving..." : "Save Configuration"}</span>
        </button>
      </div>

      <div className="bg-blue-50/70 border border-blue-200 rounded-xl px-4 py-2.5 flex items-start gap-2.5 text-xs text-blue-900">
        <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
        <span>
          Salary earnings and statutory deductions are sourced directly from <strong>Employee Statutory Formula</strong> and{" "}
          <strong>Wage Sheet</strong> calculations. This tab governs payment processing and export rules only.
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
            Payment Methods &amp; Bank Export
          </h3>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-2">Enabled Payment Methods</label>
            <div className="flex flex-wrap gap-2">
              {ALL_METHODS.map((m) => {
                const active = (config.enabled_methods || []).includes(m);
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => toggleMethod(m)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                      active
                        ? "bg-blue-600 text-white border-blue-600"
                        : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    {m}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Bank Export Format</label>
            <select
              value={config.bank_export_format || "neft_standard"}
              onChange={(e) => setConfig({ ...config, bank_export_format: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white outline-none focus:border-blue-500"
            >
              <option value="neft_standard">Standard NEFT / NFPS (.xlsx)</option>
              <option value="icici_corp">ICICI Corporate Bulk Upload</option>
              <option value="sbi_cmp">SBI CMP Bulk Format</option>
              <option value="hdfc_enxt">HDFC E-Net Format</option>
            </select>
          </div>

          <div className="space-y-2 pt-2 border-t border-slate-100 text-xs">
            <label className="flex items-center gap-2 font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={!!config.require_bank_details}
                onChange={(e) => setConfig({ ...config, require_bank_details: e.target.checked })}
              />
              <span>Validate Bank Name, Account No. &amp; IFSC before Bank Export</span>
            </label>
            <label className="flex items-center gap-2 font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={!!config.require_approval_before_export}
                onChange={(e) => setConfig({ ...config, require_approval_before_export: e.target.checked })}
              />
              <span>Require Payroll Approval before Bank Export / Payment</span>
            </label>
            <label className="flex items-center gap-2 font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={!!config.salary_slip_integration}
                onChange={(e) => setConfig({ ...config, salary_slip_integration: e.target.checked })}
              />
              <span>Enable Salary Slip Integration &amp; NEFT Slip History</span>
            </label>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
            Payroll Export Column Mappings
          </h3>
          <div className="divide-y divide-slate-100 text-xs">
            {(config.export_columns || []).map((col) => (
              <div key={col.key} className="py-2 flex items-center justify-between gap-2">
                <span className="font-medium text-slate-700">{col.label}</span>
                <label className="inline-flex items-center gap-1.5 text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={col.visible !== false}
                    onChange={() => toggleExportCol(col.key)}
                  />
                  <span>Include</span>
                </label>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
