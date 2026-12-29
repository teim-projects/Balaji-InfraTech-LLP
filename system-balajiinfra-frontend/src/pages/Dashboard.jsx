import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Base from "../components/Base";
import DashboardOverviewTab from "../components/dashboard/DashboardOverviewTab";
import {
  Zap,
  RefreshCw,
  AlertCircle,
} from "lucide-react";

export default function Dashboard() {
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

  const [selectedCompany, setSelectedCompany] = useState("all");
  const [payrollMonth, setPayrollMonth] = useState(new Date().toISOString().slice(0, 7));
  const [companiesList, setCompaniesList] = useState([]);
  const [employeeList, setEmployeeList] = useState([]);

  const [overviewData, setOverviewData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const reqSeqRef = useRef(0);

  const currentDate = new Date();
  const hour = currentDate.getHours();
  const greeting = hour < 12 ? "Good morning!" : hour < 17 ? "Good afternoon!" : "Good evening!";
  const dateLabel = currentDate.toLocaleDateString("en-US", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });

  const fetchDashboardData = useCallback(async () => {
    const seq = ++reqSeqRef.current;
    setLoading(true);
    setErrorMsg("");

    const qs = new URLSearchParams({
      company: selectedCompany,
      payroll_month: payrollMonth,
      year: payrollMonth ? payrollMonth.slice(0, 4) : String(new Date().getFullYear()),
    }).toString();

    try {
      const [ovRes, empRes] = await Promise.all([
        fetch(`${apiRoot}/payroll/dashboard/overview/?${qs}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        }),
        fetch(`${apiRoot}/payroll/employee-details/?page_size=2000`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        }),
      ]);

      if (seq !== reqSeqRef.current) return;
      if (!ovRes.ok) throw new Error("Failed to load dashboard overview.");
      const ovData = await ovRes.json();
      if (seq !== reqSeqRef.current) return;

      if (ovData.companies_list) {
        setCompaniesList(ovData.companies_list);
      }
      setOverviewData(ovData);

      if (empRes.ok) {
        const empData = await empRes.json();
        setEmployeeList(Array.isArray(empData) ? empData : empData.results || []);
      }
    } catch (err) {
      if (seq === reqSeqRef.current) {
        setErrorMsg(err.message || "Data unavailable");
      }
    } finally {
      if (seq === reqSeqRef.current) {
        setLoading(false);
      }
    }
  }, [apiRoot, payrollMonth, selectedCompany, token]);

  useEffect(() => {
    fetchDashboardData();
  }, [fetchDashboardData]);

  return (
    <Base title={null}>
      <div className="space-y-4 pb-6">
        {/* Compact Navy/Slate Welcome Banner */}
        <div className="w-full rounded-2xl bg-gradient-to-r from-gray-800 via-slate-800 to-gray-800 border border-gray-700/90 py-3.5 px-4 sm:px-5 shadow-xs text-white flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-gray-700/80 border border-gray-600/90 mb-1">
              <Zap className="w-2.5 h-2.5 text-gray-300 fill-gray-300" />
              <span className="text-[9.5px] font-extrabold tracking-wider text-gray-200 uppercase">
                BALAJI RENEW INFRATECH LLP • PAYROLL CONSOLE
              </span>
            </div>
            <h1 className="text-lg sm:text-xl font-extrabold text-white tracking-tight">
              {greeting}
            </h1>
            <p className="text-xs text-gray-300 mt-0.5">
              Workforce status, attendance &amp; payroll overview.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs self-start md:self-auto shrink-0">
            <select
              value={selectedCompany}
              onChange={(e) => setSelectedCompany(e.target.value)}
              className="px-2.5 py-1.5 border border-gray-600 rounded-lg bg-gray-700/80 text-white font-medium outline-none"
              aria-label="Filter by Company"
            >
              <option value="all">All Companies</option>
              {companiesList.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.name}
                </option>
              ))}
            </select>

            <input
              type="month"
              value={payrollMonth}
              onChange={(e) => setPayrollMonth(e.target.value)}
              className="px-2.5 py-1.5 border border-gray-600 rounded-lg bg-gray-700/80 text-white font-medium outline-none"
              aria-label="Filter by Payroll Month"
            />

            <button
              type="button"
              onClick={fetchDashboardData}
              disabled={loading}
              className="p-1.5 rounded-lg bg-gray-700/80 hover:bg-gray-600 border border-gray-600 text-white cursor-pointer disabled:opacity-50"
              title="Refresh Dashboard"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-blue-400" : ""}`} />
            </button>

            <div className="px-3 py-1.5 rounded-lg bg-gray-700/70 border border-gray-600/70 font-bold text-gray-100">
              {dateLabel}
            </div>
          </div>
        </div>

        {errorMsg && (
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <DashboardOverviewTab
          data={overviewData}
          employeeList={employeeList}
          selectedCompany={selectedCompany}
          loading={loading}
        />
      </div>
    </Base>
  );
}
