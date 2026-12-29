import React, { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bar, Doughnut, Line } from "react-chartjs-2";
import {
  Building2,
  Users,
  CalendarCheck,
  Clock,
  FileSpreadsheet,
  IndianRupee,
  Wallet,
  AlertTriangle,
  ArrowRight,
  ShieldCheck,
  TrendingUp,
} from "lucide-react";
import { CHART_COLORS, COMPACT_CHART_OPTIONS, formatINR, formatINRCompact } from "./dashboardUtils";

const MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export default function DashboardOverviewTab({ data, employeeList = [], selectedCompany = "all", loading }) {
  const navigate = useNavigate();
  const [joinViewMode, setJoinViewMode] = useState("months"); // "months" | "years"
  const [joinYear, setJoinYear] = useState(new Date().getFullYear());

  const filteredEmployeesForJoining = useMemo(() => {
    if (!selectedCompany || selectedCompany === "all") return employeeList;
    return employeeList.filter((e) => String(e.company) === String(selectedCompany));
  }, [employeeList, selectedCompany]);

  const availableJoinYears = useMemo(() => {
    const yrs = new Set([new Date().getFullYear(), 2024, 2025, 2026]);
    filteredEmployeesForJoining.forEach((e) => {
      const raw = e.doj || e.created_at;
      if (raw) {
        const y = new Date(raw).getFullYear();
        if (!isNaN(y) && y >= 2015 && y <= 2035) yrs.add(y);
      }
    });
    return Array.from(yrs).sort((a, b) => a - b);
  }, [filteredEmployeesForJoining]);

  const joiningSeries = useMemo(() => {
    if (joinViewMode === "years") {
      const counts = {};
      availableJoinYears.forEach((y) => (counts[y] = 0));
      filteredEmployeesForJoining.forEach((e) => {
        const raw = e.doj || e.created_at;
        if (!raw) return;
        const d = new Date(raw);
        if (!isNaN(d.getTime())) {
          const y = d.getFullYear();
          counts[y] = (counts[y] || 0) + 1;
        }
      });
      return availableJoinYears.map((y) => ({ label: String(y), count: Math.max(0, counts[y] || 0) }));
    }
    const monthCounts = Array(12).fill(0);
    filteredEmployeesForJoining.forEach((e) => {
      const raw = e.doj || e.created_at;
      if (!raw) return;
      const d = new Date(raw);
      if (!isNaN(d.getTime()) && d.getFullYear() === Number(joinYear)) {
        monthCounts[d.getMonth()] += 1;
      }
    });
    return MONTH_LABELS.map((m, idx) => ({ label: m, count: Math.max(0, monthCounts[idx]) }));
  }, [availableJoinYears, filteredEmployeesForJoining, joinViewMode, joinYear]);

  const joinedInYearCount = useMemo(() => {
    return filteredEmployeesForJoining.filter((e) => {
      const raw = e.doj || e.created_at;
      if (!raw) return false;
      const d = new Date(raw);
      return !isNaN(d.getTime()) && d.getFullYear() === Number(joinYear);
    }).length;
  }, [filteredEmployeesForJoining, joinYear]);

  const joinedInCurrentMonthCount = useMemo(() => {
    const nowMonth = new Date().getMonth();
    return filteredEmployeesForJoining.filter((e) => {
      const raw = e.doj || e.created_at;
      if (!raw) return false;
      const d = new Date(raw);
      return !isNaN(d.getTime()) && d.getFullYear() === Number(joinYear) && d.getMonth() === nowMonth;
    }).length;
  }, [filteredEmployeesForJoining, joinYear]);

  if (loading || !data) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-24 bg-slate-200/70 rounded-xl" />
          ))}
        </div>
        <div className="h-64 bg-slate-200/70 rounded-xl" />
      </div>
    );
  }

  const kpis = data.kpis || {};
  const charts = data.charts || {};
  const actions = data.action_required || [];

  const kpiCards = [
    { label: "Total Companies", value: kpis.total_companies ?? 0, icon: Building2, tone: "blue" },
    { label: "Total Employees", value: kpis.total_employees ?? 0, icon: Users, tone: "navy" },
    { label: "With Attendance", value: kpis.employees_with_attendance ?? 0, icon: CalendarCheck, tone: "green" },
    { label: "Pending Attendance", value: kpis.pending_attendance ?? 0, icon: Clock, tone: "amber" },
    { label: "Generated Wage Sheets", value: kpis.generated_wage_sheets ?? 0, icon: FileSpreadsheet, tone: "blue" },
    { label: "Gross Salary", value: formatINRCompact(kpis.gross_salary), title: formatINR(kpis.gross_salary), icon: IndianRupee, tone: "navy" },
    { label: "Net Salary Payable", value: formatINRCompact(kpis.net_salary_payable), title: formatINR(kpis.net_salary_payable), icon: Wallet, tone: "green" },
    { label: "Pending UAN Records", value: kpis.pending_uan_records ?? 0, icon: AlertTriangle, tone: kpis.pending_uan_records > 0 ? "amber" : "green" },
  ];

  const monthlyPayroll = charts.monthly_payroll_trends || [];
  const desigs = charts.employees_by_designation || [];
  const skills = charts.employees_by_skill_level || [];
  const compExp = charts.company_wise_payroll_expenses || [];
  const uan = charts.uan_registration_status || { registered: 0, pending: 0, rate_pct: 0 };

  return (
    <div className="space-y-4">
      {/* Compact 4-col Desktop / 2-col Mobile KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {kpiCards.map((k) => {
          const Icon = k.icon;
          const isNavy = k.tone === "navy";
          return (
            <div
              key={k.label}
              title={k.title || String(k.value)}
              className={`rounded-xl p-3.5 border shadow-xs flex items-center justify-between gap-2 ${
                isNavy
                  ? "bg-slate-900 border-slate-800 text-white"
                  : "bg-white border-slate-200 text-slate-900"
              }`}
            >
              <div className="min-w-0">
                <div className={`text-[11px] font-semibold truncate ${isNavy ? "text-slate-300" : "text-slate-500"}`}>
                  {k.label}
                </div>
                <div className="text-lg sm:text-xl font-extrabold mt-0.5 truncate">{k.value}</div>
              </div>
              <div
                className={`p-2 rounded-lg shrink-0 ${
                  isNavy
                    ? "bg-slate-800 text-blue-400"
                    : k.tone === "green"
                    ? "bg-emerald-50 text-emerald-600"
                    : k.tone === "amber"
                    ? "bg-amber-50 text-amber-600"
                    : "bg-blue-50 text-blue-600"
                }`}
              >
                <Icon className="w-4 h-4" />
              </div>
            </div>
          );
        })}
      </div>

      {/* Full-Width Employee Joining & Workforce Analytics Chart */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <TrendingUp className="w-4 h-4 text-blue-600" />
              <span>Employee Joining &amp; Workforce Analytics</span>
            </h3>
            <div className="flex flex-wrap items-center gap-2 mt-1.5 text-[11px]">
              <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-semibold">
                Total Employees: <strong>{kpis.total_employees ?? filteredEmployeesForJoining.length}</strong>
              </span>
              <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 font-semibold">
                Joined in {joinYear}: <strong>{joinedInYearCount}</strong>
              </span>
              <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-semibold">
                Joined This Month: <strong>{joinedInCurrentMonthCount}</strong>
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={joinYear}
              onChange={(e) => setJoinYear(Number(e.target.value))}
              disabled={joinViewMode === "years"}
              className="px-2.5 py-1 border border-slate-300 rounded-md bg-white font-medium text-slate-700 disabled:opacity-50"
              aria-label="Joining Year"
            >
              {availableJoinYears.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>

            <div className="inline-flex bg-slate-100 p-0.5 rounded-lg border border-slate-200">
              <button
                type="button"
                onClick={() => setJoinViewMode("months")}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                  joinViewMode === "months" ? "bg-white text-blue-700 shadow-2xs" : "text-slate-600"
                }`}
              >
                Months
              </button>
              <button
                type="button"
                onClick={() => setJoinViewMode("years")}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                  joinViewMode === "years" ? "bg-white text-blue-700 shadow-2xs" : "text-slate-600"
                }`}
              >
                Years
              </button>
            </div>
          </div>
        </div>

        <div className="h-60">
          <Line
            data={{
              labels: joiningSeries.map((j) => j.label),
              datasets: [
                {
                  label: "Employees Joined",
                  data: joiningSeries.map((j) => j.count),
                  borderColor: CHART_COLORS.blue,
                  backgroundColor: "rgba(37, 99, 235, 0.12)",
                  pointBackgroundColor: CHART_COLORS.blue,
                  pointRadius: 3.5,
                  pointHoverRadius: 5,
                  fill: true,
                  tension: 0.35,
                },
              ],
            }}
            options={{
              responsive: true,
              maintainAspectRatio: false,
              plugins: {
                legend: { display: false },
                tooltip: {
                  callbacks: {
                    label: (ctx) => `Joined: ${ctx.parsed.y} employee(s)`,
                  },
                },
              },
              scales: {
                x: { grid: { display: false }, ticks: { font: { size: 11 } } },
                y: {
                  min: 0,
                  beginAtZero: true,
                  grid: { color: "#F1F5F9" },
                  ticks: { precision: 0, font: { size: 11 } },
                },
              },
            }}
          />
        </div>
      </div>

      {/* 2-Column Chart Rows */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Row 1 Left: Monthly Payroll Trends — Gross vs Net Salary */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <h3 className="text-xs font-bold text-slate-800 mb-3">Monthly Payroll Trends — Gross vs Net Salary</h3>
          <div className="h-56">
            <Bar
              data={{
                labels: monthlyPayroll.map((m) => m.month),
                datasets: [
                  { label: "Gross Salary", data: monthlyPayroll.map((m) => m.gross_salary), backgroundColor: CHART_COLORS.blue, borderRadius: 4 },
                  { label: "Net Salary", data: monthlyPayroll.map((m) => m.net_salary), backgroundColor: CHART_COLORS.green, borderRadius: 4 },
                ],
              }}
              options={COMPACT_CHART_OPTIONS}
            />
          </div>
        </div>

        {/* Row 1 Right: Company-wise Payroll Expenses */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <h3 className="text-xs font-bold text-slate-800 mb-3">Company-wise Payroll Expenses</h3>
          {compExp.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-xs text-slate-400">Data unavailable</div>
          ) : (
            <div className="h-56">
              <Bar
                data={{
                  labels: compExp.map((c) => c.company_name),
                  datasets: [
                    { label: "Gross Salary", data: compExp.map((c) => c.gross_salary), backgroundColor: CHART_COLORS.blue, borderRadius: 4 },
                    { label: "Net Salary", data: compExp.map((c) => c.net_salary), backgroundColor: CHART_COLORS.green, borderRadius: 4 },
                    { label: "Employer CTC", data: compExp.map((c) => c.employer_cost), backgroundColor: CHART_COLORS.navy, borderRadius: 4 },
                  ],
                }}
                options={COMPACT_CHART_OPTIONS}
              />
            </div>
          )}
        </div>

        {/* Row 2 Left: Employees by Designation */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <h3 className="text-xs font-bold text-slate-800 mb-3">Employees by Designation</h3>
          {desigs.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-xs text-slate-400">No employee data</div>
          ) : (
            <div className="h-56">
              <Doughnut
                data={{
                  labels: desigs.map((d) => d.name),
                  datasets: [
                    {
                      data: desigs.map((d) => d.count),
                      backgroundColor: ["#2563EB", "#059669", "#1E293B", "#D97706", "#0891B2", "#4F46E5", "#64748B"],
                      borderWidth: 1,
                    },
                  ],
                }}
                options={{
                  responsive: true,
                  maintainAspectRatio: false,
                  plugins: { legend: { position: "right", labels: { boxWidth: 10, font: { size: 11 } } } },
                }}
              />
            </div>
          )}
        </div>

        {/* Row 2 Right: Employees by Skill Level / Category */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <h3 className="text-xs font-bold text-slate-800 mb-3">Employees by Skill Level / Category</h3>
          {skills.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-xs text-slate-400">No category data</div>
          ) : (
            <div className="h-56">
              <Bar
                data={{
                  labels: skills.map((s) => s.name),
                  datasets: [{ label: "Employees", data: skills.map((s) => s.count), backgroundColor: CHART_COLORS.blue, borderRadius: 4 }],
                }}
                options={{ ...COMPACT_CHART_OPTIONS, indexAxis: "y" }}
              />
            </div>
          )}
        </div>

        {/* Row 3 Left: UAN Registration */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>UAN Registration</span>
            </h3>
            <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 text-[11px] font-bold">
              {uan.rate_pct}% Registered
            </span>
          </div>
          <div className="h-48">
            <Doughnut
              data={{
                labels: ["UAN Registered", "Pending UAN"],
                datasets: [
                  {
                    data: [uan.registered, uan.pending],
                    backgroundColor: [CHART_COLORS.green, CHART_COLORS.amber],
                    borderWidth: 1,
                  },
                ],
              }}
              options={{
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { position: "bottom", labels: { boxWidth: 10, font: { size: 11 } } } },
              }}
            />
          </div>
        </div>

        {/* Row 3 Right: Action Required & Pending Employee Record Issues */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs flex flex-col justify-between gap-3">
          <h3 className="text-xs font-bold text-slate-800">
            Action Required &amp; Pending Employee Record Issues
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {actions.map((act) => (
              <button
                key={act.key}
                type="button"
                onClick={() => navigate(act.route)}
                className={`flex items-center justify-between px-3 py-2 rounded-lg border text-xs transition-colors cursor-pointer ${
                  act.count > 0
                    ? act.key === "formula_errors"
                      ? "bg-rose-50 border-rose-200 text-rose-800 hover:bg-rose-100"
                      : "bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100"
                    : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
                }`}
              >
                <span className="font-medium truncate">{act.label}</span>
                <span className="inline-flex items-center gap-1 font-bold shrink-0">
                  <span>{act.count}</span>
                  <ArrowRight className="w-3 h-3" />
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
