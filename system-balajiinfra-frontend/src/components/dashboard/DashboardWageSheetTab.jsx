import React from "react";
import { useNavigate } from "react-router-dom";
import { Bar, Doughnut, Line } from "react-chartjs-2";
import { ExternalLink } from "lucide-react";
import { CHART_COLORS, COMPACT_CHART_OPTIONS, formatINR, formatINRCompact } from "./dashboardUtils";

export default function DashboardWageSheetTab({ data, loading }) {
  const navigate = useNavigate();

  if (loading || !data) {
    return (
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 animate-pulse">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="h-20 bg-slate-200/70 rounded-xl" />
        ))}
      </div>
    );
  }

  const k = data.kpis || {};
  const c = data.charts || {};
  const table = data.table || [];

  const kpiCards = [
    { label: "Eligible Employees", value: k.eligible_employees ?? 0, tone: "navy" },
    { label: "Employees Processed", value: k.employees_processed ?? 0, tone: "blue" },
    { label: "Pending Generation", value: k.pending_generation ?? 0, tone: k.pending_generation > 0 ? "amber" : "green" },
    { label: "Draft / Finalized", value: `${k.draft_sheets ?? 0} / ${k.finalized_sheets ?? 0}`, tone: "blue" },
    { label: "Total Earned Gross", value: formatINRCompact(k.total_earned_gross), title: formatINR(k.total_earned_gross), tone: "navy" },
    { label: "Employee Deductions", value: formatINRCompact(k.total_employee_deductions), title: formatINR(k.total_employee_deductions), tone: "amber" },
    { label: "Net Duty Salary", value: formatINRCompact(k.net_duty_salary), title: formatINR(k.net_duty_salary), tone: "blue" },
    { label: "Net OT Salary", value: formatINRCompact(k.net_ot_salary), title: formatINR(k.net_ot_salary), tone: "blue" },
    { label: "Total Net Payable", value: formatINRCompact(k.total_net_payable), title: formatINR(k.total_net_payable), tone: "green" },
    { label: "Employer Contributions", value: formatINRCompact(k.employer_contributions), title: formatINR(k.employer_contributions), tone: "navy" },
    { label: "Employer CTC", value: formatINRCompact(k.employer_ctc), title: formatINR(k.employer_ctc), tone: "navy" },
    { label: "Calculation Errors", value: k.calculation_errors ?? 0, tone: k.calculation_errors > 0 ? "red" : "green" },
  ];

  const monthly = c.monthly_series || [];
  const compCost = c.company_cost || [];
  const dutyVsOt = c.duty_vs_ot || { duty_salary: 0, ot_salary: 0 };
  const dedBreak = c.deduction_breakdown || [];
  const pfComp = c.pf_comparison || { employee_pf: 0, employer_pf: 0 };
  const esicComp = c.esic_comparison || { employee_esic: 0, employer_esic: 0 };
  const erBreak = c.employer_contribution_breakdown || [];
  const catSal = c.category_salary_distribution || [];
  const procStatus = c.processing_status || { processed: 0, pending: 0 };
  const actVsEarned = c.actual_vs_earned || [];

  return (
    <div className="space-y-4">
      {/* Wage Sheet KPI Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
        {kpiCards.map((item) => (
          <div
            key={item.label}
            title={item.title || String(item.value)}
            className={`rounded-xl p-3 border shadow-xs ${
              item.tone === "navy"
                ? "bg-slate-900 border-slate-800 text-white"
                : "bg-white border-slate-200 text-slate-900"
            }`}
          >
            <div className={`text-[11px] font-semibold truncate ${item.tone === "navy" ? "text-slate-300" : "text-slate-500"}`}>
              {item.label}
            </div>
            <div
              className={`text-lg font-extrabold mt-0.5 ${
                item.tone === "red"
                  ? "text-rose-600"
                  : item.tone === "amber"
                  ? "text-amber-600"
                  : item.tone === "green"
                  ? "text-emerald-600"
                  : ""
              }`}
            >
              {item.value}
            </div>
          </div>
        ))}
      </div>

      {/* 2-Column Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* 1. Monthly Gross vs Net Salary */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <h3 className="text-xs font-bold text-slate-800 mb-3">Monthly Gross vs Net Salary</h3>
          <div className="h-52">
            <Bar
              data={{
                labels: monthly.map((m) => m.month),
                datasets: [
                  { label: "Gross Salary", data: monthly.map((m) => m.gross_salary), backgroundColor: CHART_COLORS.blue, borderRadius: 4 },
                  { label: "Net Payable", data: monthly.map((m) => m.net_salary), backgroundColor: CHART_COLORS.green, borderRadius: 4 },
                ],
              }}
              options={COMPACT_CHART_OPTIONS}
            />
          </div>
        </div>

        {/* 2. Company-wise Payroll Cost */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <h3 className="text-xs font-bold text-slate-800 mb-3">Company-wise Payroll Cost</h3>
          <div className="h-52">
            <Bar
              data={{
                labels: compCost.map((x) => x.company_name),
                datasets: [
                  { label: "Gross", data: compCost.map((x) => x.gross_salary), backgroundColor: CHART_COLORS.blue, borderRadius: 4 },
                  { label: "Net Payable", data: compCost.map((x) => x.combined_net_payable), backgroundColor: CHART_COLORS.green, borderRadius: 4 },
                  { label: "Employer CTC", data: compCost.map((x) => x.employer_ctc), backgroundColor: CHART_COLORS.navy, borderRadius: 4 },
                ],
              }}
              options={COMPACT_CHART_OPTIONS}
            />
          </div>
        </div>

        {/* 3. Monthly Employer CTC & Cost Trends */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <h3 className="text-xs font-bold text-slate-800 mb-3">Monthly Salary Cost &amp; Employer CTC Trends</h3>
          <div className="h-52">
            <Line
              data={{
                labels: monthly.map((m) => m.month),
                datasets: [
                  { label: "Employer CTC", data: monthly.map((m) => m.employer_ctc), borderColor: CHART_COLORS.navy, backgroundColor: "rgba(30,41,59,0.08)", fill: true, tension: 0.3 },
                  { label: "Net Salary", data: monthly.map((m) => m.net_salary), borderColor: CHART_COLORS.green, tension: 0.3 },
                ],
              }}
              options={COMPACT_CHART_OPTIONS}
            />
          </div>
        </div>

        {/* 4. Actual Salary vs Earned Salary */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <h3 className="text-xs font-bold text-slate-800 mb-3">Actual Salary vs Earned Salary</h3>
          <div className="h-52">
            <Bar
              data={{
                labels: actVsEarned.map((a) => a.company_name),
                datasets: [
                  { label: "Actual Salary (Base)", data: actVsEarned.map((a) => a.actual_salary), backgroundColor: CHART_COLORS.slate, borderRadius: 4 },
                  { label: "Earned Salary", data: actVsEarned.map((a) => a.earned_salary), backgroundColor: CHART_COLORS.blue, borderRadius: 4 },
                ],
              }}
              options={COMPACT_CHART_OPTIONS}
            />
          </div>
        </div>

        {/* 5. Employee Deduction Breakdown */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <h3 className="text-xs font-bold text-slate-800 mb-3">Employee Deduction Breakdown</h3>
          <div className="h-52">
            <Bar
              data={{
                labels: dedBreak.map((d) => d.label),
                datasets: [{ label: "Deductions (₹)", data: dedBreak.map((d) => d.amount), backgroundColor: CHART_COLORS.amber, borderRadius: 4 }],
              }}
              options={{ ...COMPACT_CHART_OPTIONS, indexAxis: "y" }}
            />
          </div>
        </div>

        {/* 6. PF & ESIC Employee vs Employer Comparison */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <h3 className="text-xs font-bold text-slate-800 mb-3">Employee vs Employer Statutory (PF &amp; ESIC)</h3>
          <div className="h-52">
            <Bar
              data={{
                labels: ["Provident Fund (PF)", "ESIC"],
                datasets: [
                  { label: "Employee Share", data: [pfComp.employee_pf, esicComp.employee_esic], backgroundColor: CHART_COLORS.blue, borderRadius: 4 },
                  { label: "Employer Share", data: [pfComp.employer_pf, esicComp.employer_esic], backgroundColor: CHART_COLORS.navy, borderRadius: 4 },
                ],
              }}
              options={COMPACT_CHART_OPTIONS}
            />
          </div>
        </div>

        {/* 7. Duty vs OT Salary + Employer Contributions + Processing Status */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 lg:col-span-2">
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
            <h3 className="text-xs font-bold text-slate-800 mb-2">Regular Duty vs OT Salary</h3>
            <div className="h-44">
              <Doughnut
                data={{
                  labels: ["Net Duty", "Net OT"],
                  datasets: [{ data: [dutyVsOt.duty_salary, dutyVsOt.ot_salary], backgroundColor: [CHART_COLORS.blue, CHART_COLORS.amber] }],
                }}
                options={{ responsive: true, maintainAspectRatio: false, plugins: { legend: { position: "bottom", labels: { boxWidth: 10, font: { size: 10 } } } } }}
              />
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
            <h3 className="text-xs font-bold text-slate-800 mb-2">Employer Contribution Breakdown</h3>
            <div className="h-44">
              <Doughnut
                data={{
                  labels: erBreak.map((e) => e.label),
                  datasets: [{ data: erBreak.map((e) => e.amount), backgroundColor: [CHART_COLORS.navy, CHART_COLORS.blue, CHART_COLORS.green, CHART_COLORS.amber] }],
                }}
                options={{ responsive: true, maintainAspectRatio: false, plugins: { legend: { position: "bottom", labels: { boxWidth: 10, font: { size: 10 } } } } }}
              />
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
            <h3 className="text-xs font-bold text-slate-800 mb-2">Wage Sheet Processing Status</h3>
            <div className="h-44">
              <Doughnut
                data={{
                  labels: ["Processed", "Pending"],
                  datasets: [{ data: [procStatus.processed, procStatus.pending], backgroundColor: [CHART_COLORS.green, CHART_COLORS.amber] }],
                }}
                options={{ responsive: true, maintainAspectRatio: false, plugins: { legend: { position: "bottom", labels: { boxWidth: 10, font: { size: 10 } } } } }}
              />
            </div>
          </div>
        </div>

        {/* 8. Category-wise Salary Distribution */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs lg:col-span-2">
          <h3 className="text-xs font-bold text-slate-800 mb-3">Category-wise Salary Distribution</h3>
          {catSal.length === 0 ? (
            <div className="h-44 flex items-center justify-center text-xs text-slate-400">Wage sheet not generated</div>
          ) : (
            <div className="h-48">
              <Bar
                data={{
                  labels: catSal.map((x) => x.category),
                  datasets: [{ label: "Gross Salary (₹)", data: catSal.map((x) => x.amount), backgroundColor: CHART_COLORS.green, borderRadius: 4 }],
                }}
                options={COMPACT_CHART_OPTIONS}
              />
            </div>
          )}
        </div>
      </div>

      {/* Company-wise Wage Sheet Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 font-bold text-xs text-slate-800">
          Company-wise Wage Sheet Summary
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left whitespace-nowrap">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-3 py-2.5 font-semibold">Company Name</th>
                <th className="px-3 py-2.5 font-semibold text-right">Processed</th>
                <th className="px-3 py-2.5 font-semibold text-right">Pending</th>
                <th className="px-3 py-2.5 font-semibold text-right">Gross Salary</th>
                <th className="px-3 py-2.5 font-semibold text-right">Deductions</th>
                <th className="px-3 py-2.5 font-semibold text-right">Net Duty</th>
                <th className="px-3 py-2.5 font-semibold text-right">Net OT</th>
                <th className="px-3 py-2.5 font-semibold text-right">Net Payable</th>
                <th className="px-3 py-2.5 font-semibold text-right">Employer CTC</th>
                <th className="px-3 py-2.5 font-semibold text-center">Status</th>
                <th className="px-3 py-2.5 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {table.length === 0 ? (
                <tr>
                  <td colSpan={11} className="px-4 py-6 text-center text-slate-400">
                    Wage sheet not generated for this period.
                  </td>
                </tr>
              ) : (
                table.map((row) => (
                  <tr key={row.company_id} className="hover:bg-slate-50">
                    <td className="px-3 py-2 font-semibold text-slate-900">{row.company_name}</td>
                    <td className="px-3 py-2 text-right font-semibold text-blue-700">{row.employees_processed}</td>
                    <td className="px-3 py-2 text-right text-amber-700">{row.pending_employees}</td>
                    <td className="px-3 py-2 text-right">{formatINR(row.gross_salary)}</td>
                    <td className="px-3 py-2 text-right">{formatINR(row.total_deductions)}</td>
                    <td className="px-3 py-2 text-right">{formatINR(row.net_duty_salary)}</td>
                    <td className="px-3 py-2 text-right">{formatINR(row.net_ot_salary)}</td>
                    <td className="px-3 py-2 text-right font-bold text-emerald-700">{formatINR(row.combined_net_payable)}</td>
                    <td className="px-3 py-2 text-right">{formatINR(row.employer_ctc)}</td>
                    <td className="px-3 py-2 text-center">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-slate-100 text-slate-700">
                        {row.status.replace("_", " ")}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => navigate("/wage-sheet")}
                        className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-800 font-semibold cursor-pointer"
                      >
                        <span>View Wage Sheet</span>
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
