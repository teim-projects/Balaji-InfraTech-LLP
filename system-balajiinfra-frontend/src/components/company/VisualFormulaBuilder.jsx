import React, { useEffect, useState } from "react";
import {
  Undo2,
  Redo2,
  Delete,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Play,
} from "lucide-react";

const MATH_OPS = ["+", "-", "*", "/", "%"];
const COMP_OPS = [">", ">=", "<", "<=", "==", "!=", "and", "or"];
const PARENS_AND_DIGITS = ["(", ")", ",", "7", "8", "9", "4", "5", "6", "1", "2", "3", "0", "."];
const FUNCTIONS = [
  { label: "MIN(", insert: "MIN(" },
  { label: "MAX(", insert: "MAX(" },
  { label: "ROUND(", insert: "ROUND(" },
  { label: "IF(", insert: "IF(" },
];

export default function VisualFormulaBuilder({
  value,
  onChange,
  componentsList = [],
  companyId,
  categoryId = null,
  selfCode = "",
  apiRoot,
  headers,
  label = "Formula Expression",
  placeholder = "Click components and operators below or type formula...",
}) {
  const [history, setHistory] = useState([value || ""]);
  const [historyIdx, setHistoryIdx] = useState(0);
  const [validating, setValidating] = useState(false);
  const [validationState, setValidationState] = useState(null); // { valid: bool, message: string, preview?: number }

  useEffect(() => {
    if (value !== history[historyIdx]) {
      setHistory([value || ""]);
      setHistoryIdx(0);
      setValidationState(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selfCode]);

  const commitValue = (nextVal) => {
    const sliced = history.slice(0, historyIdx + 1);
    const updated = [...sliced, nextVal];
    setHistory(updated);
    setHistoryIdx(updated.length - 1);
    setValidationState(null);
    onChange(nextVal);
  };

  const appendToken = (token) => {
    const current = value || "";
    const needsSpace =
      current.length > 0 &&
      !current.endsWith(" ") &&
      !current.endsWith("(") &&
      !token.startsWith(")") &&
      !token.startsWith(",") &&
      !/^[0-9.]$/.test(token) &&
      !(/^[0-9.]$/.test(current.slice(-1)) && /^[0-9.]$/.test(token));
    const sep = needsSpace ? " " : "";
    commitValue(`${current}${sep}${token}`);
  };

  const handleUndo = () => {
    if (historyIdx > 0) {
      const nextIdx = historyIdx - 1;
      setHistoryIdx(nextIdx);
      setValidationState(null);
      onChange(history[nextIdx]);
    }
  };

  const handleRedo = () => {
    if (historyIdx < history.length - 1) {
      const nextIdx = historyIdx + 1;
      setHistoryIdx(nextIdx);
      setValidationState(null);
      onChange(history[nextIdx]);
    }
  };

  const handleBackspace = () => {
    const current = value || "";
    if (!current) return;
    commitValue(current.slice(0, -1));
  };

  const handleClear = () => {
    commitValue("");
  };

  const handleValidate = async () => {
    if (!value || !String(value).trim()) {
      setValidationState({ valid: false, message: "Please enter or build a formula first." });
      return;
    }
    setValidating(true);
    try {
      const res = await fetch(`${apiRoot}/payroll/salary-components/validate-formula/`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          company: companyId ? Number(companyId) : null,
          category: categoryId ? Number(categoryId) : null,
          code: selfCode || "",
          formula_expression: value,
          sample_context: {
            basic: 15239,
            da: 0,
            cca_site_allowance: 500,
            attendance_bonus: 0,
            hra: 761.95,
            bonus: 1269,
            leave_encashment: 733,
            transport: 1500,
            uniform_shoes: 300,
            gross_salary: 17770,
            calculation_days: 27,
            standard_working_hours: 8,
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setValidationState({
          valid: false,
          message: data.detail || "Formula is invalid. Please check syntax and variables.",
        });
      } else {
        setValidationState({
          valid: true,
          message: `Valid formula! Sample preview: ₹${Number(data.preview_value || 0).toLocaleString()}`,
          preview: data.preview_value,
        });
      }
    } catch {
      setValidationState({
        valid: false,
        message: "Unable to reach validation service. Check connection.",
      });
    } finally {
      setValidating(false);
    }
  };

  return (
    <div className="border border-slate-200 rounded-lg bg-slate-50/70 p-3 space-y-2.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold text-slate-700">{label}</span>
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={handleUndo}
            disabled={historyIdx <= 0}
            title="Undo"
            className="px-2 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 cursor-pointer flex items-center gap-1"
          >
            <Undo2 className="w-3 h-3" />
            <span className="hidden sm:inline">Undo</span>
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={historyIdx >= history.length - 1}
            title="Redo"
            className="px-2 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 cursor-pointer flex items-center gap-1"
          >
            <Redo2 className="w-3 h-3" />
            <span className="hidden sm:inline">Redo</span>
          </button>
          <button
            type="button"
            onClick={handleBackspace}
            title="Backspace"
            className="px-2 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 cursor-pointer flex items-center gap-1"
          >
            <Delete className="w-3 h-3" />
            <span className="hidden sm:inline">Back</span>
          </button>
          <button
            type="button"
            onClick={handleClear}
            title="Clear"
            className="px-2 py-1 rounded border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 cursor-pointer flex items-center gap-1"
          >
            <Trash2 className="w-3 h-3" />
            <span className="hidden sm:inline">Clear</span>
          </button>
          <button
            type="button"
            onClick={handleValidate}
            disabled={validating}
            title="Validate Formula & Preview"
            className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer flex items-center gap-1 disabled:opacity-50"
          >
            <Play className="w-3 h-3" />
            <span>{validating ? "Checking..." : "Validate"}</span>
          </button>
        </div>
      </div>

      <textarea
        rows={2}
        value={value || ""}
        onChange={(e) => commitValue(e.target.value)}
        placeholder={placeholder}
        className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white font-mono text-xs text-slate-900 focus:ring-2 focus:ring-blue-500 outline-none break-words"
      />

      {validationState && (
        <div
          className={`px-3 py-2 rounded-md flex items-start gap-2 text-xs ${
            validationState.valid
              ? "bg-emerald-50 border border-emerald-200 text-emerald-800"
              : "bg-rose-50 border border-rose-200 text-rose-800"
          }`}
        >
          {validationState.valid ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          )}
          <span className="break-words">{validationState.message}</span>
        </div>
      )}

      {/* Clickable Component Tokens */}
      <div className="space-y-1.5">
        <div className="text-[11px] font-semibold text-slate-500">Salary Components (Click to insert)</div>
        <div className="flex flex-wrap gap-1.5">
          {componentsList
            .filter((c) => c.code !== selfCode)
            .map((c) => (
              <button
                key={c.code}
                type="button"
                onClick={() => appendToken(c.code)}
                title={`${c.name} (${c.code})`}
                className="px-2 py-1 rounded bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 font-medium cursor-pointer"
              >
                {c.name}
              </button>
            ))}
          <button
            type="button"
            onClick={() => appendToken("calculation_days")}
            className="px-2 py-1 rounded bg-slate-200/80 hover:bg-slate-300 text-slate-700 font-mono text-[11px] cursor-pointer"
          >
            calculation_days
          </button>
          <button
            type="button"
            onClick={() => appendToken("standard_working_hours")}
            className="px-2 py-1 rounded bg-slate-200/80 hover:bg-slate-300 text-slate-700 font-mono text-[11px] cursor-pointer"
          >
            standard_working_hours
          </button>
        </div>
      </div>

      {/* Operators, Functions & Keypad */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
        <div className="space-y-1">
          <div className="text-[11px] font-semibold text-slate-500">Functions &amp; Operators</div>
          <div className="flex flex-wrap gap-1">
            {FUNCTIONS.map((f) => (
              <button
                key={f.label}
                type="button"
                onClick={() => appendToken(f.insert)}
                className="px-2 py-1 rounded bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 font-mono font-semibold cursor-pointer"
              >
                {f.label}
              </button>
            ))}
            {MATH_OPS.map((op) => (
              <button
                key={op}
                type="button"
                onClick={() => appendToken(op)}
                className="px-2.5 py-1 rounded bg-white hover:bg-slate-100 border border-slate-300 font-mono font-bold cursor-pointer"
              >
                {op}
              </button>
            ))}
            {COMP_OPS.map((op) => (
              <button
                key={op}
                type="button"
                onClick={() => appendToken(op)}
                className="px-2 py-1 rounded bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-mono cursor-pointer"
              >
                {op}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1">
          <div className="text-[11px] font-semibold text-slate-500">Numbers &amp; Parentheses</div>
          <div className="flex flex-wrap gap-1">
            {PARENS_AND_DIGITS.map((ch) => (
              <button
                key={ch}
                type="button"
                onClick={() => appendToken(ch)}
                className="px-2.5 py-1 rounded bg-white hover:bg-slate-100 border border-slate-300 font-mono font-semibold cursor-pointer"
              >
                {ch}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
