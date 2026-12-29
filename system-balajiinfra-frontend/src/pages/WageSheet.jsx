import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import Base from "../components/Base";
import {
  FileSpreadsheet,
  Download,
  Building,
  Calendar,
  RefreshCw,
  AlertTriangle,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Users,
  CheckCircle2,
  Clock,
  AlertCircle,
  IndianRupee,
  Wallet,
  ShieldCheck,
  TrendingUp,
  Filter,
} from "lucide-react";
import Swal from "sweetalert2";
import ExcelJS from "exceljs";
import { getCompanyModuleFormulas } from "../utils/formulaConfig";
import CustomDropdown from "../components/CustomDropdown";
import {
  DEFAULT_WAGESHEET_HEADINGS,
  getColColor,
  resolveTemplateHeaderLabel,
} from "../utils/wageSheetTemplateDefaults";

export default function WageSheetPage() {
  const { id: routeCompanyId } = useParams();
  const navigate = useNavigate();
  const BASE_API = import.meta.env.VITE_BASE_API_URL ?? "http://127.0.0.1:8000";
  const token = useMemo(() => (
    localStorage.getItem("access") ||
    localStorage.getItem("access_token") ||
    localStorage.getItem("token") ||
    ""
  ), []);

  const [companies, setCompanies] = useState([]);
  const [selectedCompanyId, setSelectedCompanyId] = useState(() => routeCompanyId || "");
  const [expandedWageCards, setExpandedWageCards] = useState({});
  const [statusFilter, setStatusFilter] = useState("all");
  const [showStatutorySummary, setShowStatutorySummary] = useState(false);
  const [selectedCompanyObj, setSelectedCompanyObj] = useState(null);
  const [selectedDate, setSelectedDate] = useState(() => {
    const m = new URLSearchParams(window.location.search).get("month");
    return m ? `${m}-01` : new Date().toISOString().split("T")[0];
  });

  const [attendanceRecords, setAttendanceRecords] = useState([]);
  const [dbEmployees, setDbEmployees] = useState([]);
  const [loading, setLoading] = useState(true);

  // ── Approval State ─────────────────────────────────────────────────────────
  const approvalKey = useMemo(() => {
    if (!selectedCompanyId || !selectedDate) return null;
    const ym = selectedDate.substring(0, 7).replace("-", "_");
    return `payroll_approved_${selectedCompanyId}_${ym}`;
  }, [selectedCompanyId, selectedDate]);

  const [approvedIds, setApprovedIds] = useState(new Set());
  const [formulaTick, setFormulaTick] = useState(0);

  useEffect(() => {
    const handleFormulaUpdate = () => setFormulaTick((t) => t + 1);
    window.addEventListener("formula-config-changed", handleFormulaUpdate);
    return () => window.removeEventListener("formula-config-changed", handleFormulaUpdate);
  }, []);

  const wageFormulas = useMemo(
    () => getCompanyModuleFormulas(selectedCompanyObj, "wage_sheet"),
    [selectedCompanyObj, formulaTick]
  );

  const attendanceFormulas = useMemo(
    () => getCompanyModuleFormulas(selectedCompanyObj, "attendance"),
    [selectedCompanyObj, formulaTick]
  );

  // Load approved IDs from localStorage when company/month changes
  useEffect(() => {
    if (!approvalKey) return;
    try {
      const stored = JSON.parse(localStorage.getItem(approvalKey) || "[]");
      setApprovedIds(new Set(stored));
    } catch {
      setApprovedIds(new Set());
    }
  }, [approvalKey]);

  const persistApproved = useCallback((newSet) => {
    if (!approvalKey) return;
    localStorage.setItem(approvalKey, JSON.stringify([...newSet]));
    setApprovedIds(new Set(newSet));
  }, [approvalKey]);

  const handleApprove = useCallback((rowId) => {
    const newSet = new Set(approvedIds);
    newSet.add(rowId);
    persistApproved(newSet);
    Swal.fire({
      title: "Approved",
      text: "Employee salary approved and sent to Payroll.",
      icon: "success",
      showCancelButton: true,
      confirmButtonText: "Go to Payroll",
      cancelButtonText: "Stay Here",
      confirmButtonColor: "#1e40af",
    }).then((result) => {
      if (result.isConfirmed) navigate("/payroll");
    });
  }, [approvedIds, persistApproved, navigate]);

  // 1. Fetch List of Companies
  useEffect(() => {
    const fetchCompanies = async () => {
      try {
        const res = await fetch(`${BASE_API.replace(/\/$/, "")}/payroll/companies/`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (res.ok) {
          const data = await res.json();
          const items = Array.isArray(data.results) ? data.results : Array.isArray(data) ? data : [];
          setCompanies(items);
          if (routeCompanyId) {
            setSelectedCompanyId(routeCompanyId);
            const matched = items.find((c) => String(c.id) === String(routeCompanyId));
            setSelectedCompanyObj(matched || null);
          } else if (items.length > 0 && !selectedCompanyId) {
            setSelectedCompanyId(items[0].id);
            setSelectedCompanyObj(items[0]);
          }
        }
      } catch (err) {
        console.error("Failed to fetch companies", err);
      }
    };
    fetchCompanies();
  }, [BASE_API, token]);

  // Update selected company object when selection changes
  useEffect(() => {
    if (selectedCompanyId && companies.length > 0) {
      const found = companies.find((c) => String(c.id) === String(selectedCompanyId));
      setSelectedCompanyObj(found || null);
    }
  }, [selectedCompanyId, companies]);

  // 2. Fetch Saved Attendance Records & System DB Employees for selected Company & Month
  const fetchData = useCallback(async () => {
    if (!selectedCompanyId || !selectedDate) {
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const formattedDate = selectedCompanyObj?.salary_type === "monthly" ? selectedDate.substring(0, 7) : selectedDate;

      // Fetch Attendance Records
      const attUrl = `${BASE_API.replace(/\/$/, "")}/payroll/attendance-records/?company=${selectedCompanyId}&attendance_date=${formattedDate}&page_size=1000`;
      const attRes = await fetch(attUrl, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      let attItems = [];
      if (attRes.ok) {
        const attData = await attRes.json();
        attItems = Array.isArray(attData.results) ? attData.results : Array.isArray(attData) ? attData : [];
      }
      setAttendanceRecords(attItems);

      // Fetch Employee Details (including soft-deleted for historical records) for matching
      const empUrl = `${BASE_API.replace(/\/$/, "")}/payroll/employee-details/?company=${selectedCompanyId}&include_deleted=true&page_size=1000`;
      const empRes = await fetch(empUrl, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      let empItems = [];
      if (empRes.ok) {
        const empData = await empRes.json();
        empItems = Array.isArray(empData.results) ? empData.results : Array.isArray(empData) ? empData : [];
      }
      setDbEmployees(empItems);

    } catch (err) {
      console.error("Error loading wage sheet data", err);
    } finally {
      setLoading(false);
    }
  }, [selectedCompanyId, selectedDate, selectedCompanyObj, BASE_API, token]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // ── Company-specific Billing Configuration (with fallbacks to master formulas/standards) ──
  const compPfPct = (selectedCompanyObj?.pf !== null && selectedCompanyObj?.pf !== undefined && selectedCompanyObj?.pf !== "")
    ? parseFloat(selectedCompanyObj.pf)
    : (parseFloat(wageFormulas.pf_employer_pct) || 13);

  const compEsicPct = (selectedCompanyObj?.esic !== null && selectedCompanyObj?.esic !== undefined && selectedCompanyObj?.esic !== "")
    ? parseFloat(selectedCompanyObj.esic)
    : (parseFloat(wageFormulas.esic_employer_pct) || 3.25);

  const compLwf = (selectedCompanyObj?.lwf !== null && selectedCompanyObj?.lwf !== undefined && selectedCompanyObj?.lwf !== "")
    ? parseFloat(selectedCompanyObj.lwf)
    : 75;

  const compUniform = (selectedCompanyObj?.uniform_charge !== null && selectedCompanyObj?.uniform_charge !== undefined && selectedCompanyObj?.uniform_charge !== "")
    ? parseFloat(selectedCompanyObj.uniform_charge)
    : 300;

  const compAdminPct = (selectedCompanyObj?.admin_charge !== null && selectedCompanyObj?.admin_charge !== undefined && selectedCompanyObj?.admin_charge !== "")
    ? parseFloat(selectedCompanyObj.admin_charge)
    : (parseFloat(wageFormulas.service_charge_pct) || 7);

  // 3. Compute Wage Sheet Table Rows using Formulas from Template IRN
  const wageSheetRows = useMemo(() => {
    if (attendanceRecords.length === 0) return [];

    return attendanceRecords.map((att, idx) => {
      const empCodeClean = (att.emp_code || "").trim().toLowerCase();
      const empNameClean = (att.emp_name || "").trim().toLowerCase();

      // Find matching employee in system DB
      const matchedEmp = dbEmployees.find(
        (e) =>
          (e.balaji_emp_code && String(e.balaji_emp_code).trim().toLowerCase() === empCodeClean) ||
          (e.name && String(e.name).trim().toLowerCase() === empNameClean)
      );

      const isSavedInSystem = !!matchedEmp;

      // MEMBER DETAILS (Blank if not saved in system)
      const memberDetails = {
        sr_no: idx + 1,
        emp_code: att.emp_code || matchedEmp?.balaji_emp_code || "",
        hrms_id: isSavedInSystem ? matchedEmp.hrms_id || "" : "",
        emp_name: att.emp_name || matchedEmp?.name || "",

        father_name: isSavedInSystem ? matchedEmp.father_or_husband_name || "" : "",
        sex: isSavedInSystem ? matchedEmp.sex || "" : "",
        address: isSavedInSystem
          ? matchedEmp.current_address_line1 || matchedEmp.permanent_address_line1 || ""
          : "",
        dob: isSavedInSystem ? matchedEmp.dob || "" : "",
        doj: isSavedInSystem ? matchedEmp.doj || "" : "",
        adhar_no: isSavedInSystem ? matchedEmp.adhar_no || "" : "",
        bank_name: isSavedInSystem ? matchedEmp.bank_name || "" : "",
        account_no: isSavedInSystem ? matchedEmp.account_no || "" : "",
        ifsc_code: isSavedInSystem ? matchedEmp.ifsc_code || "" : "",
        uan_no: isSavedInSystem ? matchedEmp.uan_no || "" : "",
        esic_no: isSavedInSystem ? matchedEmp.esic_no || "" : "",
        mobile_no: isSavedInSystem ? matchedEmp.mobile_no || "" : "",
        nominee_name: isSavedInSystem ? matchedEmp.nominee_name || "" : "",
        qualification: isSavedInSystem ? matchedEmp.qualification || "" : "",
        department: isSavedInSystem ? matchedEmp.department || "" : "",
        designation: isSavedInSystem ? matchedEmp.designation || "" : "",
        category: isSavedInSystem ? matchedEmp.category || "" : "",
        isSavedInSystem
      };

      // DAYS DATA
      const calc_days = parseFloat(matchedEmp?.calculation_days) || 27;
      const work_days = parseFloat(att.mandays) || 0;
      const c_off = 0;
      const ph = 0;

      const numOr = (v, fb) =>
        v !== null && v !== undefined && v !== "" && !isNaN(parseFloat(v)) ? parseFloat(v) : fb;

      // Balaji formula: per-company mandays threshold & extra OT factor
      const stdDaysThreshold = parseFloat(attendanceFormulas.standard_days_threshold) || 27;
      const otFactor = numOr(attendanceFormulas.extra_day_ot_factor, 8);
      const extra_days = work_days > stdDaysThreshold ? parseFloat((work_days - stdDaysThreshold).toFixed(2)) : 0;
      const extra_ot = parseFloat((extra_days * otFactor).toFixed(2));
      const calc_payable_mandays = Math.max(0, parseFloat((work_days - extra_days).toFixed(2)));
      const raw_pMandays = att.payable_mandays !== undefined && att.payable_mandays !== null && att.payable_mandays !== "" && !isNaN(parseFloat(att.payable_mandays))
        ? parseFloat(att.payable_mandays)
        : calc_payable_mandays;
      const total_paid_days = (work_days > stdDaysThreshold && raw_pMandays > stdDaysThreshold) ? calc_payable_mandays : raw_pMandays;

      const base_ot = parseFloat(att.ot) || 0;
      const raw_pOt = att.payable_ot !== undefined && att.payable_ot !== null && att.payable_ot !== "" && !isNaN(parseFloat(att.payable_ot))
        ? parseFloat(att.payable_ot)
        : (base_ot + extra_ot);
      const ot_hrs = raw_pOt < base_ot + extra_ot ? parseFloat((base_ot + extra_ot).toFixed(2)) : raw_pOt;
      // Dynamic formula percentages from Master Data & Company Billing Configuration
      const hra_pct = numOr(wageFormulas.hra_pct, 5) / 100;
      const bonus_pct = numOr(wageFormulas.bonus_pct, 8.33) / 100;
      const leave_pct = numOr(wageFormulas.leave_encashment_pct, 5) / 100;
      const pf_er_pct = compPfPct / 100;
      const esic_er_pct = compEsicPct / 100;
      const services_pct = compAdminPct / 100;
      const canteen_daily_rate = numOr(wageFormulas.canteen_deduction_day, 15);
      // Canteen: (WorkDays + COff) * Canteen Rate from Formula Config
      const canteen = Math.round((work_days + c_off) * canteen_daily_rate);
      const advance = 0;
      const other_ded = (parseFloat(att.total_deduction) || (
        (parseFloat(att.deduction_other) || 0) +
        (parseFloat(att.deduction_shows_tshirt) || 0) +
        (parseFloat(att.deduction_rashan) || 0) +
        (parseFloat(att.deduction_room_rent) || 0) +
        (parseFloat(att.deduction_light_bill) || 0) +
        (parseFloat(att.deduction_lpg) || 0)
      )) + (parseFloat(att.extra_deductions) || 0);

      const paidHoursPerDay = parseFloat(wageFormulas.paid_hours_per_day) || 8;
      const paid_hours = parseFloat((total_paid_days * paidHoursPerDay).toFixed(2));

      const daysData = {
        calc_days,
        work_days,
        c_off,
        ph,
        total_paid_days,
        paid_hours,
        ot_hrs,
        arrear_pay_days: 0,
        canteen,
        advance,
        other_ded
      };

      // RATES (Monthly Base Rates: Basic from DB or default 15525; derived rates follow company formulas & Excel precision)
      const basic_rate = isSavedInSystem ? parseFloat(matchedEmp.basic) || 0 : 15525;
      const hra_rate = basic_rate * hra_pct;
      const cca_rate = isSavedInSystem ? parseFloat(matchedEmp.cca_site_allowance) || 0 : 0;
      const attendance_bonus_rate = isSavedInSystem ? parseFloat(matchedEmp.attendance_bonus) || 0 : 0;
      const bonus_rate = basic_rate * bonus_pct;
      const leave_encashment_rate = basic_rate * leave_pct;

      const gross_salary_rate =
        basic_rate + hra_rate + cca_rate + attendance_bonus_rate + bonus_rate + leave_encashment_rate;

      const transport_rate = isSavedInSystem ? parseFloat(matchedEmp.transport) || 1500 : 1500;
      const pf_13_rate = basic_rate > 15000 ? 15000 * pf_er_pct : basic_rate * pf_er_pct;

      // ESIC in RATES: (Gross Salary - Bonus) * ESIC ER %
      const esic_3_25_rate = (gross_salary_rate - bonus_rate) * esic_er_pct;

      const uniform_shoes_rate = isSavedInSystem ? parseFloat(matchedEmp.uniform_shoes) || compUniform : compUniform;

      // Services in RATES: (Gross + PF + ESIC + Uniform) * Service %
      const services_7_rate = (gross_salary_rate + pf_13_rate + esic_3_25_rate + uniform_shoes_rate) * services_pct;

      // CTC in RATES: Gross + Transport + PF + ESIC + Uniform + Services
      const ctc_rate = gross_salary_rate + transport_rate + pf_13_rate + esic_3_25_rate + uniform_shoes_rate + services_7_rate;

      const per_day_ctc = calc_days > 0 ? ctc_rate / calc_days : 0;
      const site_allowance_paid_rate = calc_days > 0 ? (basic_rate + hra_rate + cca_rate) / calc_days / 8 : 0;
      const site_allowance_billing_rate =
        (site_allowance_paid_rate * esic_er_pct) +
        site_allowance_paid_rate +
        (site_allowance_paid_rate * esic_er_pct + site_allowance_paid_rate) * services_pct;

      const ratesData = {
        basic_rate,
        hra_rate,
        cca_rate,
        attendance_bonus_rate,
        bonus_rate,
        leave_encashment_rate,
        gross_salary_rate,
        transport_rate,
        pf_13_rate,
        esic_3_25_rate,
        uniform_shoes_rate,
        services_7_rate,
        ctc_rate,
        per_day_ctc,
        site_allowance_paid_rate,
        site_allowance_billing_rate
      };

      const pfWageCap = numOr(wageFormulas.pf_wage_cap, 15000);
      const pfCalcBasis = wageFormulas.pf_calc_basis || "irn_gross_or_cap";
      const esicCalcBasis = wageFormulas.esic_calc_basis || "gross_minus_exempt";
      const serviceChargeBasis = wageFormulas.service_charge_basis || "irn_billable";
      const totalBillBasis = wageFormulas.total_bill_basis || "ctc_plus_service";

      const da_rate = 0;
      const actual_gross_salary = Math.round(basic_rate + da_rate + cca_rate);

      // EARNINGS (Calculated dynamically for month)
      let basic_earning = 0;
      let da_earning = 0;
      let hra_earning = 0;
      let cca_earning = 0;
      let incentive_earning = 0;
      let bonus_earning = 0;
      let leave_earning = 0;
      let transport_earning = 0;
      let site_allowance_earning = 0;
      let arrear_pay = 0;
      let earned_gross_salary = 0;
      let gross_pay = 0;
      let gross_earning = 0;

      if (calc_days > 0) {
        basic_earning = (basic_rate / calc_days) * total_paid_days;
        da_earning = (da_rate / calc_days) * total_paid_days;
        hra_earning = (hra_rate / calc_days) * total_paid_days;
        cca_earning = (cca_rate / calc_days) * total_paid_days;
        incentive_earning = (attendance_bonus_rate / calc_days) * total_paid_days;
        bonus_earning = (bonus_rate / calc_days) * total_paid_days;
        leave_earning = (leave_encashment_rate / calc_days) * total_paid_days;
        transport_earning = Math.round((transport_rate / calc_days) * total_paid_days);
        site_allowance_earning = Math.round(site_allowance_paid_rate * ot_hrs);
        arrear_pay = 0;
        earned_gross_salary = basic_earning + da_earning + cca_earning;
        gross_pay = earned_gross_salary + bonus_earning + leave_earning;
        gross_earning = basic_earning + hra_earning + cca_earning + incentive_earning + bonus_earning + leave_earning + transport_earning + site_allowance_earning + arrear_pay;
      }

      const earningsData = {
        da_rate,
        actual_gross_salary,
        basic_earning,
        da_earning,
        hra_earning,
        cca_earning,
        incentive_earning,
        bonus_earning,
        leave_earning,
        transport_earning,
        site_allowance_earning,
        arrear_pay,
        earned_gross_salary,
        gross_pay,
        gross_earning
      };

      // DEDUCTIONS (Calculated dynamically for month from Company Formulaes)
      let pf_12 = 0;
      let esic_0_75 = 0;
      let ptax = 0;
      let advance_ded = 0;
      let other_ded_val = 0;
      let canteen_ded = 0;
      let lwf_ded = 0;
      let total_deduction = 0;
      let net_salary = 0;

      if (gross_earning > 0 && calc_days > 0) {
        const pf_ee_pct = (parseFloat(wageFormulas.pf_employee_pct) || 12) / 100;
        const esic_ee_pct = (parseFloat(wageFormulas.esic_employee_pct) || 0.75) / 100;

        // In Jun Wages Sheet.xlsx Col BE: IF(Gross <= 15000, ROUND(CTC * PF%, 0), ROUND(15000 * PF% * PaidDays / CalcDays, 0)) capped at 15000 * PF%
        const pfEeCap = Math.round(15000 * pf_ee_pct);
        const rawPf = gross_salary_rate <= 15000
          ? Math.round(ctc_rate * pf_ee_pct)
          : Math.round((15000 * pf_ee_pct * total_paid_days) / calc_days);
        pf_12 = Math.min(rawPf, pfEeCap);

        if (esicCalcBasis === "earned_basic") {
          esic_0_75 = Math.round(basic_earning * esic_ee_pct);
        } else {
          const esicBase = Math.max(0, gross_earning - transport_earning - bonus_earning - leave_earning);
          esic_0_75 = Math.ceil(esicBase * esic_ee_pct);
        }

        const ptLowThresh = numOr(wageFormulas.pt_slab_low_threshold, 7500);
        const ptLowAmt = numOr(wageFormulas.pt_slab_low_amount, 175);
        const ptHighThresh = numOr(wageFormulas.pt_slab_high_threshold, 10000);
        const ptHighAmt = numOr(wageFormulas.pt_slab_high_amount, 200);
        const ptCheckBase = esicCalcBasis === "earned_basic" ? earned_gross_salary : gross_earning;
        ptax = ptCheckBase >= ptHighThresh ? ptHighAmt : (ptCheckBase >= ptLowThresh ? ptLowAmt : 0);

        advance_ded = advance;
        other_ded_val = other_ded;
        canteen_ded = canteen;
        lwf_ded = wageFormulas.lwf_employee_fixed !== undefined && wageFormulas.lwf_employee_fixed !== ""
          ? parseFloat(wageFormulas.lwf_employee_fixed) || 0
          : 25;

        total_deduction = pf_12 + esic_0_75 + ptax + advance_ded + other_ded_val + canteen_ded + lwf_ded;
        const netBase = serviceChargeBasis === "ctc" ? gross_pay : gross_earning;
        net_salary = Math.round(netBase - total_deduction);
      }

      const deductionsData = {
        pf_12,
        esic_0_75,
        ptax,
        advance_ded,
        other_ded_val,
        canteen_ded,
        lwf_ded,
        total_deduction,
        net_salary
      };

      // BILLING SUMMARY (Calculated dynamically for month based on Company Billing & Formula Settings)
      let billing_pf_13 = 0;
      let billing_esic_3_25 = 0;
      let billing_lwf = 0;
      let billing_uniform = 0;
      let billing_ctc_before_service = 0;
      let billing_admin_rate = 0;
      let billing_ctc = 0;
      let total_bill_amount = 0;

      if (gross_earning > 0 && calc_days > 0) {
        const pf_rate_dec = compPfPct / 100;
        if (pfCalcBasis === "earned_basic_capped") {
          billing_pf_13 = Math.round(Math.min(basic_earning, pfWageCap) * pf_rate_dec);
        } else {
          const pfCap = Math.round(pfWageCap * pf_rate_dec);
          const rawPf13 = gross_salary_rate <= pfWageCap
            ? Math.round(ctc_rate * pf_rate_dec)
            : Math.round((pfWageCap * pf_rate_dec * total_paid_days) / calc_days);
          billing_pf_13 = Math.min(rawPf13, pfCap);
        }

        const esic_rate_dec = compEsicPct / 100;
        if (esicCalcBasis === "earned_basic") {
          billing_esic_3_25 = Math.round(basic_earning * esic_rate_dec);
        } else {
          const esicBase = Math.max(0, gross_earning - transport_earning - bonus_earning - leave_earning);
          billing_esic_3_25 = Math.round(esicBase * esic_rate_dec);
        }

        billing_lwf = compLwf;
        billing_uniform = compUniform;

        const baseForCtc = serviceChargeBasis === "ctc" ? gross_pay : gross_earning;
        billing_ctc_before_service = Math.round(baseForCtc + billing_pf_13 + billing_esic_3_25 + billing_uniform + billing_lwf);

        const admin_rate_dec = compAdminPct / 100;
        if (serviceChargeBasis === "ctc") {
          billing_admin_rate = Math.round(billing_ctc_before_service * admin_rate_dec);
        } else {
          billing_admin_rate = Math.round((billing_uniform + billing_pf_13 + billing_esic_3_25 + billing_lwf + gross_earning - transport_earning) * admin_rate_dec);
        }

        billing_ctc = parseFloat((baseForCtc + billing_pf_13 + billing_esic_3_25 + billing_uniform + billing_admin_rate + billing_lwf).toFixed(2));

        if (totalBillBasis === "ctc_plus_service_minus_canteen") {
          total_bill_amount = Math.round(billing_ctc_before_service + billing_admin_rate - canteen_ded);
        } else {
          total_bill_amount = billing_ctc;
        }
      }

      const billingData = {
        billing_pf_13,
        billing_esic_3_25,
        billing_lwf,
        billing_uniform,
        billing_ctc_before_service,
        billing_admin_rate,
        billing_ctc,
        total_bill_amount
      };

      return {
        id: att.id || idx + 1,
        ...memberDetails,
        ...daysData,
        ...ratesData,
        ...earningsData,
        ...deductionsData,
        ...billingData
      };
    });
  }, [attendanceRecords, dbEmployees, selectedCompanyObj, wageFormulas, compPfPct, compEsicPct, compLwf, compUniform, compAdminPct]);

  // Calculate Totals for Footer Row
  const totals = useMemo(() => {
    return wageSheetRows.reduce(
      (acc, r) => {
        acc.work_days += r.work_days;
        acc.paid_days += r.total_paid_days;
        acc.ot_hrs += r.ot_hrs;
        acc.gross_earning += r.gross_earning;
        acc.total_deduction += r.total_deduction;
        acc.net_salary += r.net_salary;
        acc.billing_pf_13 += r.billing_pf_13;
        acc.billing_esic_3_25 += r.billing_esic_3_25;
        acc.billing_lwf += r.billing_lwf;
        acc.billing_uniform += r.billing_uniform;
        acc.billing_admin_rate += r.billing_admin_rate;
        acc.billing_ctc += r.billing_ctc;
        return acc;
      },
      {
        work_days: 0,
        paid_days: 0,
        ot_hrs: 0,
        gross_earning: 0,
        total_deduction: 0,
        net_salary: 0,
        billing_pf_13: 0,
        billing_esic_3_25: 0,
        billing_lwf: 0,
        billing_uniform: 0,
        billing_admin_rate: 0,
        billing_ctc: 0
      }
    );
  }, [wageSheetRows]);

  const hasRowCalculationError = useCallback((r) => {
    if (!r) return true;
    if (r.calculation_error || r.has_error) return true;
    const requiredNumeric = [r.gross_earning, r.total_deduction, r.net_salary, r.billing_ctc];
    if (requiredNumeric.some((v) => v === null || v === undefined || !Number.isFinite(Number(v)))) {
      return true;
    }
    if (Number(r.total_paid_days) > 0 && (!Number.isFinite(Number(r.basic_rate)) || Number(r.basic_rate) <= 0)) {
      return true;
    }
    return false;
  }, []);

  const kpiSummary = useMemo(() => {
    const totalEmployees = wageSheetRows.length;
    let approvedEmployees = 0;
    let pendingEmployees = 0;
    let calculationErrors = 0;

    let totalGross = 0;
    let totalDeductions = 0;
    let totalNet = 0;
    let approvedNet = 0;
    let totalCtc = 0;

    let empPf = 0;
    let erPf = 0;
    let empEsic = 0;
    let erEsic = 0;
    let empLwf = 0;
    let erLwf = 0;
    let ptax = 0;

    wageSheetRows.forEach((r) => {
      const isApproved = approvedIds.has(r.id);
      const isError = hasRowCalculationError(r);

      if (isApproved) approvedEmployees += 1;
      else pendingEmployees += 1;

      if (isError) {
        calculationErrors += 1;
        return;
      }

      const grossVal = Number(r.gross_earning);
      const dedVal = Number(r.total_deduction);
      const netVal = Number(r.net_salary);
      const ctcVal = Number(r.billing_ctc);

      totalGross += grossVal;
      totalDeductions += dedVal;
      totalNet += netVal;
      if (isApproved) approvedNet += netVal;
      totalCtc += ctcVal;

      empPf += Number(r.pf_12) || 0;
      erPf += Number(r.billing_pf_13) || 0;
      empEsic += Number(r.esic_0_75) || 0;
      erEsic += Number(r.billing_esic_3_25) || 0;
      empLwf += Number(r.lwf_ded) || 0;
      erLwf += Number(r.billing_lwf) || 0;
      ptax += Number(r.ptax) || 0;
    });

    const approvalPct = totalEmployees > 0 ? Math.round((approvedEmployees / totalEmployees) * 100) : 0;

    return {
      totalEmployees,
      approvedEmployees,
      pendingEmployees,
      calculationErrors,
      approvalPct,
      totalGross,
      totalDeductions,
      totalNet,
      approvedNet,
      totalCtc,
      incompleteTotals: calculationErrors > 0,
      statutory: { empPf, erPf, empEsic, erEsic, empLwf, erLwf, ptax },
    };
  }, [wageSheetRows, approvedIds, hasRowCalculationError]);

  const displayedRows = useMemo(() => {
    if (statusFilter === "approved") return wageSheetRows.filter((r) => approvedIds.has(r.id));
    if (statusFilter === "pending") return wageSheetRows.filter((r) => !approvedIds.has(r.id));
    if (statusFilter === "error") return wageSheetRows.filter((r) => hasRowCalculationError(r));
    return wageSheetRows;
  }, [wageSheetRows, statusFilter, approvedIds, hasRowCalculationError]);

  const formatINR = useCallback((val) => {
    const num = Number(val);
    if (!Number.isFinite(num)) return "—";
    return `₹${num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }, []);

  // Active Wage Sheet Template columns from selected company (falls back to default 70-col IRN template)
  const activeTemplateCols = useMemo(() => {
    const raw = selectedCompanyObj?.wagesheet_template;
    const isOldPlaceholder =
      Array.isArray(raw) && raw.length === 15 && raw[0]?.id === "h_sno";
    if (Array.isArray(raw) && raw.length > 0 && !isOldPlaceholder) {
      return raw;
    }
    return DEFAULT_WAGESHEET_HEADINGS;
  }, [selectedCompanyObj]);

  // Group consecutive columns by group name for the 2-tier table header
  const templateGroupSpans = useMemo(() => {
    const spans = [];
    for (const col of activeTemplateCols) {
      const grp = col.group || "Custom";
      const clr = getColColor(col);
      const last = spans[spans.length - 1];
      if (last && last.group === grp) {
        last.count += 1;
      } else {
        spans.push({ group: grp, color: clr, count: 1 });
      }
    }
    return spans;
  }, [activeTemplateCols]);

  // Map each template column ID (ws_col_1..ws_col_70) to cell rendering, Excel value, and footer total
  const getColSpec = useCallback(
    (col) => {
      const id = col.id;
      const specs = {
        ws_col_1: { align: "center", render: (r) => <span className="font-medium text-slate-500">{r.sr_no}</span>, excel: (r) => r.sr_no },
        ws_col_2: { align: "left", render: (r) => <span className="font-mono font-medium text-slate-800">{r.emp_code}</span>, excel: (r) => r.emp_code },
        ws_col_3: {
          align: "left",
          render: (r) => (
            <span className="font-semibold text-slate-900">
              {r.emp_name}
              {!r.isSavedInSystem && (
                <span className="ml-1.5 text-[10px] font-normal px-1.5 py-0.2 bg-amber-100 text-amber-800 rounded">
                  Unsaved
                </span>
              )}
            </span>
          ),
          excel: (r) => r.emp_name,
        },
        ws_col_4: { align: "left", render: (r) => r.father_name || "—", excel: (r) => r.father_name || "" },
        ws_col_5: { align: "left", render: (r) => r.sex || "—", excel: (r) => r.sex || "" },
        ws_col_6: { align: "left", render: (r) => r.address || "—", excel: (r) => r.address || "" },
        ws_col_7: { align: "left", render: (r) => r.dob || "—", excel: (r) => r.dob || "" },
        ws_col_8: { align: "left", render: (r) => r.doj || "—", excel: (r) => r.doj || "" },
        ws_col_9: { align: "left", render: (r) => r.adhar_no || "—", excel: (r) => r.adhar_no || "" },
        ws_col_10: { align: "left", render: (r) => r.bank_name || "—", excel: (r) => r.bank_name || "" },
        ws_col_11: { align: "left", render: (r) => r.account_no || "—", excel: (r) => r.account_no || "" },
        ws_col_12: { align: "left", render: (r) => r.ifsc_code || "—", excel: (r) => r.ifsc_code || "" },
        ws_col_13: {
          align: "left",
          render: (r) =>
            r.uan_no ? (
              <span className="font-mono text-slate-700">{r.uan_no}</span>
            ) : (
              <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                <AlertTriangle className="w-2.5 h-2.5 text-amber-500 shrink-0" />
                No UAN
              </span>
            ),
          excel: (r) => r.uan_no || "",
        },
        ws_col_14: {
          align: "left",
          render: (r) =>
            r.esic_no ? (
              <span className="font-mono text-slate-700">{r.esic_no}</span>
            ) : (
              <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                <AlertTriangle className="w-2.5 h-2.5 text-amber-500 shrink-0" />
                No ESIC
              </span>
            ),
          excel: (r) => r.esic_no || "",
        },
        ws_col_15: { align: "left", render: (r) => r.mobile_no || "—", excel: (r) => r.mobile_no || "" },
        ws_col_16: { align: "left", render: (r) => r.nominee_name || "—", excel: (r) => r.nominee_name || "" },
        ws_col_17: { align: "left", render: (r) => r.department || "—", excel: (r) => r.department || "" },
        ws_col_18: { align: "left", render: (r) => r.designation || "—", excel: (r) => r.designation || "" },
        ws_col_19: { align: "left", render: (r) => r.category || "—", excel: (r) => r.category || "" },
        ws_col_20: { align: "right", render: (r) => (r.isSavedInSystem ? r.calc_days : "—"), excel: (r) => (r.isSavedInSystem ? r.calc_days : "") },
        ws_col_21: { align: "right", render: (r) => <span className="font-semibold text-slate-800">{r.work_days}</span>, excel: (r) => r.work_days, total: (t) => t.work_days },
        ws_col_22: { align: "right", render: (r) => (r.isSavedInSystem ? r.c_off : "—"), excel: (r) => (r.isSavedInSystem ? r.c_off : "") },
        ws_col_23: { align: "right", render: (r) => (r.isSavedInSystem ? r.ph : "—"), excel: (r) => (r.isSavedInSystem ? r.ph : "") },
        ws_col_24: { align: "right", render: (r) => <span className="font-bold text-blue-800">{r.total_paid_days}</span>, excel: (r) => r.total_paid_days, total: (t) => t.paid_days },
        ws_col_25: { align: "right", render: (r) => r.ot_hrs, excel: (r) => r.ot_hrs, total: (t) => t.ot_hrs },
        ws_col_26: { align: "right", render: (r) => (r.isSavedInSystem ? r.arrear_pay_days : "—"), excel: (r) => (r.isSavedInSystem ? r.arrear_pay_days : "") },
        ws_col_27: { align: "right", render: (r) => (r.isSavedInSystem ? r.canteen : "—"), excel: (r) => (r.isSavedInSystem ? r.canteen : "") },
        ws_col_28: { align: "right", render: (r) => (r.isSavedInSystem ? r.advance : "—"), excel: (r) => (r.isSavedInSystem ? r.advance : "") },
        ws_col_29: { align: "right", render: (r) => (r.isSavedInSystem ? r.other_ded : "—"), excel: (r) => (r.isSavedInSystem ? r.other_ded : "") },
        ws_col_30: { align: "right", render: (r) => r.basic_rate, excel: (r) => r.basic_rate },
        ws_col_31: { align: "right", render: (r) => r.hra_rate, excel: (r) => r.hra_rate },
        ws_col_32: { align: "right", render: (r) => r.cca_rate, excel: (r) => r.cca_rate },
        ws_col_33: { align: "right", render: (r) => r.attendance_bonus_rate, excel: (r) => r.attendance_bonus_rate },
        ws_col_34: { align: "right", render: (r) => r.bonus_rate, excel: (r) => r.bonus_rate },
        ws_col_35: { align: "right", render: (r) => r.leave_encashment_rate, excel: (r) => r.leave_encashment_rate },
        ws_col_36: { align: "right", render: (r) => <span className="font-semibold text-slate-900">{r.gross_salary_rate}</span>, excel: (r) => r.gross_salary_rate },
        ws_col_37: { align: "right", render: (r) => r.transport_rate, excel: (r) => r.transport_rate },
        ws_col_38: { align: "right", render: (r) => r.pf_13_rate, excel: (r) => r.pf_13_rate },
        ws_col_39: { align: "right", render: (r) => r.esic_3_25_rate, excel: (r) => r.esic_3_25_rate },
        ws_col_40: { align: "right", render: (r) => r.uniform_shoes_rate, excel: (r) => r.uniform_shoes_rate },
        ws_col_41: { align: "right", render: (r) => r.services_7_rate, excel: (r) => r.services_7_rate },
        ws_col_42: { align: "right", render: (r) => <span className="font-semibold text-slate-900">{r.ctc_rate}</span>, excel: (r) => r.ctc_rate },
        ws_col_43: { align: "right", render: (r) => r.per_day_ctc.toFixed(2), excel: (r) => r.per_day_ctc.toFixed(2) },
        ws_col_44: { align: "right", render: (r) => r.site_allowance_paid_rate.toFixed(2), excel: (r) => r.site_allowance_paid_rate.toFixed(2) },
        ws_col_45: { align: "right", render: (r) => r.site_allowance_billing_rate.toFixed(2), excel: (r) => r.site_allowance_billing_rate.toFixed(2) },
        ws_col_46: { align: "right", render: (r) => r.basic_earning.toFixed(2), excel: (r) => r.basic_earning.toFixed(2) },
        ws_col_47: { align: "right", render: (r) => r.hra_earning.toFixed(2), excel: (r) => r.hra_earning.toFixed(2) },
        ws_col_48: { align: "right", render: (r) => r.cca_earning.toFixed(2), excel: (r) => r.cca_earning.toFixed(2) },
        ws_col_49: { align: "right", render: (r) => r.incentive_earning.toFixed(2), excel: (r) => r.incentive_earning.toFixed(2) },
        ws_col_50: { align: "right", render: (r) => r.bonus_earning.toFixed(2), excel: (r) => r.bonus_earning.toFixed(2) },
        ws_col_51: { align: "right", render: (r) => r.leave_earning.toFixed(2), excel: (r) => r.leave_earning.toFixed(2) },
        ws_col_52: { align: "right", render: (r) => r.transport_earning, excel: (r) => r.transport_earning },
        ws_col_53: { align: "right", render: (r) => r.site_allowance_earning, excel: (r) => r.site_allowance_earning },
        ws_col_54: { align: "right", render: (r) => r.arrear_pay, excel: (r) => r.arrear_pay },
        ws_col_55: { align: "right", render: (r) => <span className="font-bold text-emerald-800">{r.gross_earning.toFixed(2)}</span>, excel: (r) => r.gross_earning.toFixed(2), total: (t) => t.gross_earning.toFixed(2) },
        ws_col_56: { align: "right", render: (r) => r.pf_12, excel: (r) => r.pf_12 },
        ws_col_57: { align: "right", render: (r) => r.esic_0_75, excel: (r) => r.esic_0_75 },
        ws_col_58: { align: "right", render: (r) => r.ptax, excel: (r) => r.ptax },
        ws_col_59: { align: "right", render: (r) => r.advance_ded, excel: (r) => r.advance_ded },
        ws_col_60: { align: "right", render: (r) => r.other_ded_val, excel: (r) => r.other_ded_val },
        ws_col_61: { align: "right", render: (r) => r.canteen_ded, excel: (r) => r.canteen_ded },
        ws_col_62: { align: "right", render: (r) => r.lwf_ded, excel: (r) => r.lwf_ded },
        ws_col_63: { align: "right", render: (r) => <span className="font-bold text-red-800">{r.total_deduction}</span>, excel: (r) => r.total_deduction, total: (t) => t.total_deduction },
        ws_col_64: { align: "right", render: (r) => <span className="font-bold text-emerald-900">{r.net_salary}</span>, excel: (r) => r.net_salary, total: (t) => t.net_salary },
        ws_col_65: { align: "right", render: (r) => r.billing_pf_13, excel: (r) => r.billing_pf_13, total: (t) => t.billing_pf_13 },
        ws_col_66: { align: "right", render: (r) => r.billing_esic_3_25, excel: (r) => r.billing_esic_3_25, total: (t) => t.billing_esic_3_25 },
        ws_col_67: { align: "right", render: (r) => r.billing_lwf, excel: (r) => r.billing_lwf, total: (t) => t.billing_lwf },
        ws_col_68: { align: "right", render: (r) => r.billing_uniform, excel: (r) => r.billing_uniform, total: (t) => t.billing_uniform },
        ws_col_69: { align: "right", render: (r) => r.billing_admin_rate, excel: (r) => r.billing_admin_rate, total: (t) => t.billing_admin_rate },
        ws_col_70: { align: "right", render: (r) => <span className="font-bold text-purple-950">{Number(r.billing_ctc).toFixed(2)}</span>, excel: (r) => Number(r.billing_ctc).toFixed(2), total: (t) => t.billing_ctc.toFixed(2) },
      };

      if (specs[id]) return specs[id];

      // Dynamic label & group resolution for custom / 42-col Salary Statement templates
      const normLabel = String(col.label || "").trim().toLowerCase();
      const normGroup = String(col.group || "").trim().toLowerCase();

      if (normLabel === "s.no" || normLabel === "s.no." || normLabel === "sr no" || normLabel === "sr.no") return specs.ws_col_1;
      if (normLabel === "emp id" || normLabel === "emp code" || normLabel === "employee code") return specs.ws_col_2;
      if (normLabel === "new hrms id" || normLabel === "hrms id") return { align: "left", render: (r) => <span className="font-mono text-slate-700">{r.hrms_id || "—"}</span>, excel: (r) => r.hrms_id || "" };
      if (normLabel === "name" || normLabel === "employee name") return specs.ws_col_3;
      if (normLabel === "gender" || normLabel === "sex") return specs.ws_col_5;
      if (normLabel === "d.o.j" || normLabel === "doj" || normLabel === "date of joining") return specs.ws_col_8;
      if (normLabel === "uan no" || normLabel === "uan no." || normLabel === "uan") return specs.ws_col_13;
      if (normLabel === "esic no" || normLabel === "esic no." || normLabel === "esic") return specs.ws_col_14;
      if (normLabel === "qualification") return { align: "left", render: (r) => r.qualification || "—", excel: (r) => r.qualification || "" };
      if (normLabel === "category") return specs.ws_col_19;
      if (normLabel === "gross salary per month") return { align: "right", render: (r) => <span className="font-semibold text-slate-900">{r.actual_gross_salary}</span>, excel: (r) => r.actual_gross_salary };
      if (normLabel === "actual days" || normLabel === "calc days") return specs.ws_col_20;
      if (normLabel === "paid days") return specs.ws_col_24;
      if (normLabel === "paid hours") return { align: "right", render: (r) => r.paid_hours, excel: (r) => r.paid_hours };
      if (normLabel === "basic") return normGroup.includes("earned") ? specs.ws_col_46 : specs.ws_col_30;
      if (normLabel === "da") return normGroup.includes("earned")
        ? { align: "right", render: (r) => r.da_earning.toFixed(2), excel: (r) => r.da_earning.toFixed(2) }
        : { align: "right", render: (r) => r.da_rate, excel: (r) => r.da_rate };
      if (normLabel === "site all" || normLabel === "cca/site") return normGroup.includes("earned") ? specs.ws_col_48 : specs.ws_col_32;
      if (normLabel === "actual gross salary") return { align: "right", render: (r) => <span className="font-semibold text-slate-900">{r.actual_gross_salary}</span>, excel: (r) => r.actual_gross_salary };
      if (normLabel === "earned gross salary") return { align: "right", render: (r) => <span className="font-bold text-emerald-800">{Math.round(r.earned_gross_salary)}</span>, excel: (r) => Math.round(r.earned_gross_salary) };
      if (normLabel.includes("per month bonus")) return specs.ws_col_34;
      if (normLabel.includes("advance against statutory bonus")) return { align: "right", render: (r) => Math.round(r.bonus_earning), excel: (r) => Math.round(r.bonus_earning) };
      if (normLabel === "paid leave") return specs.ws_col_35;
      if (normLabel === "paid leave earned") return { align: "right", render: (r) => Math.round(r.leave_earning), excel: (r) => Math.round(r.leave_earning) };
      if (normLabel === "gross pay") return { align: "right", render: (r) => <span className="font-bold text-emerald-800">{Math.round(r.gross_pay)}</span>, excel: (r) => Math.round(r.gross_pay) };
      if (normLabel.includes("pf employer")) return specs.ws_col_65;
      if (normLabel.includes("esi(3.25)") || normLabel.includes("esic 3.25")) return specs.ws_col_66;
      if (normLabel.startsWith("lwf@") || (normLabel === "lwf" && normGroup.includes("employer"))) return specs.ws_col_67;
      if (normLabel === "uniform charges" || normLabel === "uniform") return specs.ws_col_68;
      if (normLabel === "ctc") return { align: "right", render: (r) => <span className="font-bold text-slate-900">{r.billing_ctc_before_service}</span>, excel: (r) => r.billing_ctc_before_service };
      if (normLabel.includes("pf employee")) return specs.ws_col_56;
      if (normLabel.includes("esi(0.75)") || normLabel.includes("esic 0.75")) return specs.ws_col_57;
      if (normLabel === "lwf") return specs.ws_col_62;
      if (normLabel === "canteen charges" || normLabel === "canteen") return specs.ws_col_61;
      if (normLabel === "pt" || normLabel === "p.tax") return specs.ws_col_58;
      if (normLabel === "other deductions" || normLabel === "other ded") return specs.ws_col_60;
      if (normLabel === "total deductions" || normLabel === "total ded") return specs.ws_col_63;
      if (normLabel === "net pay" || normLabel === "net salary") return specs.ws_col_64;
      if (normLabel === "service charges") return specs.ws_col_69;
      if (normLabel === "total bill amount") return { align: "right", render: (r) => <span className="font-bold text-purple-950">{r.total_bill_amount}</span>, excel: (r) => r.total_bill_amount };

      return {
        align: "left",
        render: () => "—",
        excel: () => "",
      };
    },
    []
  );

  // ── handleApproveAll defined here so wageSheetRows is in scope ─────────────
  const handleApproveAll = useCallback(() => {
    if (wageSheetRows.length === 0) return;
    Swal.fire({
      title: "Approve All Employees?",
      text: `This will approve all ${wageSheetRows.length} employee salaries and send them to Payroll.`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Approve All",
      cancelButtonText: "Cancel",
      confirmButtonColor: "#1e40af",
    }).then((result) => {
      if (!result.isConfirmed) return;
      const newSet = new Set(wageSheetRows.map((r) => r.id));
      persistApproved(newSet);
      Swal.fire({
        title: "All Approved",
        text: `${wageSheetRows.length} employees approved and sent to Payroll.`,
        icon: "success",
        showCancelButton: true,
        confirmButtonText: "Go to Payroll",
        cancelButtonText: "Stay Here",
        confirmButtonColor: "#1e40af",
      }).then((r2) => {
        if (r2.isConfirmed) navigate("/payroll");
      });
    });
  }, [wageSheetRows, persistApproved, navigate]);

  // Export to Excel (Styled dynamically using the company's Wage Sheet Template)
  const handleExportExcel = async () => {
    if (wageSheetRows.length === 0) {
      Swal.fire({ icon: "warning", title: "No Data", text: "There are no wage sheet records to export." });
      return;
    }

    let monthYearStr = selectedDate;
    try {
      const parts = selectedDate.split("-");
      if (parts.length >= 2) {
        const yearNum = parts[0];
        const monthNum = parseInt(parts[1], 10) - 1;
        const d = new Date(yearNum, monthNum, 1);
        monthYearStr = d.toLocaleString("en-US", { month: "long", year: "numeric" });
      }
    } catch {
      monthYearStr = selectedDate;
    }

    const companyName = selectedCompanyObj?.name || "Company";

    const toSolidArgb = (hex, fallback = "FF0F172A") => {
      const clean = String(hex || "").replace("#", "");
      if (!/^[0-9a-fA-F]{6}$/.test(clean)) return fallback;
      return `FF${clean.toUpperCase()}`;
    };

    // Blend a #RRGGBB hex color with white to produce a soft Excel ARGB fill
    const toPastelArgb = (hex, tint = 0.2) => {
      const clean = String(hex || "#475569").replace("#", "");
      if (!/^[0-9a-fA-F]{6}$/.test(clean)) return "FFF1F5F9";
      const r = Math.round(parseInt(clean.slice(0, 2), 16) * tint + 255 * (1 - tint));
      const g = Math.round(parseInt(clean.slice(2, 4), 16) * tint + 255 * (1 - tint));
      const b = Math.round(parseInt(clean.slice(4, 6), 16) * tint + 255 * (1 - tint));
      return (
        "FF" +
        [r, g, b]
          .map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, "0").toUpperCase())
          .join("")
      );
    };

    const thinBorder = {
      top: { style: "thin", color: { argb: "FFCBD5E1" } },
      left: { style: "thin", color: { argb: "FFCBD5E1" } },
      bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
      right: { style: "thin", color: { argb: "FFCBD5E1" } },
    };

    const headerBottomBorder = {
      ...thinBorder,
      bottom: { style: "medium", color: { argb: "FF94A3B8" } },
    };

    const totalTopBorder = {
      ...thinBorder,
      top: { style: "medium", color: { argb: "FF64748B" } },
    };

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("BILLING & PAY SHEET", {
      views: [{ state: "frozen", xSplit: Math.min(4, activeTemplateCols.length), ySplit: 8 }],
    });
    const totalCols = Math.max(1, activeTemplateCols.length);
    const rightBannerCol = Math.max(2, totalCols - 5);

    const colLetter = (colNum) => {
      let n = colNum;
      let s = "";
      while (n > 0) {
        const rem = (n - 1) % 26;
        s = String.fromCharCode(65 + rem) + s;
        n = Math.floor((n - 1) / 26);
      }
      return s;
    };

    // Rows 1-6: Exact BILLING & PAY SHEET Header Banner
    const compVendor = selectedCompanyObj?.vendor || "BALAJI RENEW INFRATECH LLP";
    const compAddr =
      selectedCompanyObj?.address ||
      "Plot No 9, Ambika Colony, Janata Raja Chouk, Nandurbar, Maharashtra 425412";

    const row1 = sheet.addRow([]);
    row1.height = 20;
    row1.getCell(1).value = compVendor.toUpperCase();
    row1.getCell(1).font = { name: "Calibri", bold: true, size: 12, color: { argb: "FF0F172A" } };
    row1.getCell(rightBannerCol).value = companyName.toUpperCase();
    row1.getCell(rightBannerCol).font = { name: "Calibri", bold: true, size: 11, color: { argb: "FF0F172A" } };

    const row2 = sheet.addRow([]);
    row2.height = 17;
    row2.getCell(1).value = compAddr;
    row2.getCell(1).font = { name: "Calibri", size: 10, color: { argb: "FF334155" } };
    row2.getCell(rightBannerCol).value = "Details of Payment and Billing.";
    row2.getCell(rightBannerCol).font = { name: "Calibri", bold: true, size: 10, color: { argb: "FF334155" } };

    const row3 = sheet.addRow([]);
    row3.height = 17;
    row3.getCell(1).value = `Salary Type: ${(selectedCompanyObj?.salary_type || "monthly").toUpperCase()}`;
    row3.getCell(1).font = { name: "Calibri", size: 10, color: { argb: "FF475569" } };
    row3.getCell(rightBannerCol).value = "As per the minimum wages act.";
    row3.getCell(rightBannerCol).font = { name: "Calibri", size: 10, color: { argb: "FF475569" } };

    const row4 = sheet.addRow([]);
    row4.height = 14;

    const row5 = sheet.addRow([]);
    row5.height = 14;

    const row6 = sheet.addRow([]);
    row6.height = 19;
    row6.getCell(1).value = `BILL FOR ${monthYearStr.toUpperCase()}`;
    row6.getCell(1).font = { name: "Calibri", bold: true, size: 11, color: { argb: "FF0F172A" } };

    // Row 7: Group Header Row (with system-defined group colors)
    const groupRowValues = templateGroupSpans.flatMap((span) => [
      span.group.toUpperCase(),
      ...Array(Math.max(0, span.count - 1)).fill(""),
    ]);
    const groupRow = sheet.addRow(groupRowValues);
    groupRow.height = 22;

    let colCursor = 1;
    for (const span of templateGroupSpans) {
      const startCol = colCursor;
      const endCol = colCursor + span.count - 1;
      if (span.count > 1) {
        sheet.mergeCells(7, startCol, 7, endCol);
      }
      const fillArgb = toPastelArgb(span.color, 0.22);
      const textArgb = toSolidArgb(span.color, "FF0F172A");
      for (let c = startCol; c <= endCol; c++) {
        const cell = groupRow.getCell(c);
        cell.font = { name: "Calibri", bold: true, size: 10, color: { argb: textArgb } };
        cell.alignment = { horizontal: "center", vertical: "middle" };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: fillArgb } };
        cell.border = thinBorder;
      }
      colCursor = endCol + 1;
    }

    // Row 8: Column Headings Row (with system-defined column colors)
    const resolvedHeaders = activeTemplateCols.map((col) =>
      resolveTemplateHeaderLabel(col, selectedCompanyObj, wageFormulas).toUpperCase()
    );
    const columnsRow = sheet.addRow(resolvedHeaders);
    columnsRow.height = 24;
    activeTemplateCols.forEach((col, idx) => {
      const cell = columnsRow.getCell(idx + 1);
      const spec = getColSpec(col);
      cell.font = { name: "Calibri", bold: true, size: 9.5, color: { argb: "FF1E293B" } };
      cell.alignment = { horizontal: spec.align, vertical: "middle", wrapText: true };
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: toPastelArgb(getColColor(col), 0.14) },
      };
      cell.border = headerBottomBorder;
    });

    const boldColIds = new Set(["ws_col_3", "ws_col_24", "ws_col_36", "ws_col_42", "ws_col_55", "ws_col_63", "ws_col_64", "ws_col_70"]);

    const toExcelVal = (raw) => {
      if (raw === null || raw === undefined || raw === "") return "";
      if (typeof raw === "number") return raw;
      if (typeof raw === "string" && /^-?\d+(\.\d+)?$/.test(raw.trim())) {
        if (raw.trim().length >= 10 && !raw.includes(".")) return raw;
        return Number(raw);
      }
      return raw;
    };

    const colMaxLens = resolvedHeaders.map((h) => h.length);
    const firstDataRowNum = 9;

    // Rows 9+: Data Rows
    wageSheetRows.forEach((r) => {
      const vals = activeTemplateCols.map((col) => toExcelVal(getColSpec(col).excel(r)));
      const row = sheet.addRow(vals);
      row.height = 19;
      activeTemplateCols.forEach((col, idx) => {
        const cell = row.getCell(idx + 1);
        const spec = getColSpec(col);
        const val = vals[idx];
        const len = String(val ?? "").length;
        if (len > colMaxLens[idx]) colMaxLens[idx] = len;

        cell.font = {
          name: "Calibri",
          size: 9.5,
          bold: boldColIds.has(col.id),
          color: { argb: "FF0F172A" },
        };
        cell.alignment = { horizontal: spec.align, vertical: "middle" };
        if (typeof val === "number" && spec.align === "right") {
          cell.numFmt = Number.isInteger(val) ? "#,##0" : "#,##0.00";
        }
        cell.border = thinBorder;
      });
    });

    const lastDataRowNum = firstDataRowNum + wageSheetRows.length - 1;

    // AutoFilter on Row 8..lastDataRowNum
    sheet.autoFilter = `A8:${colLetter(totalCols)}${Math.max(8, lastDataRowNum)}`;

    // Final Row: All Total with live Excel =SUM() formulas
    const totalVals = activeTemplateCols.map((col, idx) => {
      if (idx === 0) return "All Total";
      const spec = getColSpec(col);
      if (spec.total) {
        const colL = colLetter(idx + 1);
        return {
          formula: `SUM(${colL}${firstDataRowNum}:${colL}${lastDataRowNum})`,
          result: Number(spec.total(totals)) || 0,
        };
      }
      return "";
    });
    const totalRow = sheet.addRow(totalVals);
    totalRow.height = 22;
    activeTemplateCols.forEach((col, idx) => {
      const cell = totalRow.getCell(idx + 1);
      const spec = getColSpec(col);
      cell.font = { name: "Calibri", bold: true, size: 10, color: { argb: "FF0F172A" } };
      cell.alignment = { horizontal: idx === 0 ? "left" : spec.align, vertical: "middle" };
      if (spec.total) {
        const numRes = Number(spec.total(totals)) || 0;
        cell.numFmt = Number.isInteger(numRes) ? "#,##0" : "#,##0.00";
      }
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: toPastelArgb(getColColor(col), 0.14) },
      };
      cell.border = totalTopBorder;
    });

    // Auto-fit column widths from header + content
    colMaxLens.forEach((len, idx) => {
      sheet.getColumn(idx + 1).width = Math.max(11, Math.min(34, len + 4));
    });

    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const safeComp = companyName.replace(/[\\/:*?"<>|]/g, "_");
    a.download = `${monthYearStr} ${safeComp} Wage Sheet.xlsx`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
  };

  const handleDownloadEmptyTemplate = async () => {
    if (!selectedCompanyId) return;
    try {
      const res = await fetch(
        `${BASE_API.replace(/\/$/, "")}/payroll/wage-sheets/export-template/?company=${selectedCompanyId}`,
        { headers: token ? { Authorization: `Bearer ${token}` } : {} }
      );
      if (!res.ok) throw new Error("Failed to download empty template");
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${selectedCompanyObj?.name || "Company"}_WageSheet_Template.xlsx`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      Swal.fire("Error", err.message, "error");
    }
  };

  const handleExportDynamicBackendSheet = async () => {
    if (!selectedCompanyId) return;
    try {
      const ym = selectedDate.substring(0, 7);
      const genRes = await fetch(`${BASE_API.replace(/\/$/, "")}/payroll/wage-sheets/generate/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ company: Number(selectedCompanyId), payroll_month: ym }),
      });
      if (!genRes.ok) throw new Error("Failed to generate wage sheet");
      const genData = await genRes.json();

      if (genData.warnings?.length > 0) {
        await Swal.fire({
          icon: "warning",
          title: "Wage Sheet Warnings",
          html: `<div style="text-align:left;font-size:12px;">${genData.warnings.slice(0, 6).map((w) => `<div>• ${w}</div>`).join("")}</div>`,
        });
      }

      const expRes = await fetch(`${BASE_API.replace(/\/$/, "")}/payroll/wage-sheets/export-sheet/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          company: Number(selectedCompanyId),
          payroll_month: ym,
          rows: genData.rows || [],
        }),
      });
      if (!expRes.ok) throw new Error("Failed to export Excel sheet");
      const blob = await expRes.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${selectedCompanyObj?.name || "Company"}_WageSheet_${ym}.xlsx`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      Swal.fire("Export Error", err.message, "error");
    }
  };

  return (
    <Base title="Wage Sheet">
      <div className="space-y-4">
        {/* Header Action Bar */}
        <div className="bg-white px-3 sm:px-4 py-2.5 sm:py-3 rounded-xl shadow-xs border border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {routeCompanyId && (
              <button
                type="button"
                onClick={() => navigate("/wage-sheet")}
                className="p-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors cursor-pointer shrink-0"
                title="Back to Wage Sheet Companies"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                <FileSpreadsheet className="w-4 h-4 text-blue-600 shrink-0" />
                <span className="truncate">Wage Sheet — {selectedCompanyObj?.name || "Select Company"}</span>
              </h2>
              <p className="text-[10px] text-slate-400 mt-0.5 leading-tight">
                Auto-filled from Attendance records &amp; Employee Master Database (Template IRN Format)
              </p>
            </div>
          </div>

          {/* Action Inputs */}
          <div className="flex items-center gap-2 flex-wrap w-full lg:w-auto">
            {/* Company Selector (hidden when scoped to a specific company route) */}
            {!routeCompanyId && (
              <CustomDropdown
                options={companies}
                value={selectedCompanyId}
                onChange={(val) => setSelectedCompanyId(val)}
                placeholder="Select Company"
                icon={Building}
              />
            )}

            {/* Date/Month Picker */}
            <div className="flex items-center gap-1 bg-slate-50 px-2 py-1 rounded-md border border-slate-200">
              <Calendar className="w-3 h-3 text-slate-400 shrink-0" />
              <input
                type={selectedCompanyObj?.salary_type === "monthly" ? "month" : "date"}
                value={selectedCompanyObj?.salary_type === "monthly" ? selectedDate.substring(0, 7) : selectedDate}
                onChange={(e) => setSelectedDate(selectedCompanyObj?.salary_type === "monthly" ? e.target.value + "-01" : e.target.value)}
                className="bg-transparent text-slate-700 text-xs font-medium outline-none cursor-pointer"
              />
            </div>

            {/* Refresh Button */}
            <button
              onClick={fetchData}
              className="p-1.5 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-md transition-colors cursor-pointer"
              title="Refresh Data"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-blue-600" : ""}`} />
            </button>

            {/* Approve All Button */}
            <button
              type="button"
              onClick={handleApproveAll}
              disabled={wageSheetRows.length === 0}
              className="px-2.5 py-1.5 sm:py-1 bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-medium rounded-md transition-colors disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap cursor-pointer"
              title="Approve all employee salaries"
            >
              {approvedIds.size === wageSheetRows.length && wageSheetRows.length > 0
                ? `All Approved (${approvedIds.size})`
                : `Approve All`}
            </button>

            {/* Download Empty Template Button */}
            <button
              type="button"
              onClick={handleDownloadEmptyTemplate}
              disabled={!selectedCompanyId}
              className="flex items-center gap-1 px-2.5 py-1.5 sm:py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium rounded-md transition-colors disabled:opacity-40 whitespace-nowrap cursor-pointer"
              title="Download empty formatted Wage Sheet Template (.xlsx)"
            >
              <Download className="w-3 h-3" />
              <span>Template .xlsx</span>
            </button>

            {/* Backend Configured Sheet Export */}
            <button
              type="button"
              onClick={handleExportDynamicBackendSheet}
              disabled={!selectedCompanyId}
              className="flex items-center gap-1 px-2.5 py-1.5 sm:py-1 bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium rounded-md transition-colors disabled:opacity-40 whitespace-nowrap cursor-pointer"
              title="Generate & Download Wage Sheet using Company Template Formulas (.xlsx)"
            >
              <FileSpreadsheet className="w-3 h-3" />
              <span>Export Configured .xlsx</span>
            </button>

            {/* Download Excel Button */}
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={wageSheetRows.length === 0}
              className="flex items-center gap-1 px-2.5 py-1.5 sm:py-1 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium rounded-md transition-colors disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap cursor-pointer"
              title="Download Wage Sheet as Excel (Template IRN Format)"
            >
              <Download className="w-3 h-3" />
              <span>Download Sheet</span>
            </button>
          </div>
        </div>

        {/* Compact KPI Section (Processing Status + Salary Summary + Approval Progress) */}
        <div className="space-y-3">
          {/* Row 1: Processing Status */}
          <div className="grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-4 gap-3">
            <button
              type="button"
              onClick={() => setStatusFilter("all")}
              className={`text-left bg-white rounded-xl border p-3.5 shadow-2xs transition-all cursor-pointer ${
                statusFilter === "all"
                  ? "border-blue-500 ring-2 ring-blue-500/15"
                  : "border-slate-200 hover:border-slate-300"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Total Employees
                </span>
                <span className="p-1.5 rounded-lg bg-blue-50 text-blue-600 shrink-0">
                  <Users className="w-4 h-4" />
                </span>
              </div>
              <div className="text-xl font-bold text-slate-900 mt-1.5">{kpiSummary.totalEmployees}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">Applicable in period</div>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter((prev) => (prev === "approved" ? "all" : "approved"))}
              className={`text-left bg-white rounded-xl border p-3.5 shadow-2xs transition-all cursor-pointer ${
                statusFilter === "approved"
                  ? "border-emerald-500 ring-2 ring-emerald-500/15"
                  : "border-slate-200 hover:border-emerald-300"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Approved Employees
                </span>
                <span className="p-1.5 rounded-lg bg-emerald-50 text-emerald-600 shrink-0">
                  <CheckCircle2 className="w-4 h-4" />
                </span>
              </div>
              <div className="text-xl font-bold text-emerald-700 mt-1.5">{kpiSummary.approvedEmployees}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {statusFilter === "approved" ? "Filtered (click to reset)" : "Click to filter approved"}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter((prev) => (prev === "pending" ? "all" : "pending"))}
              className={`text-left bg-white rounded-xl border p-3.5 shadow-2xs transition-all cursor-pointer ${
                statusFilter === "pending"
                  ? "border-amber-500 ring-2 ring-amber-500/15"
                  : "border-slate-200 hover:border-amber-300"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Pending Approval
                </span>
                <span className="p-1.5 rounded-lg bg-amber-50 text-amber-600 shrink-0">
                  <Clock className="w-4 h-4" />
                </span>
              </div>
              <div className="text-xl font-bold text-amber-700 mt-1.5">{kpiSummary.pendingEmployees}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {statusFilter === "pending" ? "Filtered (click to reset)" : "Click to filter pending"}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter((prev) => (prev === "error" ? "all" : "error"))}
              className={`text-left bg-white rounded-xl border p-3.5 shadow-2xs transition-all cursor-pointer ${
                statusFilter === "error"
                  ? "border-rose-500 ring-2 ring-rose-500/15"
                  : "border-slate-200 hover:border-rose-300"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Calculation Errors
                </span>
                <span className="p-1.5 rounded-lg bg-rose-50 text-rose-600 shrink-0">
                  <AlertCircle className="w-4 h-4" />
                </span>
              </div>
              <div className={`text-xl font-bold mt-1.5 ${kpiSummary.calculationErrors > 0 ? "text-rose-600" : "text-slate-900"}`}>
                {kpiSummary.calculationErrors}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {statusFilter === "error"
                  ? "Filtered (click to reset)"
                  : kpiSummary.calculationErrors > 0
                    ? "Click to inspect errors"
                    : "All calculations valid"}
              </div>
            </button>
          </div>

          {/* Approval Progress Bar + Active Filter Indicator */}
          <div className="bg-white rounded-xl border border-slate-200 px-3.5 py-2.5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex-1 min-w-0 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700">
                  Wage Sheet Approval Progress:{" "}
                  <span className="text-slate-900">
                    {kpiSummary.approvedEmployees} / {kpiSummary.totalEmployees} employees
                  </span>
                </span>
                <span className="font-bold text-emerald-700">{kpiSummary.approvalPct}%</span>
              </div>
              <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-600 rounded-full transition-all duration-300"
                  style={{ width: `${kpiSummary.approvalPct}%` }}
                />
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              {statusFilter !== "all" && (
                <button
                  type="button"
                  onClick={() => setStatusFilter("all")}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-blue-50 text-blue-700 border border-blue-200 text-xs font-semibold hover:bg-blue-100 cursor-pointer"
                >
                  <Filter className="w-3.5 h-3.5" />
                  <span>Filter: {statusFilter} (Reset)</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowStatutorySummary((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-xs font-semibold cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-indigo-600" />
                <span>Statutory Summary</span>
                {showStatutorySummary ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          {/* Row 2: Salary Summary */}
          <div className="grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Total Gross Earnings
                </span>
                <span className="p-1.5 rounded-lg bg-emerald-50 text-emerald-600 shrink-0">
                  <TrendingUp className="w-4 h-4" />
                </span>
              </div>
              <div className="text-lg sm:text-xl font-bold text-slate-900 mt-1.5 break-all">
                {kpiSummary.totalEmployees === 0 ? "—" : formatINR(kpiSummary.totalGross)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {kpiSummary.incompleteTotals ? "Incomplete (excludes error rows)" : "Calculated earned gross"}
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Total Employee Deductions
                </span>
                <span className="p-1.5 rounded-lg bg-rose-50 text-rose-600 shrink-0">
                  <IndianRupee className="w-4 h-4" />
                </span>
              </div>
              <div className="text-lg sm:text-xl font-bold text-rose-700 mt-1.5 break-all">
                {kpiSummary.totalEmployees === 0 ? "—" : formatINR(kpiSummary.totalDeductions)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {kpiSummary.incompleteTotals ? "Incomplete (excludes error rows)" : "PF, ESIC, PT, LWF & advances"}
              </div>
            </div>

            {/* Highlighted Dark Navy Card */}
            <div className="bg-slate-900 text-white rounded-xl border border-slate-900 p-3.5 shadow-sm min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                  Net Salary Payable
                </span>
                <span className="p-1.5 rounded-lg bg-white/10 text-emerald-300 shrink-0">
                  <Wallet className="w-4 h-4" />
                </span>
              </div>
              <div className="text-lg sm:text-xl font-bold text-white mt-1.5 break-all">
                {kpiSummary.totalEmployees === 0 ? "—" : formatINR(kpiSummary.totalNet)}
              </div>
              <div className="text-[11px] text-slate-300 mt-0.5">
                Approved Sheet Net: <strong className="text-emerald-300">{formatINR(kpiSummary.approvedNet)}</strong>
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Total Employer CTC
                </span>
                <span className="p-1.5 rounded-lg bg-indigo-50 text-indigo-600 shrink-0">
                  <Building className="w-4 h-4" />
                </span>
              </div>
              <div className="text-lg sm:text-xl font-bold text-indigo-900 mt-1.5 break-all">
                {kpiSummary.totalEmployees === 0 ? "—" : formatINR(kpiSummary.totalCtc)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {kpiSummary.incompleteTotals ? "Incomplete (excludes error rows)" : "Includes employer contributions"}
              </div>
            </div>
          </div>

          {/* Optional Collapsible Statutory Contribution Summary */}
          {showStatutorySummary && (
            <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs">
              <div className="flex items-center justify-between mb-2.5">
                <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                  Statutory Contribution Summary (Calculated Period Totals)
                </h3>
                {kpiSummary.incompleteTotals && (
                  <span className="text-[11px] font-semibold text-rose-600">
                    Excludes {kpiSummary.calculationErrors} row(s) with calculation errors
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 text-xs">
                <div className="p-2 rounded-lg bg-slate-50 border border-slate-100">
                  <div className="text-[10px] text-slate-500 font-semibold">Employee PF</div>
                  <div className="font-bold text-slate-900 mt-0.5">{formatINR(kpiSummary.statutory.empPf)}</div>
                </div>
                <div className="p-2 rounded-lg bg-slate-50 border border-slate-100">
                  <div className="text-[10px] text-slate-500 font-semibold">Employer PF</div>
                  <div className="font-bold text-indigo-900 mt-0.5">{formatINR(kpiSummary.statutory.erPf)}</div>
                </div>
                <div className="p-2 rounded-lg bg-slate-50 border border-slate-100">
                  <div className="text-[10px] text-slate-500 font-semibold">Employee ESIC</div>
                  <div className="font-bold text-slate-900 mt-0.5">{formatINR(kpiSummary.statutory.empEsic)}</div>
                </div>
                <div className="p-2 rounded-lg bg-slate-50 border border-slate-100">
                  <div className="text-[10px] text-slate-500 font-semibold">Employer ESIC</div>
                  <div className="font-bold text-indigo-900 mt-0.5">{formatINR(kpiSummary.statutory.erEsic)}</div>
                </div>
                <div className="p-2 rounded-lg bg-slate-50 border border-slate-100">
                  <div className="text-[10px] text-slate-500 font-semibold">Prof. Tax (PT)</div>
                  <div className="font-bold text-slate-900 mt-0.5">{formatINR(kpiSummary.statutory.ptax)}</div>
                </div>
                <div className="p-2 rounded-lg bg-slate-50 border border-slate-100">
                  <div className="text-[10px] text-slate-500 font-semibold">Employee LWF</div>
                  <div className="font-bold text-slate-900 mt-0.5">{formatINR(kpiSummary.statutory.empLwf)}</div>
                </div>
                <div className="p-2 rounded-lg bg-slate-50 border border-slate-100">
                  <div className="text-[10px] text-slate-500 font-semibold">Employer LWF</div>
                  <div className="font-bold text-indigo-900 mt-0.5">{formatINR(kpiSummary.statutory.erLwf)}</div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Content Table Area */}
        <div className="bg-white rounded-xl shadow-xs border border-slate-300 overflow-hidden">
          {loading ? (
            <div className="flex justify-center items-center h-56">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
            </div>
          ) : wageSheetRows.length === 0 ? (
            <div className="text-center py-16 bg-slate-50 space-y-3">
              <FileSpreadsheet className="w-12 h-12 mx-auto text-slate-300" />
              <p className="text-sm font-semibold text-slate-700">
                No saved attendance records found for <strong className="text-blue-600">{selectedCompanyObj?.name || "selected company"}</strong>.
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                When attendance is saved for this company and month in the <strong>Attendance Sheet</strong> section, the Wage Sheet will automatically be populated here.
              </p>
            </div>
          ) : (
            <>
              {/* Mobile Summary Cards */}
              <div className="md:hidden divide-y divide-slate-200">
                {displayedRows.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500 space-y-2">
                    <p>No wage sheet records match the "{statusFilter}" filter.</p>
                    <button
                      type="button"
                      onClick={() => setStatusFilter("all")}
                      className="px-3 py-1.5 rounded-md bg-blue-600 text-white text-xs font-semibold cursor-pointer"
                    >
                      Show All Records
                    </button>
                  </div>
                ) : (
                displayedRows.map((r) => {
                  const isApproved = approvedIds.has(r.id);
                  return (
                    <div key={r.id} className="p-3.5 space-y-2.5 bg-white">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-mono font-semibold text-slate-500">
                              #{r.sr_no} &bull; {r.emp_code}
                            </span>
                            {isApproved ? (
                              <span className="inline-block px-2 py-0.5 text-[10px] font-semibold bg-emerald-100 text-emerald-800 rounded border border-emerald-200">
                                Approved
                              </span>
                            ) : (
                              <span className="inline-block px-2 py-0.5 text-[10px] font-semibold bg-amber-100 text-amber-700 rounded border border-amber-200">
                                Pending
                              </span>
                            )}
                          </div>
                          <h3 className="text-sm font-bold text-slate-900 mt-1 truncate">
                            {r.emp_name}
                          </h3>
                          <p className="text-[11px] text-slate-500 truncate">
                            {[r.department, r.designation, r.category].filter(Boolean).join(" • ") || "—"}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                            Net Salary
                          </div>
                          <div className="text-sm font-bold text-emerald-900">
                            ₹{r.net_salary}
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-4 gap-1.5 bg-slate-50 rounded-lg p-2 border border-slate-100 text-center">
                        <div>
                          <div className="text-[10px] text-slate-400">Paid Days</div>
                          <div className="text-xs font-semibold text-blue-800">{r.total_paid_days}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-400">Gross</div>
                          <div className="text-xs font-semibold text-emerald-700">₹{r.gross_earning.toFixed(0)}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-400">Ded</div>
                          <div className="text-xs font-semibold text-red-700">₹{r.total_deduction}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-400">Bill CTC</div>
                          <div className="text-xs font-semibold text-purple-900">₹{Number(r.billing_ctc).toFixed(0)}</div>
                        </div>
                      </div>

                      {!isApproved && (
                        <button
                          onClick={() => handleApprove(r.id)}
                          className="w-full px-3 py-1.5 text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white rounded-md transition-colors cursor-pointer"
                        >
                          Approve
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          setExpandedWageCards((prev) => ({ ...prev, [r.id]: !prev[r.id] }))
                        }
                        className="w-full flex items-center justify-between px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
                      >
                        <span>
                          {expandedWageCards[r.id]
                            ? "Hide Salary, Deductions & Billing Details"
                            : `View All Components (${activeTemplateCols.length})`}
                        </span>
                        {expandedWageCards[r.id] ? (
                          <ChevronUp className="w-4 h-4 text-slate-500" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-slate-500" />
                        )}
                      </button>

                      {expandedWageCards[r.id] && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                          {activeTemplateCols.map((col) => {
                            const spec = getColSpec(col);
                            return (
                              <div
                                key={`${r.id}_m_${col.id}`}
                                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md bg-slate-50/80 border border-slate-100 text-xs"
                              >
                                <span className="text-slate-500 truncate">
                                  {resolveTemplateHeaderLabel(col, selectedCompanyObj, wageFormulas)}
                                </span>
                                <span className="font-semibold text-slate-800 shrink-0">
                                  {spec.render(r)}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })
                )}
                <div className="p-3.5 bg-slate-100 border-t-2 border-slate-300 flex items-center justify-between text-xs font-bold">
                  <span className="text-slate-600 uppercase">Total ({wageSheetRows.length})</span>
                  <div className="text-right space-x-3">
                    <span className="text-emerald-800">Net: ₹{totals.net_salary}</span>
                    <span className="text-purple-950">CTC: ₹{totals.billing_ctc.toFixed(2)}</span>
                  </div>
                </div>
              </div>

              {/* Desktop / Tablet Full Table (Driven by Company Wage Sheet Template) */}
              <div className="hidden md:block overflow-x-auto max-h-[72vh] [scrollbar-width:thin]">
                <table className="w-full text-left text-xs whitespace-nowrap border-collapse">
                  <thead className="bg-[#eef1f6] text-slate-800 font-bold sticky top-0 z-20 shadow-2xs">
                    {/* Group Header Row */}
                    <tr className="border-b border-slate-300 text-[11px] uppercase tracking-wider text-center">
                      <th colSpan={1} className="py-2 px-3 border-r border-slate-300 bg-indigo-100/70 text-indigo-900">
                        ACTION
                      </th>
                      {templateGroupSpans.map((span, idx) => (
                        <th
                          key={`${span.group}_${idx}`}
                          colSpan={span.count}
                          style={{
                            backgroundColor: `${span.color}20`,
                            color: span.color,
                          }}
                          className="py-2 px-3 border-r border-slate-300"
                        >
                          {span.group}
                        </th>
                      ))}
                    </tr>
                    {/* Specific Columns Header Row */}
                    <tr className="border-b border-slate-300 text-[10px] uppercase tracking-wider divide-x divide-slate-300">
                      <th className="py-2.5 px-3 text-center min-w-[90px] bg-indigo-50/50">Approve</th>
                      {activeTemplateCols.map((col) => {
                        const colColor = getColColor(col);
                        const spec = getColSpec(col);
                        return (
                          <th
                            key={col.id}
                            style={{ backgroundColor: `${colColor}12` }}
                            className={`py-2.5 px-3 min-w-[85px] ${spec.align === "right"
                              ? "text-right"
                              : spec.align === "center"
                                ? "text-center"
                                : "text-left"
                              }`}
                          >
                            {resolveTemplateHeaderLabel(col, selectedCompanyObj, wageFormulas)}
                          </th>
                        );
                      })}
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-slate-200 bg-white">
                    {displayedRows.length === 0 ? (
                      <tr>
                        <td colSpan={activeTemplateCols.length + 1} className="py-10 text-center text-xs text-slate-500">
                          <div className="space-y-2">
                            <p>No wage sheet records match the "{statusFilter}" filter.</p>
                            <button
                              type="button"
                              onClick={() => setStatusFilter("all")}
                              className="px-3 py-1.5 rounded-md bg-blue-600 text-white text-xs font-semibold cursor-pointer"
                            >
                              Show All Records
                            </button>
                          </div>
                        </td>
                      </tr>
                    ) : (
                    displayedRows.map((r) => {
                      const isApproved = approvedIds.has(r.id);
                      return (
                        <tr key={r.id} className="hover:bg-slate-50 transition-colors divide-x divide-slate-100">
                          <td className="py-2 px-2 text-center bg-indigo-50/20">
                            {isApproved ? (
                              <span className="inline-block px-2 py-0.5 text-[10px] font-semibold bg-emerald-100 text-emerald-800 rounded border border-emerald-200">
                                Approved
                              </span>
                            ) : (
                              <button
                                onClick={() => handleApprove(r.id)}
                                className="px-2 py-0.5 text-[10px] font-semibold bg-indigo-600 hover:bg-indigo-700 text-white rounded transition-colors cursor-pointer"
                              >
                                Approve
                              </button>
                            )}
                          </td>
                          {activeTemplateCols.map((col) => {
                            const spec = getColSpec(col);
                            return (
                              <td
                                key={`${r.id}_${col.id}`}
                                className={`py-2 px-3 text-slate-700 ${spec.align === "right"
                                  ? "text-right"
                                  : spec.align === "center"
                                    ? "text-center"
                                    : "text-left"
                                  }`}
                              >
                                {spec.render(r)}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })
                    )}
                  </tbody>

                  {/* Footer Totals Row */}
                  <tfoot className="bg-slate-100 font-bold text-slate-900 border-t-2 border-slate-300 divide-x divide-slate-300">
                    <tr>
                      <td className="py-3 px-2 text-center text-[10px] text-indigo-800 bg-indigo-50">
                        {approvedIds.size}/{wageSheetRows.length}
                      </td>
                      {activeTemplateCols.map((col, idx) => {
                        const spec = getColSpec(col);
                        const val = spec.total ? spec.total(totals) : idx === 0 ? `TOTAL (${wageSheetRows.length})` : "";
                        return (
                          <td
                            key={`tot_${col.id}`}
                            className={`py-3 px-3 ${spec.align === "right"
                              ? "text-right"
                              : spec.align === "center"
                                ? "text-center"
                                : "text-left"
                              }`}
                          >
                            {val}
                          </td>
                        );
                      })}
                    </tr>
                  </tfoot>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
    </Base>
  );
}
