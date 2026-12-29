import React, { useCallback, useEffect, useMemo, useState } from "react";
import Swal from "sweetalert2";
import VisualFormulaBuilder from "./VisualFormulaBuilder";
import ResponsiveTabNav from "../common/ResponsiveTabNav";
import {
  Plus,
  Search,
  Edit3,
  Copy,
  Power,
  Calculator,
  ShieldCheck,
  Layers,
  Play,
  History,
  Save,
  Trash2,
  X,
  AlertTriangle,
  Sparkles,
  CheckCircle2,
} from "lucide-react";

function formatApiError(errObj, fallback = "Operation failed") {
  if (!errObj) return fallback;
  if (typeof errObj === "string") return errObj;
  if (errObj.detail) return String(errObj.detail);
  const parts = [];
  for (const [k, v] of Object.entries(errObj)) {
    const val = Array.isArray(v) ? v.join(", ") : String(v);
    parts.push(k === "non_field_errors" ? val : `${k}: ${val}`);
  }
  return parts.length > 0 ? parts.join(" | ") : fallback;
}

const ROUNDING_OPTIONS = [
  { value: "two_decimals", label: "2 Decimals (0.00)" },
  { value: "round", label: "Nearest Integer" },
  { value: "ceil", label: "Round Up (Ceil)" },
  { value: "floor", label: "Round Down (Floor)" },
  { value: "none", label: "No Rounding" },
];

const COMPONENT_MODES = [
  { value: "fixed", label: "Fixed Amount" },
  { value: "category_fixed", label: "Category-wise Fixed" },
  { value: "percentage", label: "Percentage" },
  { value: "manual", label: "Manual Input" },
  { value: "formula", label: "Custom Formula" },
  { value: "conditional", label: "Conditional Formula" },
];

const STATUTORY_MODES = [
  { value: "percentage", label: "Percentage" },
  { value: "fixed", label: "Fixed Amount" },
  { value: "slab", label: "Slab-based" },
  { value: "formula", label: "Custom Formula" },
  { value: "conditional", label: "Conditional Formula" },
];

const EMPTY_CATEGORY = {
  id: null,
  name: "",
  code: "",
  pay_frequency: "monthly",
  basic_salary: "0.00",
  da: "0.00",
  cca_site_allowance: "0.00",
  attendance_bonus_default: "0.00",
  transport_allowance: "1500.00",
  default_calculation_days: 27,
  standard_working_hours: "8.00",
  effective_from: new Date().toISOString().slice(0, 10),
  is_active: true,
  other_fixed_allowances: { uniform_shoes: 300, leave_encashment_ref: 0 },
};

const EMPTY_COMPONENT = {
  id: null,
  code: "",
  name: "",
  component_type: "custom",
  calculation_mode: "fixed",
  fixed_amount: "0.00",
  percentage: "0.00",
  calculation_base: "basic",
  formula_expression: "",
  condition_expression: "",
  true_expression: "",
  false_expression: "",
  rounding_mode: "two_decimals",
  min_limit: "",
  max_limit: "",
  include_in_gross: false,
  include_in_ctc: false,
  is_enabled: true,
  is_custom: true,
  sort_order: 50,
  effective_from: new Date().toISOString().slice(0, 10),
};

const EMPTY_STATUTORY_RULE = {
  id: null,
  code: "",
  name: "",
  contribution_side: "employee",
  calculation_mode: "percentage",
  calculation_base: "basic",
  percentage: "0.00",
  fixed_amount: "0.00",
  wage_ceiling: "",
  max_contribution_limit: "",
  min_wage_threshold: "",
  eligibility_condition: "",
  formula_expression: "",
  slabs: [],
  rounding_mode: "two_decimals",
  include_in_ctc: false,
  is_enabled: true,
  is_custom: true,
  effective_from: new Date().toISOString().slice(0, 10),
  effective_to: "",
};

export default function EmployeeStatutorySection({
  companyId,
  companyName,
  baseApi,
  token,
}) {
  const apiRoot = useMemo(() => baseApi.replace(/\/$/, ""), [baseApi]);
  const headers = useMemo(
    () => ({
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    }),
    [token]
  );

  const [subTab, setSubTab] = useState("categories"); // categories | salary_formulas | statutory_formulas | simulation | versions

  // Data state
  const [categories, setCategories] = useState([]);
  const [components, setComponents] = useState([]);
  const [statutoryRules, setStatutoryRules] = useState([]);
  const [versions, setVersions] = useState([]);
  const [loading, setLoading] = useState(false);

  // Subsection A: Category Master
  const [catSearch, setCatSearch] = useState("");
  const [catStatusFilter, setCatStatusFilter] = useState("all");
  const [showCatModal, setShowCatModal] = useState(false);
  const [catForm, setCatForm] = useState(EMPTY_CATEGORY);
  const [newAllowanceKey, setNewAllowanceKey] = useState("");
  const [newAllowanceVal, setNewAllowanceVal] = useState("");
  const [savingCat, setSavingCat] = useState(false);

  // Subsection B: Salary Formulas
  const [formulaScopeCatId, setFormulaScopeCatId] = useState(""); // "" = company default
  const [showCompModal, setShowCompModal] = useState(false);
  const [compForm, setCompForm] = useState(EMPTY_COMPONENT);
  const [savingComp, setSavingComp] = useState(false);

  // Subsection C: Statutory Rules
  const [ruleScopeCatId, setRuleScopeCatId] = useState(""); // "" = company default
  const [showRuleModal, setShowRuleModal] = useState(false);
  const [ruleForm, setRuleForm] = useState(EMPTY_STATUTORY_RULE);
  const [savingRule, setSavingRule] = useState(false);

  // Live Simulation
  const [simCategoryId, setSimCategoryId] = useState("");
  const [simAttendanceBonus, setSimAttendanceBonus] = useState("0");
  const [simCalcDays, setSimCalcDays] = useState("");
  const [simResult, setSimResult] = useState(null);
  const [simLoading, setSimLoading] = useState(false);

  const fetchAll = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    try {
      const [catRes, compRes, ruleRes, verRes] = await Promise.all([
        fetch(`${apiRoot}/payroll/salary-categories/?company=${companyId}`, { headers }),
        fetch(`${apiRoot}/payroll/salary-components/?company=${companyId}`, { headers }),
        fetch(`${apiRoot}/payroll/statutory-rules/?company=${companyId}`, { headers }),
        fetch(`${apiRoot}/payroll/statutory-versions/?company=${companyId}`, { headers }),
      ]);
      if (catRes.ok) {
        const catData = await catRes.json();
        const list = Array.isArray(catData) ? catData : catData.results || [];
        setCategories(list);
        if (list.length > 0 && !simCategoryId) {
          const firstActive = list.find((c) => c.is_active) || list[0];
          setSimCategoryId(String(firstActive.id));
        }
      }
      if (compRes.ok) {
        const compData = await compRes.json();
        setComponents(Array.isArray(compData) ? compData : compData.results || []);
      }
      if (ruleRes.ok) {
        const ruleData = await ruleRes.json();
        setStatutoryRules(Array.isArray(ruleData) ? ruleData : ruleData.results || []);
      }
      if (verRes.ok) {
        const verData = await verRes.json();
        setVersions(Array.isArray(verData) ? verData : verData.results || []);
      }
    } catch (err) {
      console.error("Failed to fetch employee statutory configs:", err);
    } finally {
      setLoading(false);
    }
  }, [apiRoot, companyId, headers, simCategoryId]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  // ── Category Master Handlers ───────────────────────────────────────────────
  const filteredCategories = useMemo(() => {
    const q = catSearch.trim().toLowerCase();
    return categories.filter((c) => {
      if (catStatusFilter === "active" && !c.is_active) return false;
      if (catStatusFilter === "inactive" && c.is_active) return false;
      if (!q) return true;
      return (
        String(c.name || "").toLowerCase().includes(q) ||
        String(c.code || "").toLowerCase().includes(q)
      );
    });
  }, [categories, catSearch, catStatusFilter]);

  const openAddCategory = () => {
    setCatForm({ ...EMPTY_CATEGORY, other_fixed_allowances: { uniform_shoes: 300, leave_encashment_ref: 0 } });
    setShowCatModal(true);
  };

  const openEditCategory = (cat) => {
    setCatForm({
      ...cat,
      other_fixed_allowances: { ...(cat.other_fixed_allowances || {}) },
    });
    setShowCatModal(true);
  };

  const handleSaveCategory = async (e) => {
    e.preventDefault();
    if (!catForm.name.trim() || !catForm.code.trim()) {
      Swal.fire("Validation", "Category Name and Unique Code are required.", "warning");
      return;
    }
    setSavingCat(true);
    try {
      const payload = {
        company: Number(companyId),
        name: catForm.name.trim(),
        code: catForm.code.trim(),
        pay_frequency: catForm.pay_frequency || "monthly",
        basic_salary: Number(catForm.basic_salary || 0),
        da: Number(catForm.da || 0),
        cca_site_allowance: Number(catForm.cca_site_allowance || 0),
        attendance_bonus_default: Number(catForm.attendance_bonus_default || 0),
        transport_allowance: Number(catForm.transport_allowance || 0),
        default_calculation_days: Number(catForm.default_calculation_days || 27),
        standard_working_hours: Number(catForm.standard_working_hours || 8),
        effective_from: catForm.effective_from || new Date().toISOString().slice(0, 10),
        is_active: Boolean(catForm.is_active),
        other_fixed_allowances: catForm.other_fixed_allowances || {},
      };
      const url = catForm.id
        ? `${apiRoot}/payroll/salary-categories/${catForm.id}/`
        : `${apiRoot}/payroll/salary-categories/`;
      const method = catForm.id ? "PATCH" : "POST";
      const res = await fetch(url, { method, headers, body: JSON.stringify(payload) });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(formatApiError(err, "Failed to save category"));
      }
      setShowCatModal(false);
      await fetchAll();
      Swal.fire({ icon: "success", title: "Category Saved", timer: 1300, showConfirmButton: false });
    } catch (err) {
      Swal.fire("Error", err.message || "Failed to save category", "error");
    } finally {
      setSavingCat(false);
    }
  };

  const handleDuplicateCategory = async (cat) => {
    try {
      const res = await fetch(`${apiRoot}/payroll/salary-categories/${cat.id}/duplicate/`, {
        method: "POST",
        headers,
      });
      if (!res.ok) throw new Error("Failed to duplicate category");
      await fetchAll();
      Swal.fire({ icon: "success", title: "Category Duplicated", timer: 1200, showConfirmButton: false });
    } catch (err) {
      Swal.fire("Error", err.message, "error");
    }
  };

  const handleToggleCategory = async (cat) => {
    try {
      const res = await fetch(`${apiRoot}/payroll/salary-categories/${cat.id}/toggle-active/`, {
        method: "POST",
        headers,
      });
      if (!res.ok) throw new Error("Failed to update status");
      await fetchAll();
    } catch (err) {
      Swal.fire("Error", err.message, "error");
    }
  };

  const handleSeedObservedCategories = async () => {
    try {
      const res = await fetch(`${apiRoot}/payroll/salary-categories/seed-observed-defaults/`, {
        method: "POST",
        headers,
        body: JSON.stringify({ company: Number(companyId) }),
      });
      if (!res.ok) throw new Error("Failed to seed observed categories");
      await fetchAll();
      Swal.fire({ icon: "success", title: "Observed Categories Loaded", timer: 1400, showConfirmButton: false });
    } catch (err) {
      Swal.fire("Error", err.message, "error");
    }
  };

  // ── Salary Formula Handlers ────────────────────────────────────────────────
  const scopedComponents = useMemo(() => {
    const catIdNum = formulaScopeCatId ? Number(formulaScopeCatId) : null;
    if (!catIdNum) {
      return components.filter((c) => !c.category);
    }
    const defaults = components.filter((c) => !c.category);
    const overrides = components.filter((c) => c.category === catIdNum);
    const map = {};
    defaults.forEach((d) => {
      map[d.code] = { ...d, _isOverride: false };
    });
    overrides.forEach((o) => {
      map[o.code] = { ...o, _isOverride: true };
    });
    return Object.values(map).sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
  }, [components, formulaScopeCatId]);

  const handleInitDefaultComponents = async () => {
    try {
      const res = await fetch(`${apiRoot}/payroll/salary-components/initialize-defaults/`, {
        method: "POST",
        headers,
        body: JSON.stringify({ company: Number(companyId) }),
      });
      if (!res.ok) throw new Error("Failed to initialize salary components");
      await fetchAll();
      Swal.fire({ icon: "success", title: "Default Salary Components Created", timer: 1300, showConfirmButton: false });
    } catch (err) {
      Swal.fire("Error", err.message, "error");
    }
  };

  const openEditComponent = (comp) => {
    const catIdNum = formulaScopeCatId ? Number(formulaScopeCatId) : null;
    // If editing a company default while viewing a category scope, create a category override
    const isCreatingOverride = Boolean(catIdNum && !comp._isOverride);
    setCompForm({
      ...EMPTY_COMPONENT,
      ...comp,
      id: isCreatingOverride ? null : comp.id,
      category: catIdNum,
      fixed_amount: String(comp.fixed_amount ?? "0"),
      percentage: String(comp.percentage ?? "0"),
      min_limit: comp.min_limit ?? "",
      max_limit: comp.max_limit ?? "",
    });
    setShowCompModal(true);
  };

  const handleSaveComponent = async (e) => {
    e.preventDefault();
    if (!compForm.code.trim() || !compForm.name.trim()) {
      Swal.fire("Validation", "Component Code and Name are required.", "warning");
      return;
    }
    setSavingComp(true);
    try {
      const payload = {
        company: Number(companyId),
        category: formulaScopeCatId ? Number(formulaScopeCatId) : null,
        code: compForm.code.trim().toLowerCase().replace(/\s+/g, "_"),
        name: compForm.name.trim(),
        component_type: compForm.component_type || "custom",
        calculation_mode: compForm.calculation_mode,
        fixed_amount: Number(compForm.fixed_amount || 0),
        percentage: Number(compForm.percentage || 0),
        calculation_base: compForm.calculation_base || "",
        formula_expression: compForm.formula_expression || "",
        condition_expression: compForm.condition_expression || "",
        true_expression: compForm.true_expression || "",
        false_expression: compForm.false_expression || "",
        rounding_mode: compForm.rounding_mode || "two_decimals",
        min_limit: compForm.min_limit !== "" && compForm.min_limit !== null ? Number(compForm.min_limit) : null,
        max_limit: compForm.max_limit !== "" && compForm.max_limit !== null ? Number(compForm.max_limit) : null,
        include_in_gross: Boolean(compForm.include_in_gross),
        include_in_ctc: Boolean(compForm.include_in_ctc),
        is_enabled: Boolean(compForm.is_enabled),
        is_custom: Boolean(compForm.is_custom),
        sort_order: Number(compForm.sort_order || 50),
        effective_from: compForm.effective_from || new Date().toISOString().slice(0, 10),
      };
      const url = compForm.id
        ? `${apiRoot}/payroll/salary-components/${compForm.id}/`
        : `${apiRoot}/payroll/salary-components/`;
      const method = compForm.id ? "PATCH" : "POST";
      const res = await fetch(url, { method, headers, body: JSON.stringify(payload) });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(formatApiError(err, "Invalid formula or component configuration"));
      }
      setShowCompModal(false);
      await fetchAll();
      Swal.fire({ icon: "success", title: "Salary Formula Saved", timer: 1300, showConfirmButton: false });
    } catch (err) {
      Swal.fire("Formula Validation Error", err.message, "error");
    } finally {
      setSavingComp(false);
    }
  };

  const handleToggleComponentEnabled = async (comp) => {
    const catIdNum = formulaScopeCatId ? Number(formulaScopeCatId) : null;
    try {
      if (catIdNum && !comp._isOverride) {
        const res = await fetch(`${apiRoot}/payroll/salary-components/`, {
          method: "POST",
          headers,
          body: JSON.stringify({
            ...comp,
            id: undefined,
            company: Number(companyId),
            category: catIdNum,
            is_enabled: !comp.is_enabled,
          }),
        });
        if (!res.ok) throw new Error("Failed to save category override");
      } else {
        const res = await fetch(`${apiRoot}/payroll/salary-components/${comp.id}/`, {
          method: "PATCH",
          headers,
          body: JSON.stringify({ is_enabled: !comp.is_enabled }),
        });
        if (!res.ok) throw new Error("Failed to toggle component");
      }
      await fetchAll();
    } catch (err) {
      Swal.fire("Error", err.message, "error");
    }
  };

  const handleDeleteComponent = async (comp) => {
    if (!comp.id) return;
    try {
      const res = await fetch(`${apiRoot}/payroll/salary-components/${comp.id}/`, {
        method: "DELETE",
        headers,
      });
      if (!res.ok) throw new Error("Failed to delete component");
      await fetchAll();
    } catch (err) {
      Swal.fire("Error", err.message, "error");
    }
  };

  // ── Statutory Rule Handlers ────────────────────────────────────────────────
  const scopedRules = useMemo(() => {
    const catIdNum = ruleScopeCatId ? Number(ruleScopeCatId) : null;
    if (!catIdNum) {
      return statutoryRules.filter((r) => !r.category);
    }
    const defaults = statutoryRules.filter((r) => !r.category);
    const overrides = statutoryRules.filter((r) => r.category === catIdNum);
    const map = {};
    defaults.forEach((d) => {
      map[d.code] = { ...d, _isOverride: false };
    });
    overrides.forEach((o) => {
      map[o.code] = { ...o, _isOverride: true };
    });
    return Object.values(map);
  }, [statutoryRules, ruleScopeCatId]);

  const handleInitDefaultRules = async () => {
    try {
      const res = await fetch(`${apiRoot}/payroll/statutory-rules/initialize-defaults/`, {
        method: "POST",
        headers,
        body: JSON.stringify({ company: Number(companyId) }),
      });
      if (!res.ok) throw new Error("Failed to initialize statutory rules");
      await fetchAll();
      Swal.fire({ icon: "success", title: "Default Statutory Rules Created", timer: 1300, showConfirmButton: false });
    } catch (err) {
      Swal.fire("Error", err.message, "error");
    }
  };

  const openEditRule = (rule) => {
    const catIdNum = ruleScopeCatId ? Number(ruleScopeCatId) : null;
    const isCreatingOverride = Boolean(catIdNum && !rule._isOverride);
    setRuleForm({
      ...EMPTY_STATUTORY_RULE,
      ...rule,
      id: isCreatingOverride ? null : rule.id,
      category: catIdNum,
      percentage: String(rule.percentage ?? "0"),
      fixed_amount: String(rule.fixed_amount ?? "0"),
      wage_ceiling: rule.wage_ceiling ?? "",
      max_contribution_limit: rule.max_contribution_limit ?? "",
      min_wage_threshold: rule.min_wage_threshold ?? "",
      effective_to: rule.effective_to ?? "",
    });
    setShowRuleModal(true);
  };

  const handleSaveRule = async (e) => {
    e.preventDefault();
    if (!ruleForm.code.trim() || !ruleForm.name.trim()) {
      Swal.fire("Validation", "Rule Code and Name are required.", "warning");
      return;
    }
    setSavingRule(true);
    try {
      const payload = {
        company: Number(companyId),
        category: ruleScopeCatId ? Number(ruleScopeCatId) : null,
        code: ruleForm.code.trim().toLowerCase().replace(/\s+/g, "_"),
        name: ruleForm.name.trim(),
        contribution_side: ruleForm.contribution_side,
        calculation_mode: ruleForm.calculation_mode,
        calculation_base: ruleForm.calculation_base || "basic",
        percentage: Number(ruleForm.percentage || 0),
        fixed_amount: Number(ruleForm.fixed_amount || 0),
        wage_ceiling: ruleForm.wage_ceiling !== "" && ruleForm.wage_ceiling !== null ? Number(ruleForm.wage_ceiling) : null,
        max_contribution_limit: ruleForm.max_contribution_limit !== "" && ruleForm.max_contribution_limit !== null ? Number(ruleForm.max_contribution_limit) : null,
        min_wage_threshold: ruleForm.min_wage_threshold !== "" && ruleForm.min_wage_threshold !== null ? Number(ruleForm.min_wage_threshold) : null,
        eligibility_condition: ruleForm.eligibility_condition || "",
        formula_expression: ruleForm.formula_expression || "",
        slabs: Array.isArray(ruleForm.slabs) ? ruleForm.slabs : [],
        rounding_mode: ruleForm.rounding_mode || "two_decimals",
        include_in_ctc: Boolean(ruleForm.include_in_ctc),
        is_enabled: Boolean(ruleForm.is_enabled),
        is_custom: Boolean(ruleForm.is_custom),
        effective_from: ruleForm.effective_from || new Date().toISOString().slice(0, 10),
        effective_to: ruleForm.effective_to || null,
      };
      const url = ruleForm.id
        ? `${apiRoot}/payroll/statutory-rules/${ruleForm.id}/`
        : `${apiRoot}/payroll/statutory-rules/`;
      const method = ruleForm.id ? "PATCH" : "POST";
      const res = await fetch(url, { method, headers, body: JSON.stringify(payload) });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(formatApiError(err, "Failed to save statutory rule"));
      }
      setShowRuleModal(false);
      await fetchAll();
      Swal.fire({ icon: "success", title: "Statutory Rule Saved", timer: 1300, showConfirmButton: false });
    } catch (err) {
      Swal.fire("Error", err.message, "error");
    } finally {
      setSavingRule(false);
    }
  };

  // ── Live Simulation Handler ────────────────────────────────────────────────
  const runSimulation = useCallback(async () => {
    if (!companyId || !simCategoryId) {
      setSimResult(null);
      return;
    }
    setSimLoading(true);
    try {
      const res = await fetch(`${apiRoot}/payroll/employee-salary-structures/calculate-preview/`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          company: Number(companyId),
          category_id: Number(simCategoryId),
          manual_inputs: {
            attendance_bonus: Number(simAttendanceBonus || 0),
            ...(simCalcDays ? { calculation_days: Number(simCalcDays) } : {}),
          },
        }),
      });
      if (res.ok) {
        setSimResult(await res.json());
      }
    } catch (err) {
      console.error("Simulation failed:", err);
    } finally {
      setSimLoading(false);
    }
  }, [apiRoot, companyId, headers, simAttendanceBonus, simCalcDays, simCategoryId]);

  useEffect(() => {
    if (subTab === "simulation" && simCategoryId) {
      runSimulation();
    }
  }, [subTab, simCategoryId, runSimulation]);

  return (
    <div className="space-y-4">
      {/* Header & Subsection Switcher */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-blue-600" />
            <span>Employee Statutory &amp; Salary Structure — {companyName}</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Isolated company configuration for category salary masters, dynamic salary formulas, nominal statutory rules, and live simulation.
          </p>
        </div>

        <ResponsiveTabNav
          tabs={[
            { id: "categories", label: "A. Category Salary Master", icon: Layers },
            { id: "salary_formulas", label: "B. Salary Formulas", icon: Calculator },
            { id: "statutory_formulas", label: "C. Statutory Formulas", icon: ShieldCheck },
            { id: "simulation", label: "Live Simulation", icon: Play },
            { id: "versions", label: `Versions (${versions.length})`, icon: History },
          ]}
          activeTab={subTab}
          onChange={setSubTab}
          label="Employee statutory sections"
          className="w-full lg:w-auto"
        />
      </div>

      {loading && (
        <div className="bg-white rounded-xl border border-slate-200 p-6 text-center text-xs text-slate-500">
          Loading company statutory configuration...
        </div>
      )}

      {/* ── SUBSECTION A: Category-wise Salary Master ── */}
      {subTab === "categories" && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3 bg-slate-50/50">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                <input
                  type="text"
                  value={catSearch}
                  onChange={(e) => setCatSearch(e.target.value)}
                  placeholder="Search category name or code..."
                  className="pl-8 pr-3 py-1.5 border border-slate-300 rounded-md text-xs bg-white outline-none focus:border-blue-500"
                />
              </div>
              <select
                value={catStatusFilter}
                onChange={(e) => setCatStatusFilter(e.target.value)}
                className="px-2.5 py-1.5 border border-slate-300 rounded-md text-xs bg-white outline-none"
              >
                <option value="all">All Status</option>
                <option value="active">Active Only</option>
                <option value="inactive">Inactive Only</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {categories.length === 0 && (
                <button
                  type="button"
                  onClick={handleSeedObservedCategories}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-md text-xs font-semibold cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Load Standard 9 Categories</span>
                </button>
              )}
              <button
                type="button"
                onClick={openAddCategory}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-md text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Category</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2.5 font-semibold">Category</th>
                  <th className="px-3 py-2.5 font-semibold">Code</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Basic</th>
                  <th className="px-3 py-2.5 font-semibold text-right">DA</th>
                  <th className="px-3 py-2.5 font-semibold text-right">CCA / Site</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Att. Bonus</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Transport</th>
                  <th className="px-3 py-2.5 font-semibold text-center">Days</th>
                  <th className="px-3 py-2.5 font-semibold">Effective From</th>
                  <th className="px-3 py-2.5 font-semibold text-center">Status</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredCategories.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="px-4 py-8 text-center text-slate-500">
                      No salary categories configured for {companyName}. Click <strong>Add Category</strong> or{" "}
                      <strong>Load Standard 9 Categories</strong>.
                    </td>
                  </tr>
                ) : (
                  filteredCategories.map((cat) => (
                    <tr key={cat.id} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2.5 font-semibold text-slate-900">{cat.name}</td>
                      <td className="px-3 py-2.5 font-mono text-[11px] text-slate-600">{cat.code}</td>
                      <td className="px-3 py-2.5 text-right font-medium">₹{Number(cat.basic_salary).toLocaleString()}</td>
                      <td className="px-3 py-2.5 text-right">₹{Number(cat.da).toLocaleString()}</td>
                      <td className="px-3 py-2.5 text-right">₹{Number(cat.cca_site_allowance).toLocaleString()}</td>
                      <td className="px-3 py-2.5 text-right">₹{Number(cat.attendance_bonus_default).toLocaleString()}</td>
                      <td className="px-3 py-2.5 text-right">₹{Number(cat.transport_allowance).toLocaleString()}</td>
                      <td className="px-3 py-2.5 text-center">{cat.default_calculation_days}</td>
                      <td className="px-3 py-2.5 text-slate-600">{cat.effective_from}</td>
                      <td className="px-3 py-2.5 text-center">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                            cat.is_active ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600"
                          }`}
                        >
                          {cat.is_active ? "Active" : "Inactive"}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditCategory(cat)}
                            title="Edit Category"
                            className="p-1.5 rounded bg-amber-50 hover:bg-amber-100 text-amber-700 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDuplicateCategory(cat)}
                            title="Duplicate Category"
                            className="p-1.5 rounded bg-blue-50 hover:bg-blue-100 text-blue-700 cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleCategory(cat)}
                            title={cat.is_active ? "Deactivate" : "Activate"}
                            className={`p-1.5 rounded cursor-pointer ${
                              cat.is_active
                                ? "bg-rose-50 hover:bg-rose-100 text-rose-700"
                                : "bg-emerald-50 hover:bg-emerald-100 text-emerald-700"
                            }`}
                          >
                            <Power className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── SUBSECTION B: Employee Salary Formulas ── */}
      {subTab === "salary_formulas" && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3 bg-slate-50/50">
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-xs font-semibold text-slate-700">Formula Scope:</label>
              <select
                value={formulaScopeCatId}
                onChange={(e) => setFormulaScopeCatId(e.target.value)}
                className="px-3 py-1.5 border border-slate-300 rounded-md text-xs bg-white font-medium outline-none"
              >
                <option value="">Company Default Formulas</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    Category Override: {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {components.filter((c) => !c.category).length === 0 && (
                <button
                  type="button"
                  onClick={handleInitDefaultComponents}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-md text-xs font-semibold cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Initialize Default Formulas</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setCompForm({
                    ...EMPTY_COMPONENT,
                    category: formulaScopeCatId ? Number(formulaScopeCatId) : null,
                  });
                  setShowCompModal(true);
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-md text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Custom Component</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2.5 font-semibold">Component</th>
                  <th className="px-3 py-2.5 font-semibold">Mode</th>
                  <th className="px-3 py-2.5 font-semibold">Base / Expression</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Value / %</th>
                  <th className="px-3 py-2.5 font-semibold">Rounding</th>
                  <th className="px-3 py-2.5 font-semibold text-center">Gross / CTC</th>
                  <th className="px-3 py-2.5 font-semibold text-center">Enabled</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {scopedComponents.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                      No salary components configured yet. Click <strong>Initialize Default Formulas</strong> to load standard components (Basic, HRA 5%, Bonus 8.33%, Leave Encashment, Gross, CTC).
                    </td>
                  </tr>
                ) : (
                  scopedComponents.map((comp) => (
                    <tr key={`${comp.code}-${comp.id || "def"}`} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2.5">
                        <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                          <span>{comp.name}</span>
                          {comp._isOverride && (
                            <span className="px-1.5 py-0.5 text-[10px] bg-amber-100 text-amber-800 rounded font-semibold">
                              Override
                            </span>
                          )}
                          {comp.is_custom && (
                            <span className="px-1.5 py-0.5 text-[10px] bg-blue-100 text-blue-700 rounded font-semibold">
                              Custom
                            </span>
                          )}
                        </div>
                        <div className="font-mono text-[10px] text-slate-400">{comp.code}</div>
                      </td>
                      <td className="px-3 py-2.5 capitalize">{comp.calculation_mode.replace("_", " ")}</td>
                      <td className="px-3 py-2.5 text-xs text-slate-700 max-w-xs break-words whitespace-normal font-mono text-[11px]">
                        {comp.calculation_mode === "formula"
                          ? comp.formula_expression
                          : comp.calculation_mode === "conditional"
                          ? `IF (${comp.condition_expression}) THEN ${comp.true_expression} ELSE ${comp.false_expression}`
                          : comp.calculation_base || "-"}
                      </td>
                      <td className="px-3 py-2.5 text-right font-medium">
                        {comp.calculation_mode === "percentage"
                          ? `${comp.percentage}%`
                          : comp.calculation_mode === "fixed"
                          ? `₹${Number(comp.fixed_amount).toLocaleString()}`
                          : "-"}
                      </td>
                      <td className="px-3 py-2.5 text-slate-600">{comp.rounding_mode}</td>
                      <td className="px-3 py-2.5 text-center">
                        <span className="text-[11px] text-slate-600">
                          {comp.include_in_gross ? "Gross " : ""}
                          {comp.include_in_ctc ? "CTC" : ""}
                          {!comp.include_in_gross && !comp.include_in_ctc ? "-" : ""}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <input
                          type="checkbox"
                          checked={Boolean(comp.is_enabled)}
                          onChange={() => handleToggleComponentEnabled(comp)}
                          className="rounded border-slate-300 text-blue-600 cursor-pointer"
                        />
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditComponent(comp)}
                            className="p-1.5 rounded bg-amber-50 hover:bg-amber-100 text-amber-700 cursor-pointer"
                            title="Edit Formula"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          {(comp.is_custom || comp._isOverride) && comp.id && (
                            <button
                              type="button"
                              onClick={() => handleDeleteComponent(comp)}
                              className="p-1.5 rounded bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer"
                              title="Delete"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── SUBSECTION C: Employee Statutory Formulas ── */}
      {subTab === "statutory_formulas" && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-4 py-2.5 bg-amber-50 border-b border-amber-200 flex items-center gap-2 text-xs text-amber-800">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              <strong>Nominal Monthly Estimates Only:</strong> These rules calculate nominal monthly salary structure &amp; statutory contribution estimates. Actual attendance-based payroll &amp; ECR compliance filings are not modified.
            </span>
          </div>

          <div className="p-4 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3 bg-slate-50/50">
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-xs font-semibold text-slate-700">Statutory Scope:</label>
              <select
                value={ruleScopeCatId}
                onChange={(e) => setRuleScopeCatId(e.target.value)}
                className="px-3 py-1.5 border border-slate-300 rounded-md text-xs bg-white font-medium outline-none"
              >
                <option value="">Company Default Statutory Rules</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    Category Override: {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {statutoryRules.filter((r) => !r.category).length === 0 && (
                <button
                  type="button"
                  onClick={handleInitDefaultRules}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-md text-xs font-semibold cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Initialize Default Statutory Rules</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setRuleForm({
                    ...EMPTY_STATUTORY_RULE,
                    category: ruleScopeCatId ? Number(ruleScopeCatId) : null,
                  });
                  setShowRuleModal(true);
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-md text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Statutory Component</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2.5 font-semibold">Rule Name</th>
                  <th className="px-3 py-2.5 font-semibold">Side</th>
                  <th className="px-3 py-2.5 font-semibold">Base</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Rate / Fixed</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Ceiling / Max</th>
                  <th className="px-3 py-2.5 font-semibold">Eligibility Condition</th>
                  <th className="px-3 py-2.5 font-semibold text-center">Enabled</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {scopedRules.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                      No statutory rules configured yet. Click <strong>Initialize Default Statutory Rules</strong> to add Employee/Employer PF, ESIC, PT, and LWF.
                    </td>
                  </tr>
                ) : (
                  scopedRules.map((rule) => (
                    <tr key={`${rule.code}-${rule.id || "def"}`} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2.5">
                        <div className="font-semibold text-slate-900">{rule.name}</div>
                        <div className="font-mono text-[10px] text-slate-400">{rule.code}</div>
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                            rule.contribution_side === "employer"
                              ? "bg-purple-100 text-purple-700"
                              : "bg-sky-100 text-sky-700"
                          }`}
                        >
                          {rule.contribution_side === "employer" ? "Employer" : "Employee"}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px] text-slate-700">{rule.calculation_base || "-"}</td>
                      <td className="px-3 py-2.5 text-right font-medium">
                        {rule.calculation_mode === "fixed"
                          ? `₹${Number(rule.fixed_amount).toLocaleString()}`
                          : `${rule.percentage}%`}
                      </td>
                      <td className="px-3 py-2.5 text-right text-slate-600">
                        {rule.wage_ceiling ? `Wage ≤ ₹${Number(rule.wage_ceiling).toLocaleString()}` : "-"}
                        {rule.max_contribution_limit ? ` / Max ₹${Number(rule.max_contribution_limit).toLocaleString()}` : ""}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px] text-slate-600">
                        {rule.eligibility_condition || "Always Eligible"}
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                            rule.is_enabled ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600"
                          }`}
                        >
                          {rule.is_enabled ? "Yes" : "No"}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => openEditRule(rule)}
                          className="p-1.5 rounded bg-amber-50 hover:bg-amber-100 text-amber-700 cursor-pointer"
                          title="Edit Statutory Rule"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── LIVE SIMULATION PREVIEW ── */}
      {subTab === "simulation" && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-4 space-y-4">
          <div className="flex flex-wrap items-end gap-3 pb-3 border-b border-slate-200">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Select Category</label>
              <select
                value={simCategoryId}
                onChange={(e) => setSimCategoryId(e.target.value)}
                className="px-3 py-1.5 border border-slate-300 rounded-md text-xs bg-white min-w-[220px]"
              >
                <option value="">-- Choose Category --</option>
                {categories
                  .filter((c) => c.is_active)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} (Basic ₹{Number(c.basic_salary).toLocaleString()})
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Attendance Bonus (Manual)</label>
              <input
                type="number"
                value={simAttendanceBonus}
                onChange={(e) => setSimAttendanceBonus(e.target.value)}
                className="px-3 py-1.5 border border-slate-300 rounded-md text-xs w-36"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Calc Days Override</label>
              <input
                type="number"
                value={simCalcDays}
                onChange={(e) => setSimCalcDays(e.target.value)}
                placeholder="27"
                className="px-3 py-1.5 border border-slate-300 rounded-md text-xs w-28"
              />
            </div>
            <button
              type="button"
              onClick={runSimulation}
              disabled={simLoading || !simCategoryId}
              className="flex items-center gap-1.5 px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-md text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{simLoading ? "Calculating..." : "Simulate"}</span>
            </button>
          </div>

          {!simResult || !simResult.configured ? (
            <div className="p-6 text-center text-xs text-slate-500">
              Select an active salary category to preview the nominal monthly salary structure.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div className="lg:col-span-2 bg-slate-50 rounded-lg border border-slate-200 p-3.5 space-y-2 overflow-x-auto">
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wide">
                  Salary Components Breakdown
                </h4>
                <table className="w-full text-xs text-left min-w-[500px]">
                  <thead className="text-[11px] text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="py-1.5 pr-2 font-semibold">Component</th>
                      <th className="py-1.5 px-2 font-semibold">Source</th>
                      <th className="py-1.5 px-2 font-semibold">Formula / Rate</th>
                      <th className="py-1.5 px-2 font-semibold text-center">In</th>
                      <th className="py-1.5 pl-2 font-semibold text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {Object.values(simResult.components || {}).map((c) => (
                      <tr key={c.code}>
                        <td className="py-1.5 pr-2 font-medium text-slate-800">{c.name}</td>
                        <td className="py-1.5 px-2 text-[11px] text-slate-600">{c.source || c.calculation_mode}</td>
                        <td className="py-1.5 px-2 font-mono text-[10px] text-slate-600 break-words">
                          {c.formula_display || c.configured_rate || "-"}
                        </td>
                        <td className="py-1.5 px-2 text-center text-[10px]">
                          {c.include_in_gross ? <span className="px-1.5 py-0.5 bg-blue-100 text-blue-700 rounded mr-1">Gross</span> : null}
                          {c.include_in_ctc ? <span className="px-1.5 py-0.5 bg-purple-100 text-purple-700 rounded">CTC</span> : null}
                        </td>
                        <td className="py-1.5 pl-2 text-right font-semibold text-slate-900">
                          ₹{Number(c.amount).toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="space-y-4">
                <div className="bg-slate-50 rounded-lg border border-slate-200 p-3.5 space-y-2">
                  <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wide">
                    Nominal Statutory Contributions
                  </h4>
                  <div className="divide-y divide-slate-200 text-xs">
                    {Object.values(simResult.statutory || {}).map((s) => (
                      <div key={s.code} className="py-1.5 flex items-center justify-between">
                        <span className="text-slate-700">
                          {s.name}{" "}
                          <span className="text-[10px] text-slate-400">
                            ({s.contribution_side}{!s.eligible ? " - Not Eligible" : ""})
                          </span>
                        </span>
                        <span className="font-semibold text-slate-900">₹{Number(s.amount).toLocaleString()}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="bg-blue-50/60 rounded-lg border border-blue-200 p-4 space-y-2.5">
                  <h4 className="text-xs font-bold text-blue-900 uppercase tracking-wide flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-blue-600" />
                    <span>Summary (Config v{simResult.config_version})</span>
                  </h4>
                  <div className="space-y-1.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-600">Gross Salary</span>
                      <span className="font-bold text-slate-900">₹{Number(simResult.gross_salary).toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">Employee Statutory Deductions</span>
                      <span className="font-semibold text-rose-700">-₹{Number(simResult.total_employee_statutory).toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">Net Nominal Take-Home</span>
                      <span className="font-bold text-emerald-700">₹{Number(simResult.net_nominal_salary).toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between pt-2 border-t border-blue-200">
                      <span className="text-slate-700 font-semibold">Employer Statutory (in CTC)</span>
                      <span className="font-semibold text-slate-900">₹{Number(simResult.total_employer_statutory).toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between text-sm font-bold text-blue-900">
                      <span>Monthly CTC</span>
                      <span>₹{Number(simResult.ctc).toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between text-xs text-slate-600">
                      <span>Per-Day CTC ({simResult.calculation_days} days)</span>
                      <span className="font-semibold">₹{Number(simResult.per_day_ctc).toLocaleString()}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── VERSION HISTORY ── */}
      {subTab === "versions" && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-3 py-2.5 font-semibold">Version</th>
                <th className="px-3 py-2.5 font-semibold">Change Type</th>
                <th className="px-3 py-2.5 font-semibold">Summary</th>
                <th className="px-3 py-2.5 font-semibold">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {versions.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-6 text-center text-slate-500">
                    No configuration revisions recorded yet.
                  </td>
                </tr>
              ) : (
                versions.map((v) => (
                  <tr key={v.id}>
                    <td className="px-3 py-2.5 font-bold text-blue-700">v{v.version_number}</td>
                    <td className="px-3 py-2.5 font-mono text-[11px]">{v.change_type}</td>
                    <td className="px-3 py-2.5 text-slate-700">{v.summary}</td>
                    <td className="px-3 py-2.5 text-slate-500">{new Date(v.created_at).toLocaleString()}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* ── CATEGORY MODAL ── */}
      {showCatModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveCategory}
            className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-sm font-bold text-slate-900">
                {catForm.id ? "Edit Salary Category" : "Add Salary Category"}
              </h3>
              <button type="button" onClick={() => setShowCatModal(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Category Name *</label>
                <input
                  type="text"
                  required
                  value={catForm.name}
                  onChange={(e) => setCatForm((p) => ({ ...p, name: e.target.value }))}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Unique Code *</label>
                <input
                  type="text"
                  required
                  value={catForm.code}
                  onChange={(e) => setCatForm((p) => ({ ...p, code: e.target.value.toUpperCase() }))}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-md font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Pay Frequency</label>
                <select
                  value={catForm.pay_frequency || "monthly"}
                  onChange={(e) => setCatForm((p) => ({ ...p, pay_frequency: e.target.value }))}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-md bg-white"
                >
                  <option value="monthly">Monthly</option>
                  <option value="daily">Daily (Future)</option>
                  <option value="hourly">Hourly (Future)</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Fixed Basic Salary</label>
                <input
                  type="number"
                  step="0.01"
                  value={catForm.basic_salary}
                  onChange={(e) => setCatForm((p) => ({ ...p, basic_salary: e.target.value }))}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">DA</label>
                <input
                  type="number"
                  step="0.01"
                  value={catForm.da}
                  onChange={(e) => setCatForm((p) => ({ ...p, da: e.target.value }))}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">CCA / Site Allowance</label>
                <input
                  type="number"
                  step="0.01"
                  value={catForm.cca_site_allowance}
                  onChange={(e) => setCatForm((p) => ({ ...p, cca_site_allowance: e.target.value }))}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Default Attendance Bonus</label>
                <input
                  type="number"
                  step="0.01"
                  value={catForm.attendance_bonus_default}
                  onChange={(e) => setCatForm((p) => ({ ...p, attendance_bonus_default: e.target.value }))}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Transport Allowance</label>
                <input
                  type="number"
                  step="0.01"
                  value={catForm.transport_allowance}
                  onChange={(e) => setCatForm((p) => ({ ...p, transport_allowance: e.target.value }))}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Default Calculation Days</label>
                <input
                  type="number"
                  value={catForm.default_calculation_days}
                  onChange={(e) => setCatForm((p) => ({ ...p, default_calculation_days: e.target.value }))}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Standard Working Hours</label>
                <input
                  type="number"
                  step="0.5"
                  value={catForm.standard_working_hours ?? "8.00"}
                  onChange={(e) => setCatForm((p) => ({ ...p, standard_working_hours: e.target.value }))}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Effective From</label>
                <input
                  type="date"
                  value={catForm.effective_from}
                  onChange={(e) => setCatForm((p) => ({ ...p, effective_from: e.target.value }))}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-md"
                />
              </div>
              <div className="flex items-center gap-2 pt-5">
                <input
                  type="checkbox"
                  checked={catForm.is_active}
                  onChange={(e) => setCatForm((p) => ({ ...p, is_active: e.target.checked }))}
                />
                <span className="font-semibold text-slate-700">Active Category</span>
              </div>
            </div>

            {/* Other Fixed Allowances */}
            <div className="border-t border-slate-200 pt-3 space-y-2 text-xs">
              <div className="font-semibold text-slate-700">Other Fixed Allowances (e.g. uniform_shoes, leave_encashment_ref)</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {Object.entries(catForm.other_fixed_allowances || {}).map(([k, v]) => (
                  <div key={k} className="flex items-center gap-1.5 bg-slate-50 p-1.5 rounded border border-slate-200">
                    <span className="font-mono text-[11px] flex-1 truncate">{k}</span>
                    <input
                      type="number"
                      step="0.01"
                      value={v}
                      onChange={(e) =>
                        setCatForm((p) => ({
                          ...p,
                          other_fixed_allowances: { ...p.other_fixed_allowances, [k]: Number(e.target.value || 0) },
                        }))
                      }
                      className="w-24 px-2 py-1 border border-slate-300 rounded bg-white text-right"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setCatForm((p) => {
                          const next = { ...p.other_fixed_allowances };
                          delete next[k];
                          return { ...p, other_fixed_allowances: next };
                        })
                      }
                      className="text-rose-600 p-1"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  placeholder="Allowance code (e.g. washing_allowance)"
                  value={newAllowanceKey}
                  onChange={(e) => setNewAllowanceKey(e.target.value)}
                  className="flex-1 px-2.5 py-1 border border-slate-300 rounded"
                />
                <input
                  type="number"
                  placeholder="Amount"
                  value={newAllowanceVal}
                  onChange={(e) => setNewAllowanceVal(e.target.value)}
                  className="w-28 px-2.5 py-1 border border-slate-300 rounded"
                />
                <button
                  type="button"
                  onClick={() => {
                    const k = newAllowanceKey.trim().toLowerCase().replace(/\s+/g, "_");
                    if (!k) return;
                    setCatForm((p) => ({
                      ...p,
                      other_fixed_allowances: { ...p.other_fixed_allowances, [k]: Number(newAllowanceVal || 0) },
                    }));
                    setNewAllowanceKey("");
                    setNewAllowanceVal("");
                  }}
                  className="px-2.5 py-1 bg-slate-200 hover:bg-slate-300 rounded font-semibold"
                >
                  Add
                </button>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button type="button" onClick={() => setShowCatModal(false)} className="px-4 py-1.5 border border-slate-300 rounded-md text-xs font-semibold">
                Cancel
              </button>
              <button type="submit" disabled={savingCat} className="flex items-center gap-1.5 px-4 py-1.5 bg-blue-600 text-white rounded-md text-xs font-semibold">
                <Save className="w-3.5 h-3.5" />
                <span>{savingCat ? "Saving..." : "Save Category"}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ── SALARY COMPONENT MODAL ── */}
      {showCompModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveComponent}
            className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-5 space-y-3.5 text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-sm font-bold text-slate-900">
                {compForm.id ? `Edit Component: ${compForm.name}` : "Add Salary Component"}
              </h3>
              <button type="button" onClick={() => setShowCompModal(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Component Name *</label>
                <input
                  type="text"
                  required
                  value={compForm.name}
                  onChange={(e) => setCompForm((p) => ({ ...p, name: e.target.value }))}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Code *</label>
                <input
                  type="text"
                  required
                  value={compForm.code}
                  onChange={(e) => setCompForm((p) => ({ ...p, code: e.target.value }))}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-md font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Calculation Mode</label>
                <select
                  value={compForm.calculation_mode}
                  onChange={(e) => setCompForm((p) => ({ ...p, calculation_mode: e.target.value }))}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-md bg-white"
                >
                  {COMPONENT_MODES.map((m) => (
                    <option key={m.value} value={m.value}>{m.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Rounding</label>
                <select
                  value={compForm.rounding_mode}
                  onChange={(e) => setCompForm((p) => ({ ...p, rounding_mode: e.target.value }))}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-md bg-white"
                >
                  {ROUNDING_OPTIONS.map((r) => (
                    <option key={r.value} value={r.value}>{r.label}</option>
                  ))}
                </select>
              </div>

              {compForm.calculation_mode === "fixed" && (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Fixed Amount</label>
                  <input
                    type="number"
                    step="0.01"
                    value={compForm.fixed_amount}
                    onChange={(e) => setCompForm((p) => ({ ...p, fixed_amount: e.target.value }))}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-md"
                  />
                </div>
              )}

              {compForm.calculation_mode === "percentage" && (
                <>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Percentage (%)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={compForm.percentage}
                      onChange={(e) => setCompForm((p) => ({ ...p, percentage: e.target.value }))}
                      className="w-full px-3 py-1.5 border border-slate-300 rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Calculation Base</label>
                    <input
                      type="text"
                      value={compForm.calculation_base}
                      onChange={(e) => setCompForm((p) => ({ ...p, calculation_base: e.target.value }))}
                      placeholder="basic"
                      className="w-full px-3 py-1.5 border border-slate-300 rounded-md font-mono"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Minimum Limit (Optional)</label>
                <input
                  type="number"
                  step="0.01"
                  value={compForm.min_limit}
                  onChange={(e) => setCompForm((p) => ({ ...p, min_limit: e.target.value }))}
                  placeholder="No min"
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Maximum Limit (Optional)</label>
                <input
                  type="number"
                  step="0.01"
                  value={compForm.max_limit}
                  onChange={(e) => setCompForm((p) => ({ ...p, max_limit: e.target.value }))}
                  placeholder="No max"
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-md"
                />
              </div>

              {compForm.calculation_mode === "formula" && (
                <div className="sm:col-span-2">
                  <VisualFormulaBuilder
                    label="Visual Formula Builder"
                    value={compForm.formula_expression}
                    onChange={(val) => setCompForm((p) => ({ ...p, formula_expression: val }))}
                    componentsList={scopedComponents}
                    companyId={companyId}
                    categoryId={formulaScopeCatId || null}
                    selfCode={compForm.code}
                    apiRoot={apiRoot}
                    headers={headers}
                  />
                </div>
              )}

              {compForm.calculation_mode === "conditional" && (
                <>
                  <div className="sm:col-span-2">
                    <label className="block font-semibold text-slate-700 mb-1">Condition Expression</label>
                    <input
                      type="text"
                      value={compForm.condition_expression}
                      onChange={(e) => setCompForm((p) => ({ ...p, condition_expression: e.target.value }))}
                      placeholder="e.g. basic > 15000"
                      className="w-full px-3 py-1.5 border border-slate-300 rounded-md font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">If True</label>
                    <input
                      type="text"
                      value={compForm.true_expression}
                      onChange={(e) => setCompForm((p) => ({ ...p, true_expression: e.target.value }))}
                      className="w-full px-3 py-1.5 border border-slate-300 rounded-md font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">If False</label>
                    <input
                      type="text"
                      value={compForm.false_expression}
                      onChange={(e) => setCompForm((p) => ({ ...p, false_expression: e.target.value }))}
                      className="w-full px-3 py-1.5 border border-slate-300 rounded-md font-mono"
                    />
                  </div>
                </>
              )}

              <div className="flex items-center gap-4 sm:col-span-2 pt-1">
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={compForm.include_in_gross}
                    onChange={(e) => setCompForm((p) => ({ ...p, include_in_gross: e.target.checked }))}
                  />
                  <span>Include in Gross</span>
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={compForm.include_in_ctc}
                    onChange={(e) => setCompForm((p) => ({ ...p, include_in_ctc: e.target.checked }))}
                  />
                  <span>Include in CTC</span>
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={compForm.is_enabled}
                    onChange={(e) => setCompForm((p) => ({ ...p, is_enabled: e.target.checked }))}
                  />
                  <span>Enabled</span>
                </label>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button type="button" onClick={() => setShowCompModal(false)} className="px-4 py-1.5 border border-slate-300 rounded-md font-semibold">
                Cancel
              </button>
              <button type="submit" disabled={savingComp} className="px-4 py-1.5 bg-blue-600 text-white rounded-md font-semibold">
                {savingComp ? "Saving..." : "Save Formula"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ── STATUTORY RULE MODAL ── */}
      {showRuleModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveRule}
            className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-xl max-h-[90vh] overflow-y-auto p-5 space-y-3.5 text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-sm font-bold text-slate-900">
                {ruleForm.id ? `Edit Statutory Rule: ${ruleForm.name}` : "Add Statutory Rule"}
              </h3>
              <button type="button" onClick={() => setShowRuleModal(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Rule Name *</label>
                <input
                  type="text"
                  required
                  value={ruleForm.name}
                  onChange={(e) => setRuleForm((p) => ({ ...p, name: e.target.value }))}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Code *</label>
                <input
                  type="text"
                  required
                  value={ruleForm.code}
                  onChange={(e) => setRuleForm((p) => ({ ...p, code: e.target.value }))}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-md font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Contribution Side</label>
                <select
                  value={ruleForm.contribution_side}
                  onChange={(e) => setRuleForm((p) => ({ ...p, contribution_side: e.target.value }))}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-md bg-white"
                >
                  <option value="employee">Employee Contribution</option>
                  <option value="employer">Employer Contribution</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Calculation Mode</label>
                <select
                  value={ruleForm.calculation_mode}
                  onChange={(e) => setRuleForm((p) => ({ ...p, calculation_mode: e.target.value }))}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-md bg-white"
                >
                  {STATUTORY_MODES.map((m) => (
                    <option key={m.value} value={m.value}>{m.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Calculation Base</label>
                <input
                  type="text"
                  value={ruleForm.calculation_base}
                  onChange={(e) => setRuleForm((p) => ({ ...p, calculation_base: e.target.value }))}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-md font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Rounding</label>
                <select
                  value={ruleForm.rounding_mode}
                  onChange={(e) => setRuleForm((p) => ({ ...p, rounding_mode: e.target.value }))}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-md bg-white"
                >
                  {ROUNDING_OPTIONS.map((r) => (
                    <option key={r.value} value={r.value}>{r.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Percentage (%)</label>
                <input
                  type="number"
                  step="0.01"
                  value={ruleForm.percentage}
                  onChange={(e) => setRuleForm((p) => ({ ...p, percentage: e.target.value }))}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Fixed Amount</label>
                <input
                  type="number"
                  step="0.01"
                  value={ruleForm.fixed_amount}
                  onChange={(e) => setRuleForm((p) => ({ ...p, fixed_amount: e.target.value }))}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Wage Ceiling (Cap)</label>
                <input
                  type="number"
                  step="0.01"
                  value={ruleForm.wage_ceiling}
                  onChange={(e) => setRuleForm((p) => ({ ...p, wage_ceiling: e.target.value }))}
                  placeholder="e.g. 15000"
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Max Contribution Limit</label>
                <input
                  type="number"
                  step="0.01"
                  value={ruleForm.max_contribution_limit}
                  onChange={(e) => setRuleForm((p) => ({ ...p, max_contribution_limit: e.target.value }))}
                  placeholder="e.g. 1800"
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-md"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">Eligibility Condition</label>
                <input
                  type="text"
                  value={ruleForm.eligibility_condition}
                  onChange={(e) => setRuleForm((p) => ({ ...p, eligibility_condition: e.target.value }))}
                  placeholder="e.g. gross_salary <= 21000"
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-md font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">Custom Formula Expression (if mode is Formula/Conditional)</label>
                <input
                  type="text"
                  value={ruleForm.formula_expression}
                  onChange={(e) => setRuleForm((p) => ({ ...p, formula_expression: e.target.value }))}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-md font-mono"
                />
              </div>
              {ruleForm.calculation_mode === "slab" && (
                <div className="sm:col-span-2 border border-slate-200 rounded-lg p-3 bg-slate-50 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-700">Applicable Wage Slabs (e.g. Professional Tax)</span>
                    <button
                      type="button"
                      onClick={() =>
                        setRuleForm((p) => ({
                          ...p,
                          slabs: [...(p.slabs || []), { min: 0, max: "", amount: 0 }],
                        }))
                      }
                      className="px-2 py-1 bg-blue-600 text-white rounded text-[11px] font-semibold cursor-pointer"
                    >
                      + Add Slab
                    </button>
                  </div>
                  {(ruleForm.slabs || []).map((slab, idx) => (
                    <div key={idx} className="grid grid-cols-3 gap-2 items-center">
                      <input
                        type="number"
                        placeholder="Min Wage"
                        value={slab.min}
                        onChange={(e) => {
                          const next = [...(ruleForm.slabs || [])];
                          next[idx] = { ...next[idx], min: Number(e.target.value || 0) };
                          setRuleForm((p) => ({ ...p, slabs: next }));
                        }}
                        className="px-2 py-1 border border-slate-300 rounded bg-white"
                      />
                      <input
                        type="number"
                        placeholder="Max (blank = ∞)"
                        value={slab.max ?? ""}
                        onChange={(e) => {
                          const next = [...(ruleForm.slabs || [])];
                          next[idx] = { ...next[idx], max: e.target.value === "" ? null : Number(e.target.value) };
                          setRuleForm((p) => ({ ...p, slabs: next }));
                        }}
                        className="px-2 py-1 border border-slate-300 rounded bg-white"
                      />
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          placeholder="Amount"
                          value={slab.amount}
                          onChange={(e) => {
                            const next = [...(ruleForm.slabs || [])];
                            next[idx] = { ...next[idx], amount: Number(e.target.value || 0) };
                            setRuleForm((p) => ({ ...p, slabs: next }));
                          }}
                          className="w-full px-2 py-1 border border-slate-300 rounded bg-white"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setRuleForm((p) => ({
                              ...p,
                              slabs: (p.slabs || []).filter((_, i) => i !== idx),
                            }))
                          }
                          className="text-rose-600 p-1"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Effective From</label>
                <input
                  type="date"
                  value={ruleForm.effective_from}
                  onChange={(e) => setRuleForm((p) => ({ ...p, effective_from: e.target.value }))}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-md"
                />
              </div>
              <div className="flex items-center gap-4 pt-5">
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={ruleForm.include_in_ctc}
                    onChange={(e) => setRuleForm((p) => ({ ...p, include_in_ctc: e.target.checked }))}
                  />
                  <span>Include in CTC</span>
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={ruleForm.is_enabled}
                    onChange={(e) => setRuleForm((p) => ({ ...p, is_enabled: e.target.checked }))}
                  />
                  <span>Enabled</span>
                </label>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button type="button" onClick={() => setShowRuleModal(false)} className="px-4 py-1.5 border border-slate-300 rounded-md font-semibold">
                Cancel
              </button>
              <button type="submit" disabled={savingRule} className="px-4 py-1.5 bg-blue-600 text-white rounded-md font-semibold">
                {savingRule ? "Saving..." : "Save Rule"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
