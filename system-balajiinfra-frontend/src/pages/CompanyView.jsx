import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import Base from "../components/Base";
import TableView from "../components/TableView";
import { MdEdit, MdDelete } from "react-icons/md";
import Swal from "sweetalert2";
import * as XLSX from "xlsx";
import {
  ArrowLeft,
  Building,
  Users,
  FileSpreadsheet,
  FileText,
  UserCheck,
  CalendarCheck,
  Search,
  Calculator,
  Plus,
  X,
  RotateCcw,
  Trash2,
  Save,
  Info,
  Sparkles,
  CheckCircle2,
  Sliders,
  Upload,
  Download,
  Printer,
  Receipt,
  ShieldCheck,
  CreditCard,
} from "lucide-react";
import RegisterEmployee from "../components/employee/RegisterEmployee";
import EmployeeStatutorySection from "../components/company/EmployeeStatutorySection";
import AttendanceTemplateBuilder from "../components/company/AttendanceTemplateBuilder";
import WageSheetTemplateBuilder from "../components/company/WageSheetTemplateBuilder";
import ComplianceTemplateBuilder from "../components/company/ComplianceTemplateBuilder";
import BillingConfigSection from "../components/company/BillingConfigSection";
import PayrollConfigSection from "../components/company/PayrollConfigSection";
import ResponsiveTabNav from "../components/common/ResponsiveTabNav";
import { parseEmployeesFromExcelFile } from "../utils/employeeExcelImport";
import { printForm } from "../utils/printForm";
import { exportEmployeesMasterRbuExcel } from "../utils/employeeExcelExport";
import {
  getDefaultSalarySlipTemplate,
  mergeSalarySlipTemplate,
} from "../utils/salarySlipTemplate";
import {
  DEFAULT_WAGESHEET_HEADINGS,
  getColColor,
} from "../utils/wageSheetTemplateDefaults";
import {
  DEFAULT_ATTENDANCE_HEADINGS,
  getAttColColor,
} from "../utils/attendanceTemplateDefaults";

const SECTIONS = [
  { key: "employees", label: "Employees", icon: Users },
  { key: "attendance_template", label: "Attendance Template", icon: CalendarCheck },
  { key: "wage_sheet_template", label: "Wage Sheet Template", icon: FileSpreadsheet },
  { key: "employee_statutory_formula", label: "Employee Statutory Formula", icon: Sliders },
  { key: "compliance_template", label: "Compliance Template", icon: ShieldCheck },
  { key: "billing_config", label: "Billing Configuration", icon: Receipt },
  { key: "payroll_config", label: "Payroll Configuration", icon: CreditCard },
  { key: "salary_slip_template", label: "Salary Slip Template", icon: Receipt },
];

export default function CompanyView() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const BASE_API = import.meta.env.VITE_BASE_API_URL ?? "http://127.0.0.1:8000";
  const token = useMemo(
    () =>
      localStorage.getItem("access") ||
      localStorage.getItem("access_token") ||
      localStorage.getItem("token") ||
      "",
    []
  );

  const [company, setCompany] = useState(null);
  const [loadingCompany, setLoadingCompany] = useState(true);
  const [activeSection, setActiveSection] = useState(
    () => searchParams.get("section") || "employees"
  );

  useEffect(() => {
    const sec = searchParams.get("section");
    if (sec && SECTIONS.some((s) => s.key === sec)) {
      setActiveSection(sec);
    }
  }, [searchParams]);

  // Employees state
  const [employees, setEmployees] = useState([]);
  const [loadingEmployees, setLoadingEmployees] = useState(false);
  const [empSearch, setEmpSearch] = useState("");
  const [empPage, setEmpPage] = useState(1);
  const [empPageSize, setEmpPageSize] = useState(10);
  const [showRegister, setShowRegister] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState(null);
  const [importing, setImporting] = useState(false);
  const [deletingAll, setDeletingAll] = useState(false);

  // Wage Sheet Template state
  const [templateHeadings, setTemplateHeadings] = useState(DEFAULT_WAGESHEET_HEADINGS);
  const [newHeading, setNewHeading] = useState("");
  const [newHeadingGroup, setNewHeadingGroup] = useState("");
  const [newHeadingColor, setNewHeadingColor] = useState("#2563eb");
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [draggedColIdx, setDraggedColIdx] = useState(null);
  const [dragOverColIdx, setDragOverColIdx] = useState(null);

  // Attendance Template state
  const [attTemplateHeadings, setAttTemplateHeadings] = useState(DEFAULT_ATTENDANCE_HEADINGS);
  const [newAttHeading, setNewAttHeading] = useState("");
  const [newAttHeadingGroup, setNewAttHeadingGroup] = useState("");
  const [newAttHeadingColor, setNewAttHeadingColor] = useState("#2563eb");
  const [savingAttTemplate, setSavingAttTemplate] = useState(false);
  const [attDraggedColIdx, setAttDraggedColIdx] = useState(null);
  const [attDragOverColIdx, setAttDragOverColIdx] = useState(null);

  // Salary Slip Template state
  const [slipTemplate, setSlipTemplate] = useState(() => getDefaultSalarySlipTemplate(null));
  const [savingSlipTemplate, setSavingSlipTemplate] = useState(false);

  const authHeaders = useMemo(
    () => ({
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    }),
    [token]
  );

  // Fetch company details
  useEffect(() => {
    const fetchCompany = async () => {
      setLoadingCompany(true);
      try {
        const res = await fetch(`${BASE_API.replace(/\/$/, "")}/payroll/companies/${id}/`, {
          headers: authHeaders,
        });
        if (res.ok) {
          const data = await res.json();
          setCompany(data);
          setSlipTemplate(mergeSalarySlipTemplate(data));
          const rawTpl = data.wagesheet_template;
          const isOldPlaceholder =
            Array.isArray(rawTpl) &&
            rawTpl.length === 15 &&
            rawTpl[0]?.id === "h_sno";
          setTemplateHeadings(
            Array.isArray(rawTpl) && rawTpl.length > 0 && !isOldPlaceholder
              ? rawTpl
              : DEFAULT_WAGESHEET_HEADINGS
          );
          const rawAttTpl = data.attendance_template;
          setAttTemplateHeadings(
            Array.isArray(rawAttTpl) && rawAttTpl.length > 0
              ? rawAttTpl
              : DEFAULT_ATTENDANCE_HEADINGS
          );
        }
      } catch (err) {
        console.error("Failed to fetch company:", err);
      } finally {
        setLoadingCompany(false);
      }
    };
    if (id) fetchCompany();
  }, [id, BASE_API, authHeaders]);

  // Fetch active employees for this company
  const fetchCompanyEmployees = useCallback(async () => {
    if (!id) return;
    setLoadingEmployees(true);
    try {
      const res = await fetch(
        `${BASE_API.replace(/\/$/, "")}/payroll/employee-details/?company=${id}&page_size=1000`,
        { headers: authHeaders }
      );
      if (res.ok) {
        const data = await res.json();
        setEmployees(Array.isArray(data.results) ? data.results : Array.isArray(data) ? data : []);
      } else {
        setEmployees([]);
      }
    } catch (err) {
      console.error("Failed to fetch company employees:", err);
      setEmployees([]);
    } finally {
      setLoadingEmployees(false);
    }
  }, [id, BASE_API, authHeaders]);

  useEffect(() => {
    if (activeSection === "employees") {
      fetchCompanyEmployees();
    }
  }, [activeSection, fetchCompanyEmployees]);

  const handleDeleteAllEmployees = async () => {
    const totalRecords = employees.length;
    if (totalRecords === 0) {
      Swal.fire({
        icon: "info",
        title: "No Records",
        text: "There are no employee records to delete for this company.",
      });
      return;
    }

    const result = await Swal.fire({
      title: "Delete All Records?",
      text: `Are you sure you want to delete all ${totalRecords} employee record(s) for ${company?.name || "this company"}?`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#dc2626",
      cancelButtonColor: "#64748b",
      confirmButtonText: "Yes, delete all records",
      cancelButtonText: "Cancel",
    });

    if (!result.isConfirmed) return;

    try {
      setDeletingAll(true);
      const res = await fetch(
        `${BASE_API.replace(/\/$/, "")}/payroll/employee-details/delete-all/`,
        {
          method: "POST",
          headers: authHeaders,
          body: JSON.stringify({ company: Number(id) }),
        }
      );

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.detail || `Delete failed with status ${res.status}`);
      }

      const resData = await res.json();
      Swal.fire({
        icon: "success",
        title: "Deleted!",
        text: resData.detail || "All employee records for this company have been deleted.",
        timer: 1500,
        showConfirmButton: false,
      });

      fetchCompanyEmployees();
    } catch (err) {
      Swal.fire("Delete Failed", err.message || "Failed to delete employee records.", "error");
    } finally {
      setDeletingAll(false);
    }
  };

  const handleDownloadTemplate = () => {
    const headers = [
      "BALAJI EMP Code",
      "NAME",
      "FATHER NAME",
      "SEX",
      "ADD.",
      "DOB",
      "DOJ",
      "ADHAR NO.",
      "BANK NAME",
      "A/C NO.",
      "IFSC CODE.",
      "UAN No.",
      "ESIC NO",
      "MOBILE NO",
      "NOMINEE NAME",
      "Department",
      "Designation",
      "CATEGORY",
      "Company",
      "Basic",
      "HRA",
      "CCA / Site Allowance",
      "Attendance Bonus",
      "BONUS",
      "Leave Encashment",
      "Gross Salary",
      "PF",
      "Transport",
      "Calculation Days",
    ];

    const sampleRow = [
      "B001",
      "Rahul Kumar Sharma",
      "Shri Ram Sharma",
      "Male",
      "Plot No. 12, Industrial Area, Surat, Gujarat",
      "1995-05-15",
      "2023-01-01",
      "123456789012",
      "State Bank of India",
      "12345678901",
      "SBIN0001234",
      "101234567890",
      "3123456789",
      "9876543210",
      "Sunita Sharma",
      "Production",
      "Operator",
      "Skilled",
      company?.name || "Company",
      15000,
      750,
      0,
      0,
      1249.5,
      750,
      17749.5,
      1950,
      1500,
      27,
    ];

    const ws = XLSX.utils.aoa_to_sheet([headers, sampleRow]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Employees_Template");
    XLSX.writeFile(wb, "Employee_Import_Template.xlsx");
  };

  const handleDownloadEmployees = async () => {
    const list = filteredEmployees.length > 0 ? filteredEmployees : employees;
    if (!list.length) return;
    const safeName = (company?.name || "Company").replace(/[^a-zA-Z0-9_-]+/g, "_");
    await exportEmployeesMasterRbuExcel(
      list,
      company ? [company] : [],
      `${safeName}_Employees_Master_Report.xlsx`
    );
  };

  const handleExcelUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    setImporting(true);
    try {
      const { empty, employees: parsedEmployees } = await parseEmployeesFromExcelFile(
        file,
        Number(id)
      );
      if (empty) {
        Swal.fire({
          icon: "warning",
          title: "Empty File",
          text: "The selected Excel file has no employee data rows.",
        });
        return;
      }
      if (!parsedEmployees.length) {
        Swal.fire({
          icon: "warning",
          title: "No Valid Records",
          text: "Could not find valid employee records in the Excel file.",
        });
        return;
      }

      const res = await fetch(
        `${BASE_API.replace(/\/$/, "")}/payroll/employee-details/bulk-import/`,
        {
          method: "POST",
          headers: authHeaders,
          body: JSON.stringify({ employees: parsedEmployees }),
        }
      );
      const resData = await res.json();
      if (!res.ok) {
        throw new Error(resData.detail || "Failed to import employees");
      }

      const totalProcessed = (resData.created ?? 0) + (resData.updated ?? 0);
      Swal.fire({
        icon: totalProcessed > 0 ? "success" : "info",
        title: totalProcessed > 0 ? "Import Complete!" : "No Records Processed",
        text: `Processed ${totalProcessed} employee(s) for ${company?.name || "this company"}.`,
        timer: 2000,
        showConfirmButton: false,
      });
      fetchCompanyEmployees();
    } catch (err) {
      Swal.fire("Import Error", err.message || "Failed to import Excel file", "error");
    } finally {
      setImporting(false);
    }
  };

  const handleDeleteEmployee = useCallback(
    async (empId) => {
      try {
        const result = await Swal.fire({
          title: "Delete Employee?",
          text: "This will remove the employee from the active list while keeping past records intact.",
          icon: "warning",
          showCancelButton: true,
          confirmButtonColor: "#dc2626",
          cancelButtonColor: "#64748b",
          confirmButtonText: "Delete",
        });
        if (!result.isConfirmed) return;

        const res = await fetch(
          `${BASE_API.replace(/\/$/, "")}/payroll/employee-details/${empId}/`,
          {
            method: "DELETE",
            headers: authHeaders,
          }
        );
        if (!res.ok) throw new Error("Failed to delete employee");

        Swal.fire({
          icon: "success",
          title: "Deleted",
          text: "Employee data deleted",
          timer: 1300,
          showConfirmButton: false,
        });
        fetchCompanyEmployees();
      } catch (err) {
        Swal.fire("Delete Failed", err.message || "Could not delete employee", "error");
      }
    },
    [BASE_API, authHeaders, fetchCompanyEmployees]
  );

  const filteredEmployees = useMemo(() => {
    const q = empSearch.trim().toLowerCase();
    if (!q) return employees;
    return employees.filter(
      (e) =>
        (e.name || "").toLowerCase().includes(q) ||
        (e.balaji_emp_code || "").toLowerCase().includes(q) ||
        (e.hrms_id || "").toLowerCase().includes(q) ||
        (e.department || "").toLowerCase().includes(q) ||
        (e.designation || "").toLowerCase().includes(q) ||
        (e.mobile_no || "").includes(q) ||
        (e.adhar_no || "").includes(q) ||
        (e.pan_number || "").toLowerCase().includes(q)
    );
  }, [employees, empSearch]);

  useEffect(() => {
    setEmpPage(1);
  }, [empSearch, employees.length, empPageSize]);

  const totalEmpPages = Math.max(1, Math.ceil(filteredEmployees.length / empPageSize));
  const paginatedEmployees = useMemo(() => {
    const start = (empPage - 1) * empPageSize;
    return filteredEmployees.slice(start, start + empPageSize);
  }, [filteredEmployees, empPage, empPageSize]);

  const employeeColumns = useMemo(
    () => [
      { key: "sr", label: "Sr.No", render: (_, idx) => (empPage - 1) * empPageSize + (idx + 1) },
      { key: "balaji_emp_code", label: "Employee Code", render: (r) => r.balaji_emp_code || "-" },
      { key: "hrms_id", label: "HRMS ID", render: (r) => r.hrms_id || "-" },
      {
        key: "first_name",
        label: "First Name",
        render: (r) => {
          if (!r.name) return "-";
          const parts = r.name.split(" ").filter(Boolean);
          return parts[0] || "-";
        },
      },
      {
        key: "middle_name",
        label: "Middle Name",
        render: (r) => {
          if (r.name) {
            const parts = r.name.split(" ").filter(Boolean);
            if (parts.length >= 3) return parts.slice(1, -1).join(" ");
          }
          return r.father_or_husband_name || "-";
        },
      },
      {
        key: "last_name",
        label: "Last Name",
        render: (r) => {
          if (!r.name) return "-";
          const parts = r.name.split(" ").filter(Boolean);
          return parts.length >= 2 ? parts[parts.length - 1] : "-";
        },
      },
      { key: "mobile_no", label: "Mobile Number", render: (r) => r.mobile_no || "-" },
      { key: "adhar_no", label: "Adhar Card Number", render: (r) => r.adhar_no || "-" },
      { key: "pan_number", label: "PAN Number", render: (r) => r.pan_number || "-" },
      { key: "dob", label: "Date Of Birth", render: (r) => r.dob || "-" },
      { key: "doj", label: "Date Of Join", render: (r) => r.doj || "-" },
      { key: "bank_name", label: "Bank Name", render: (r) => r.bank_name || "-" },
      { key: "account_no", label: "Account Number", render: (r) => r.account_no || "-" },
      { key: "ifsc_code", label: "IFSC Code", render: (r) => r.ifsc_code || "-" },
      { key: "uan_no", label: "UAN Number", render: (r) => r.uan_no || "-" },
      { key: "esic_no", label: "ESIC Number", render: (r) => r.esic_no || "-" },
      { key: "department", label: "Department", render: (r) => r.department || "-" },
      { key: "designation", label: "Designation", render: (r) => r.designation || "-" },
      { key: "category", label: "Category", render: (r) => r.category || "-" },
    ],
    [empPage, empPageSize, company?.name]
  );

  const employeeActionsRenderer = useCallback(
    (row) => (
      <>
        <button
          onClick={() => printForm(row, BASE_API)}
          className="px-2 py-1 bg-blue-100 hover:bg-blue-200 text-blue-700 rounded transition-colors cursor-pointer"
          title="Print Enrolment Form (Aadhaar Format)"
        >
          <Printer className="w-4 h-4" />
        </button>

        <button
          onClick={() => {
            setEditingEmployee(row);
            setShowRegister(true);
          }}
          className="px-2 py-1 bg-yellow-200 text-yellow-800 rounded hover:bg-yellow-300 transition-colors cursor-pointer"
          title="Edit"
        >
          <MdEdit />
        </button>

        <button
          onClick={() => handleDeleteEmployee(row.id)}
          className="px-2 py-1 bg-red-200 text-red-800 rounded hover:bg-red-300 transition-colors cursor-pointer"
          title="Delete"
        >
          <MdDelete />
        </button>
      </>
    ),
    [BASE_API, handleDeleteEmployee]
  );

  // ── Wage Sheet Template Handlers ───────────────────────────────────────────
  const handleAddHeading = () => {
    const trimmed = newHeading.trim();
    if (!trimmed) return;
    setTemplateHeadings((prev) => [
      ...prev,
      {
        id: `h_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        label: trimmed,
        group: newHeadingGroup.trim() || "Custom",
        color: newHeadingColor || "#2563eb",
      },
    ]);
    setNewHeading("");
  };

  const handleUpdateHeadingLabel = (headingId, value) => {
    setTemplateHeadings((prev) =>
      prev.map((h) => (h.id === headingId ? { ...h, label: value } : h))
    );
  };

  const handleUpdateHeadingGroup = (headingId, group) => {
    setTemplateHeadings((prev) =>
      prev.map((h) => (h.id === headingId ? { ...h, group } : h))
    );
  };

  const handleUpdateHeadingColor = (headingId, color) => {
    setTemplateHeadings((prev) =>
      prev.map((h) => (h.id === headingId ? { ...h, color } : h))
    );
  };

  const handleRemoveHeading = (headingId) => {
    setTemplateHeadings((prev) => prev.filter((h) => h.id !== headingId));
  };

  const handleColDragStart = (e, idx) => {
    setDraggedColIdx(idx);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", String(idx));
  };

  const handleColDragOver = (e, idx) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (dragOverColIdx !== idx) {
      setDragOverColIdx(idx);
    }
  };
  

  const handleColDrop = (e, targetIdx) => {
    e.preventDefault();
    const sourceIdx =
      draggedColIdx !== null ? draggedColIdx : parseInt(e.dataTransfer.getData("text/plain"), 10);
    if (!isNaN(sourceIdx) && sourceIdx !== targetIdx) {
      setTemplateHeadings((prev) => {
        const list = [...prev];
        const [moved] = list.splice(sourceIdx, 1);
        list.splice(targetIdx, 0, moved);
        return list;
      });
    }
    setDraggedColIdx(null);
    setDragOverColIdx(null);
  };

  const handleColDragEnd = () => {
    setDraggedColIdx(null);
    setDragOverColIdx(null);
  };

  const handleSaveTemplate = async () => {
    if (!id) return;
    setSavingTemplate(true);
    try {
      const res = await fetch(`${BASE_API.replace(/\/$/, "")}/payroll/companies/${id}/`, {
        method: "PATCH",
        headers: authHeaders,
        body: JSON.stringify({ wagesheet_template: templateHeadings }),
      });
      if (!res.ok) throw new Error("Failed to save wage sheet template");
      const updated = await res.json();
      setCompany(updated);
      Swal.fire({
        icon: "success",
        title: "Template Saved",
        text: "Wage sheet template headings updated for this company.",
        timer: 1500,
        showConfirmButton: false,
      });
    } catch (err) {
      Swal.fire("Error", err.message || "Failed to save template", "error");
    } finally {
      setSavingTemplate(false);
    }
  };

  // ── Attendance Template Handlers ───────────────────────────────────────────
  const handleAddAttHeading = () => {
    const trimmed = newAttHeading.trim();
    if (!trimmed) return;
    setAttTemplateHeadings((prev) => [
      ...prev,
      {
        id: `att_h_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        label: trimmed,
        group: newAttHeadingGroup.trim() || "Custom",
        color: newAttHeadingColor || "#2563eb",
      },
    ]);
    setNewAttHeading("");
  };

  const handleUpdateAttHeadingLabel = (headingId, value) => {
    setAttTemplateHeadings((prev) =>
      prev.map((h) => (h.id === headingId ? { ...h, label: value } : h))
    );
  };

  const handleUpdateAttHeadingGroup = (headingId, group) => {
    setAttTemplateHeadings((prev) =>
      prev.map((h) => (h.id === headingId ? { ...h, group } : h))
    );
  };

  const handleUpdateAttHeadingColor = (headingId, color) => {
    setAttTemplateHeadings((prev) =>
      prev.map((h) => (h.id === headingId ? { ...h, color } : h))
    );
  };

  const handleRemoveAttHeading = (headingId) => {
    setAttTemplateHeadings((prev) => prev.filter((h) => h.id !== headingId));
  };

  const handleAttColDragStart = (e, idx) => {
    setAttDraggedColIdx(idx);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", String(idx));
  };

  const handleAttColDragOver = (e, idx) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (attDragOverColIdx !== idx) {
      setAttDragOverColIdx(idx);
    }
  };

  const handleAttColDrop = (e, targetIdx) => {
    e.preventDefault();
    const sourceIdx =
      attDraggedColIdx !== null ? attDraggedColIdx : parseInt(e.dataTransfer.getData("text/plain"), 10);
    if (!isNaN(sourceIdx) && sourceIdx !== targetIdx) {
      setAttTemplateHeadings((prev) => {
        const list = [...prev];
        const [moved] = list.splice(sourceIdx, 1);
        list.splice(targetIdx, 0, moved);
        return list;
      });
    }
    setAttDraggedColIdx(null);
    setAttDragOverColIdx(null);
  };

  const handleAttColDragEnd = () => {
    setAttDraggedColIdx(null);
    setAttDragOverColIdx(null);
  };

  const handleSaveAttTemplate = async () => {
    if (!id) return;
    setSavingAttTemplate(true);
    try {
      const res = await fetch(`${BASE_API.replace(/\/$/, "")}/payroll/companies/${id}/`, {
        method: "PATCH",
        headers: authHeaders,
        body: JSON.stringify({ attendance_template: attTemplateHeadings }),
      });
      if (!res.ok) throw new Error("Failed to save attendance template");
      const updated = await res.json();
      setCompany(updated);
      Swal.fire({
        icon: "success",
        title: "Template Saved",
        text: "Attendance template headings updated for this company.",
        timer: 1500,
        showConfirmButton: false,
      });
    } catch (err) {
      Swal.fire("Error", err.message || "Failed to save attendance template", "error");
    } finally {
      setSavingAttTemplate(false);
    }
  };

  // ── Salary Slip Template Handlers ──────────────────────────────────────────
  const handleSaveSlipTemplate = async () => {
    if (!id) return;
    setSavingSlipTemplate(true);
    try {
      const nextFormulas = {
        ...(company?.formulas && typeof company.formulas === "object" ? company.formulas : {}),
        salary_slip_template: slipTemplate,
      };
      const res = await fetch(`${BASE_API.replace(/\/$/, "")}/payroll/companies/${id}/`, {
        method: "PATCH",
        headers: authHeaders,
        body: JSON.stringify({ formulas: nextFormulas }),
      });
      if (!res.ok) throw new Error("Failed to save salary slip template");
      const updated = await res.json();
      setCompany(updated);
      Swal.fire({
        icon: "success",
        title: "Salary Slip Template Saved",
        text: `Updated salary slip layout for ${updated.name}.`,
        timer: 1500,
        showConfirmButton: false,
      });
    } catch (err) {
      Swal.fire("Error", err.message || "Failed to save salary slip template", "error");
    } finally {
      setSavingSlipTemplate(false);
    }
  };

  if (showRegister) {
    return (
      <Base title={null}>
        <RegisterEmployee
          onBack={() => {
            setShowRegister(false);
            setEditingEmployee(null);
          }}
          onCancel={() => {
            setShowRegister(false);
            setEditingEmployee(null);
          }}
          onSuccess={() => {
            setShowRegister(false);
            setEditingEmployee(null);
            fetchCompanyEmployees();
          }}
          baseApi={BASE_API}
          token={token}
          initialData={
            editingEmployee
              ? { ...editingEmployee, company: editingEmployee.company || Number(id) }
              : { company: Number(id) }
          }
          hideBreadcrumb={true}
        />
      </Base>
    );
  }

  return (
    <Base title={null}>
      <div className="space-y-4">
        {/* Top Bar: Back + Company Title + Section Selector */}
        <div className="bg-white p-3.5 sm:p-4 rounded-xl border border-slate-200 shadow-xs flex flex-col gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => navigate("/companies")}
              className="p-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors cursor-pointer shrink-0"
              title="Back to Companies"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <Building className="w-4 h-4 text-blue-600 shrink-0" />
                <h1 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                  {loadingCompany ? "Loading..." : company?.name || "Company"}
                </h1>
              </div>
              <p className="text-xs text-slate-500 truncate mt-0.5">
                {[company?.vendor, company?.gst, company?.address].filter(Boolean).join(" • ") ||
                  "Select an option to manage this company"}
              </p>
            </div>
          </div>

          {/* Top Section Selector — dropdown on mobile/small tablet, pill tabs on md+ */}
          <ResponsiveTabNav
            tabs={SECTIONS.map((sec) => ({ id: sec.key, label: sec.label, icon: sec.icon }))}
            activeTab={activeSection}
            onChange={setActiveSection}
            label="Company sections"
          />
        </div>

        {/* Section 1: Employees */}
        {activeSection === "employees" && (
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="p-3.5 sm:p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-slate-50/40">
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-bold text-slate-800 flex items-center gap-2">
                  <Users className="w-4 h-4 text-blue-600 shrink-0" />
                  <span>Employees ({filteredEmployees.length})</span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Active employees assigned to {company?.name || "this company"}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {/* Delete All Records Button */}
                <button
                  type="button"
                  onClick={handleDeleteAllEmployees}
                  disabled={loadingEmployees || deletingAll || employees.length === 0}
                  className="flex items-center gap-1.5 px-3 py-2 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded-md transition-colors font-medium text-xs border border-rose-200 shadow-2xs disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
                  title="Delete all employee records for this company"
                >
                  <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                  <span>{deletingAll ? "Deleting..." : "Delete All"}</span>
                </button>

                {/* Download Sample Template */}
                <button
                  type="button"
                  onClick={handleDownloadTemplate}
                  className="flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md transition-colors font-medium text-xs border border-slate-300 shadow-2xs cursor-pointer whitespace-nowrap"
                  title="Download Sample Employee Excel Template"
                >
                  <Download className="w-3.5 h-3.5 text-slate-600" />
                  <span>Template</span>
                </button>

                {/* Upload Excel Button */}
                <label className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-md cursor-pointer transition-colors font-medium text-xs shadow-2xs whitespace-nowrap">
                  <Upload className="w-4 h-4 text-emerald-100" />
                  <span>{importing ? "Importing..." : "Upload Excel"}</span>
                  <input
                    type="file"
                    accept=".xlsx, .xls, .csv, .xlsm"
                    onChange={handleExcelUpload}
                    disabled={importing}
                    className="hidden"
                  />
                </label>

                {/* Register Button */}
                <button
                  type="button"
                  onClick={() => {
                    setEditingEmployee(null);
                    setShowRegister(true);
                  }}
                  className="flex items-center gap-1 px-4 py-2 rounded-md bg-sky-600 text-white hover:bg-sky-700 transition-colors font-medium text-xs shadow-2xs cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>Register</span>
                </button>
              </div>
            </div>

            {/* Search Bar & Download Employees */}
            <div className="px-3.5 sm:px-4 py-2.5 border-b border-slate-100 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={empSearch}
                  onChange={(e) => setEmpSearch(e.target.value)}
                  placeholder="Search name, code, role..."
                  className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50/70 focus:bg-white border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
                />
              </div>

              <button
                type="button"
                onClick={handleDownloadEmployees}
                disabled={loadingEmployees || employees.length === 0}
                className="self-start sm:self-auto inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-lg text-xs font-semibold transition-colors shadow-2xs disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
                title="Download company employee data as Excel"
              >
                <Download className="w-3.5 h-3.5 text-emerald-600" />
                <span>Download Employees</span>
              </button>
            </div>

            <TableView
              columns={employeeColumns}
              rows={paginatedEmployees}
              loading={loadingEmployees}
              page={empPage}
              totalPages={totalEmpPages}
              pageSize={empPageSize}
              onPageSizeChange={(size) => {
                setEmpPageSize(size);
                setEmpPage(1);
              }}
              pageSizeOptions={[10, 20, 30, 50, 100]}
              onPageChange={(p) => {
                if (p >= 1 && p <= totalEmpPages) setEmpPage(p);
              }}
              actions={employeeActionsRenderer}
              emptyMessage="No active employees are currently assigned to this company."
            />
          </div>
        )}

        {/* Section 2: Wage Sheet Template */}
        {activeSection === "wage_sheet_template" && (
          <WageSheetTemplateBuilder
            companyId={id}
            companyName={company?.name || "Company"}
            columns={templateHeadings}
            setColumns={setTemplateHeadings}
            baseApi={BASE_API}
            token={token}
            onSaved={(savedCols) =>
              setCompany((prev) => (prev ? { ...prev, wagesheet_template: savedCols } : prev))
            }
          />
        )}

        {/* Section 2B: Attendance Template */}
        {activeSection === "attendance_template" && (
          <AttendanceTemplateBuilder
            companyId={id}
            companyName={company?.name || "Company"}
            columns={attTemplateHeadings}
            setColumns={setAttTemplateHeadings}
            baseApi={BASE_API}
            token={token}
            onSaved={(savedCols) =>
              setCompany((prev) => (prev ? { ...prev, attendance_template: savedCols } : prev))
            }
          />
        )}

        {/* Section 3: Formulaes (Matching MasterData Formulaes & Percentage Configuration) */}
        {activeSection === "formulaes" && (
          <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
            {/* Header & Module Selector */}
            <div className="p-3 sm:p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-base font-bold text-slate-800">
                  Formulaes &amp; Percentage Configuration
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Select a module below to inspect and customize calculation percentages.
                </p>
              </div>

              {/* Module Selector Tabs */}
              <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg border border-slate-200 overflow-x-auto flex-nowrap w-full lg:w-auto max-w-full no-scrollbar">
                {Object.values(FORMULA_MODULES).map((mod) => {
                  const Icon = moduleIcons[mod.id] || Sliders;
                  const isActive = activeModuleKey === mod.id;
                  return (
                    <button
                      key={mod.id}
                      type="button"
                      onClick={() => setActiveModuleKey(mod.id)}
                      className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11.5px] font-medium transition-all cursor-pointer whitespace-nowrap shrink-0 ${isActive
                        ? "bg-white text-blue-600 shadow-xs font-bold"
                        : "text-slate-600 hover:text-slate-900 hover:bg-white/60"
                        }`}
                    >
                      <Icon className={`w-3 h-3 ${isActive ? "text-blue-600" : "text-slate-400"}`} />
                      <span>{mod.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Module Sub-Header */}
            <div className="px-3 sm:px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-start sm:items-center gap-2 text-xs text-slate-600">
                <Info className="w-4 h-4 text-blue-600 flex-shrink-0 mt-0.5 sm:mt-0" />
                <span>
                  <strong>{activeModule.name}:</strong> {activeModule.description}
                </span>
              </div>
              <button
                type="button"
                onClick={handleResetFormulas}
                className="self-start sm:self-auto inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-rose-600 bg-white border border-slate-200 rounded-md transition cursor-pointer shrink-0"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset Defaults</span>
              </button>
            </div>

            {/* Formula Input Grid */}
            <div className="p-3 sm:p-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
                {activeModule.formulas.map((item) => {
                  const val = currentValues[item.key] ?? item.defaultValue;
                  const isModified = parseFloat(val) !== item.defaultValue;

                  return (
                    <div
                      key={item.key}
                      className={`p-4 rounded-lg border transition-all ${isModified
                        ? "bg-blue-50/20 border-blue-200 shadow-2xs"
                        : "bg-white border-slate-200 hover:border-slate-300"
                        }`}
                    >
                      <div className="flex items-start justify-between gap-2 mb-1">
                        <div>
                          <h4 className="text-sm font-bold text-slate-800">{item.name}</h4>
                          <span className="text-[11px] font-medium text-slate-400 block mt-0.5">
                            Base: {item.baseField}
                          </span>
                        </div>
                        {isModified && (
                          <span className="text-[10px] font-bold text-blue-700 bg-blue-100 px-2 py-0.5 rounded-full">
                            Custom
                          </span>
                        )}
                      </div>

                      <p className="text-xs text-slate-500 mb-2.5 line-clamp-2">{item.description}</p>

                      {/* Mathematical formula badge */}
                      <div className="text-[11px] font-mono text-slate-600 bg-slate-50 px-2.5 py-1 rounded border border-slate-200 mb-3 truncate">
                        {item.formulaDesc}
                      </div>

                      {/* Percentage Input */}
                      <div className="flex items-center gap-2">
                        <div className="relative flex-1">
                          <input
                            type="number"
                            step={item.step || 0.01}
                            min={item.min ?? 0}
                            max={item.max ?? 100}
                            value={val}
                            onChange={(e) => handleFormulaValueChange(item.key, e.target.value)}
                            className="w-full pl-3 pr-10 py-1.5 border border-slate-300 rounded-md text-sm font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-500 transition"
                          />
                          <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none text-xs font-bold text-slate-400">
                            {item.unit}
                          </div>
                        </div>

                        {isModified && (
                          <button
                            type="button"
                            onClick={() => handleFormulaValueChange(item.key, item.defaultValue)}
                            title={`Reset to ${item.defaultValue}${item.unit}`}
                            className="p-1.5 text-slate-400 hover:text-slate-600 bg-slate-100 rounded-md transition cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Live Preview Simulation Sandbox */}
              <div className="mt-6 pt-5 border-t border-slate-200">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-blue-600" />
                    <h3 className="text-sm font-bold text-slate-800">
                      Live Simulation Preview ({activeModule.name})
                    </h3>
                  </div>

                  <div className="flex items-center gap-2">
                    {activeModuleKey === "attendance" ? (
                      <>
                        <label className="text-xs text-slate-500 font-medium">
                          Sample Mandays:
                        </label>
                        <input
                          type="number"
                          min="1"
                          max="31"
                          value={sampleMandays}
                          onChange={(e) => setSampleMandays(e.target.value)}
                          className="w-20 px-2 py-1 border border-slate-300 rounded-md text-xs font-bold text-slate-800"
                        />
                      </>
                    ) : (
                      <>
                        <label className="text-xs text-slate-500 font-medium">
                          Sample Basic Salary (₹):
                        </label>
                        <input
                          type="number"
                          step="100"
                          min="1000"
                          value={sampleBasic}
                          onChange={(e) => setSampleBasic(e.target.value)}
                          className="w-28 px-2 py-1 border border-slate-300 rounded-md text-xs font-bold text-slate-800"
                        />
                      </>
                    )}
                  </div>
                </div>

                {/* Simulation Outputs */}
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                  {livePreview.map((item, idx) => (
                    <div
                      key={idx}
                      className="p-3 bg-slate-50 rounded-lg border border-slate-200"
                    >
                      <span className="text-[11px] font-medium text-slate-500 block truncate">
                        {item.label}
                      </span>
                      <span className="text-base font-bold text-slate-800 mt-0.5 block">
                        {item.val}
                      </span>
                      <span className="text-[10px] text-slate-400 block mt-0.5 truncate">
                        {item.note}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Bottom Footer Actions */}
              <div className="mt-6 pt-4 border-t border-slate-200 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                <div className="text-xs text-slate-500">
                  {lastSavedTime ? (
                    <span className="text-emerald-600 font-semibold flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Saved at {lastSavedTime}
                    </span>
                  ) : (
                    <span>
                      Formulas directly control Wage Sheet, Compliances, and Attendance.
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2 sm:gap-3">
                  <button
                    type="button"
                    onClick={handleSaveFormulas}
                    disabled={savingFormulas}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold transition shadow-xs cursor-pointer disabled:opacity-60"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{savingFormulas ? "Saving..." : "Save Formulas"}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Section 4: Salary Slip Template */}
        {activeSection === "salary_slip_template" && (
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-4 sm:p-5 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-indigo-50 border border-indigo-100 flex items-center justify-center shrink-0">
                  <Receipt className="w-4 h-4 text-indigo-600" />
                </div>
                <div>
                  <h2 className="text-sm sm:text-base font-bold text-slate-900">Salary Slip Template</h2>
                  <p className="text-xs text-slate-400">
                    Customize the salary slip header, fields, labels, and signatures for {company?.name || "this company"}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setSlipTemplate(getDefaultSalarySlipTemplate(company))}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
                <button
                  type="button"
                  onClick={handleSaveSlipTemplate}
                  disabled={savingSlipTemplate}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer disabled:opacity-50 shadow-2xs"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savingSlipTemplate ? "Saving..." : "Save Template"}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
              {/* Left: Customization Controls */}
              <div className="xl:col-span-5 space-y-4">
                <div className="p-3.5 rounded-xl bg-slate-50/70 border border-slate-200 space-y-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Header &amp; Branding
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Slip Title
                      </label>
                      <input
                        type="text"
                        value={slipTemplate.slipTitle}
                        onChange={(e) =>
                          setSlipTemplate((p) => ({ ...p, slipTitle: e.target.value }))
                        }
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-800 outline-none focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Table Header Color
                      </label>
                      <label className="flex items-center gap-2 px-2.5 py-1 bg-white border border-slate-200 rounded-lg cursor-pointer">
                        <span
                          className="w-4 h-4 rounded-full ring-1 ring-black/10 shrink-0"
                          style={{ backgroundColor: slipTemplate.headerBgColor }}
                        />
                        <span className="text-xs font-mono text-slate-600">
                          {slipTemplate.headerBgColor}
                        </span>
                        <input
                          type="color"
                          value={slipTemplate.headerBgColor}
                          onChange={(e) =>
                            setSlipTemplate((p) => ({ ...p, headerBgColor: e.target.value }))
                          }
                          className="sr-only"
                        />
                      </label>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Company Display Name
                      </label>
                      <input
                        type="text"
                        value={slipTemplate.companyName}
                        onChange={(e) =>
                          setSlipTemplate((p) => ({ ...p, companyName: e.target.value }))
                        }
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-800 outline-none focus:border-blue-500"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Company Address
                      </label>
                      <input
                        type="text"
                        value={slipTemplate.companyAddress}
                        onChange={(e) =>
                          setSlipTemplate((p) => ({ ...p, companyAddress: e.target.value }))
                        }
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-800 outline-none focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Left Signature
                      </label>
                      <input
                        type="text"
                        value={slipTemplate.leftSignature}
                        onChange={(e) =>
                          setSlipTemplate((p) => ({ ...p, leftSignature: e.target.value }))
                        }
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-800 outline-none focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Right Signature
                      </label>
                      <input
                        type="text"
                        value={slipTemplate.rightSignature}
                        onChange={(e) =>
                          setSlipTemplate((p) => ({ ...p, rightSignature: e.target.value }))
                        }
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-800 outline-none focus:border-blue-500"
                      />
                    </div>
                  </div>
                </div>

                {/* Earnings & Deductions Field Labels */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3.5 rounded-xl bg-slate-50/70 border border-slate-200 space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                      Earnings Fields
                    </h3>
                    {slipTemplate.earningsFields.map((f, idx) => (
                      <div key={f.key} className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={f.enabled}
                          onChange={(e) =>
                            setSlipTemplate((p) => ({
                              ...p,
                              earningsFields: p.earningsFields.map((item, i) =>
                                i === idx ? { ...item, enabled: e.target.checked } : item
                              ),
                            }))
                          }
                          className="rounded border-slate-300 text-blue-600 cursor-pointer"
                        />
                        <input
                          type="text"
                          value={f.label}
                          onChange={(e) =>
                            setSlipTemplate((p) => ({
                              ...p,
                              earningsFields: p.earningsFields.map((item, i) =>
                                i === idx ? { ...item, label: e.target.value } : item
                              ),
                            }))
                          }
                          className="flex-1 px-2 py-1 bg-white border border-slate-200 rounded text-xs font-medium text-slate-700 outline-none focus:border-blue-500"
                        />
                      </div>
                    ))}
                  </div>

                  <div className="p-3.5 rounded-xl bg-slate-50/70 border border-slate-200 space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-rose-700">
                      Deduction Fields
                    </h3>
                    {slipTemplate.deductionFields.map((f, idx) => (
                      <div key={f.key} className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={f.enabled}
                          onChange={(e) =>
                            setSlipTemplate((p) => ({
                              ...p,
                              deductionFields: p.deductionFields.map((item, i) =>
                                i === idx ? { ...item, enabled: e.target.checked } : item
                              ),
                            }))
                          }
                          className="rounded border-slate-300 text-blue-600 cursor-pointer"
                        />
                        <input
                          type="text"
                          value={f.label}
                          onChange={(e) =>
                            setSlipTemplate((p) => ({
                              ...p,
                              deductionFields: p.deductionFields.map((item, i) =>
                                i === idx ? { ...item, label: e.target.value } : item
                              ),
                            }))
                          }
                          className="flex-1 px-2 py-1 bg-white border border-slate-200 rounded text-xs font-medium text-slate-700 outline-none focus:border-blue-500"
                        />
                      </div>
                    ))}
                    <div className="flex items-center gap-2 pt-1 border-t border-slate-200">
                      <input
                        type="checkbox"
                        checked={slipTemplate.showOtRow !== false}
                        onChange={(e) =>
                          setSlipTemplate((p) => ({ ...p, showOtRow: e.target.checked }))
                        }
                        className="rounded border-slate-300 text-blue-600 cursor-pointer"
                      />
                      <input
                        type="text"
                        value={slipTemplate.otLabel || "OT"}
                        onChange={(e) =>
                          setSlipTemplate((p) => ({ ...p, otLabel: e.target.value }))
                        }
                        className="flex-1 px-2 py-1 bg-white border border-slate-200 rounded text-xs font-medium text-slate-700 outline-none focus:border-blue-500"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Right: Live Salary Slip Preview */}
              <div className="xl:col-span-7 bg-slate-100/80 p-3 sm:p-5 rounded-xl border border-slate-200 overflow-x-auto">
                <div className="bg-white text-black border border-black p-5 min-w-[600px] text-[11.5px] font-sans mx-auto">
                  <div className="text-center mb-1.5">
                    <h3 className="text-lg font-bold">{slipTemplate.companyName}</h3>
                    <p className="text-[11px]">{slipTemplate.companyAddress}</p>
                    <div className="text-sm font-bold mt-1">{slipTemplate.slipTitle}</div>
                  </div>
                  <div className="border-b-[1.5px] border-black my-2" />

                  <table className="w-full border-collapse border border-black mb-3">
                    <tbody>
                      <tr>
                        <td className="border border-black px-2 py-1 font-bold w-1/5">Employe Id</td>
                        <td className="border border-black px-2 py-1 w-[30%]">BI01</td>
                        <td className="border border-black px-2 py-1 font-bold w-1/5">Employee Name</td>
                        <td className="border border-black px-2 py-1 w-[30%]">Mr. Sample Employee</td>
                      </tr>
                      <tr>
                        <td className="border border-black px-2 py-1 font-bold">UAN No.</td>
                        <td className="border border-black px-2 py-1">101998411001</td>
                        <td className="border border-black px-2 py-1 font-bold">ESI No.</td>
                        <td className="border border-black px-2 py-1">2504642001</td>
                      </tr>
                      <tr>
                        <td className="border border-black px-2 py-1 font-bold">Total Days</td>
                        <td className="border border-black px-2 py-1">26</td>
                        <td className="border border-black px-2 py-1 font-bold">OT HR.</td>
                        <td className="border border-black px-2 py-1">8</td>
                      </tr>
                      <tr>
                        <td className="border border-black px-2 py-1 font-bold">Designation</td>
                        <td className="border border-black px-2 py-1">Skilled</td>
                        <td className="border border-black px-2 py-1 font-bold">Month &amp; Year</td>
                        <td className="border border-black px-2 py-1">Dec-26</td>
                      </tr>
                    </tbody>
                  </table>

                  <table className="w-full border-collapse border border-black mb-5">
                    <thead>
                      <tr style={{ backgroundColor: slipTemplate.headerBgColor || "#d9d9d9" }}>
                        <th className="border border-black px-2 py-1 text-left w-[28%]">Earnings</th>
                        <th className="border border-black px-2 py-1 w-[22%]"></th>
                        <th className="border border-black px-2 py-1 text-left w-[28%]">Deduction</th>
                        <th className="border border-black px-2 py-1 w-[22%]"></th>
                      </tr>
                    </thead>
                    <tbody>
                      {(() => {
                        const enabledE = slipTemplate.earningsFields.filter((f) => f.enabled);
                        const enabledD = [
                          ...slipTemplate.deductionFields.filter((f) => f.enabled),
                          { key: "_totalDed", label: "Total Deduction", bold: true, sample: "2,400" },
                          { key: "_net", label: "Net Salary", bold: true, sample: "15,971" },
                          ...(slipTemplate.showOtRow !== false
                            ? [{ key: "_ot", label: slipTemplate.otLabel || "OT", sample: "600" }]
                            : []),
                          { key: "_totalPay", label: "TOTAL", bold: true, sample: "16,571" },
                        ];
                        const earnWithTotal = [
                          ...enabledE.slice(0, -1),
                          { key: "_totalAdd", label: "Total Addition", bold: true, sample: "18,371" },
                          ...(enabledE.length > 0 ? [enabledE[enabledE.length - 1]] : []),
                        ];
                        const rowCount = Math.max(earnWithTotal.length, enabledD.length);
                        const sampleAmts = {
                          basic: "15,525",
                          hra: "776",
                          transport: "1,500",
                          cca: "0",
                          incentive: "0",
                          bonus: "1,293",
                          leaveEnc: "776",
                          daDiff: "0",
                          pf: "1,800",
                          esi: "123",
                          canteen: "390",
                          tax: "200",
                          lwf: "25",
                        };
                        return Array.from({ length: rowCount }).map((_, idx) => {
                          const eItem = earnWithTotal[idx];
                          const dItem = enabledD[idx];
                          return (
                            <tr key={idx}>
                              <td className={`border border-black px-2 py-1 ${eItem?.bold ? "font-bold" : ""}`}>
                                {eItem ? eItem.label : ""}
                              </td>
                              <td className={`border border-black px-2 py-1 text-right ${eItem?.bold ? "font-bold" : ""}`}>
                                {eItem ? (eItem.sample ?? sampleAmts[eItem.key] ?? "0") : ""}
                              </td>
                              <td className={`border border-black px-2 py-1 ${dItem?.bold ? "font-bold" : ""}`}>
                                {dItem ? dItem.label : ""}
                              </td>
                              <td className={`border border-black px-2 py-1 text-right ${dItem?.bold ? "font-bold" : ""}`}>
                                {dItem ? (dItem.sample ?? sampleAmts[dItem.key] ?? "0") : ""}
                              </td>
                            </tr>
                          );
                        });
                      })()}
                    </tbody>
                  </table>

                  <div className="flex justify-between mt-6 text-xs font-bold">
                    <div>{slipTemplate.leftSignature}</div>
                    <div>{slipTemplate.rightSignature}</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
        {/* Section: Employee Statutory Formula */}
        {activeSection === "employee_statutory_formula" && (
          <EmployeeStatutorySection
            companyId={id}
            companyName={company?.name || "Company"}
            baseApi={BASE_API}
            token={token}
          />
        )}

        {/* Section: Compliance Template */}
        {activeSection === "compliance_template" && (
          <ComplianceTemplateBuilder
            companyId={id}
            companyName={company?.name || "Company"}
            baseApi={BASE_API}
            token={token}
          />
        )}

        {/* Section: Billing Configuration */}
        {activeSection === "billing_config" && (
          <BillingConfigSection
            companyId={id}
            companyName={company?.name || "Company"}
            baseApi={BASE_API}
            token={token}
          />
        )}

        {/* Section: Payroll Configuration */}
        {activeSection === "payroll_config" && (
          <PayrollConfigSection
            companyId={id}
            companyName={company?.name || "Company"}
            baseApi={BASE_API}
            token={token}
          />
        )}

      </div>
    </Base>
  );
}
