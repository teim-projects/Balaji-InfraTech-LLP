import React from "react";
import { useNavigate } from "react-router-dom";
import { Bar, Doughnut, Line } from "react-chartjs-2";
import { ExternalLink } from "lucide-react";
import { CHART_COLORS, COMPACT_CHART_OPTIONS, formatINR, formatINRCompact } from "./dashboardUtils";

export default function DashboardAttendanceTab({ data, loading }) {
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
    { label: "Recorded Attendance", value: k.recorded_employees ?? 0, tone: "blue" },
    { label: "Missing Attendance", value: k.missing_attendance ?? 0, tone: k.missing_attendance > 0 ? "amber" : "green" },
    { label: "Completion %", value: `${k.attendance_completion_pct ?? 0}%`, tone: "green" },
    { label: "Total Paid Days", value: k.total_paid_days ?? 0, tone: "blue" },
    { label: "Avg Paid Days", value: k.avg_paid_days ?? 0, tone: "navy" },
    { label: "Regular Hours", value: k.total_regular_hours ?? 0, tone: "blue" },
    { label: "Total OT Hours", value: k.total_ot_hours ?? 0, tone: "amber" },
    { label: "Employees With OT", value: k.employees_with_ot ?? 0, tone: "blue" },
    { label: "Additional Deductions", value: formatINRCompact(k.total_additional_deductions), title: formatINR(k.total_additional_deductions), tone: "navy" },
    { label: "Pending Approvals", value: k.pending_approvals ?? 0, tone: k.pending_approvals > 0 ? "amber" : "green" },
    { label: "Approved Records", value: k.approved_records ?? 0, tone: "green" },
    { label: "Validation Issues", value: k.validation_issues ?? 0, tone: k.validation_issues > 0 ? "red" : "green" },
  ];

  const compComp = c.company_completion || [];
  const monthly = c.monthly_attendance_trends || [];
  const pdDist = c.paid_days_distribution || [];
  const otSplit = c.ot_split || { with_ot: 0, without_ot: 0 };
  const approvals = c.approval_status || [];
  const dedBreak = c.deduction_breakdown || [];
  const catAtt = c.category_attendance || [];

  return (
    <div className="space-y-4">
      {/* Attendance KPI Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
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

      {/* Charts (2-col on desktop) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* 1. Company-wise Attendance Completion (Horizontal Progress Bars) */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs space-y-3">
          <h3 className="text-xs font-bold text-slate-800">Company-wise Attendance Completion</h3>
          {compComp.length === 0 ? (
            <div className="h-44 flex items-center justify-center text-xs text-slate-400">No attendance recorded</div>
          ) : (
            <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
              {compComp.map((row) => (
                <div key={row.company_id} className="space-y-1 text-xs">
                  <div className="flex justify-between font-medium">
                    <span className="truncate text-slate-800">{row.company_name}</span>
                    <span className="text-slate-600 shrink-0">
                      {row.recorded_employees}/{row.eligible_employees} ({row.completion_pct}%)
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${Math.min(100, row.completion_pct)}%`,
                        backgroundColor: row.completion_pct >= 100 ? CHART_COLORS.green : CHART_COLORS.blue,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 2. Monthly Attendance Trends */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <h3 className="text-xs font-bold text-slate-800 mb-3">Monthly Attendance Trends (Paid Days)</h3>
          <div className="h-52">
            <Line
              data={{
                labels: monthly.map((m) => m.month),
                datasets: [
                  { label: "Total Paid Days", data: monthly.map((m) => m.paid_days), borderColor: CHART_COLORS.blue, backgroundColor: "rgba(37,99,235,0.1)", fill: true, tension: 0.3 },
                ],
              }}
              options={COMPACT_CHART_OPTIONS}
            />
          </div>
        </div>

        {/* 3. Paid Days Distribution */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <h3 className="text-xs font-bold text-slate-800 mb-3">Paid Days Distribution</h3>
          <div className="h-52">
            <Bar
              data={{
                labels: pdDist.map((b) => `${b.bucket} days`),
                datasets: [{ label: "Employees", data: pdDist.map((b) => b.count), backgroundColor: CHART_COLORS.blue, borderRadius: 4 }],
              }}
              options={COMPACT_CHART_OPTIONS}
            />
          </div>
        </div>

        {/* 4. Company-wise OT Hours & Regular vs OT */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <h3 className="text-xs font-bold text-slate-800 mb-3">Company-wise Regular Hours vs OT Hours</h3>
          <div className="h-52">
            <Bar
              data={{
                labels: compComp.map((r) => r.company_name),
                datasets: [
                  { label: "Regular Hours", data: compComp.map((r) => r.total_regular_hours), backgroundColor: CHART_COLORS.blue, borderRadius: 4 },
                  { label: "OT Hours", data: compComp.map((r) => r.total_ot_hours), backgroundColor: CHART_COLORS.amber, borderRadius: 4 },
                ],
              }}
              options={COMPACT_CHART_OPTIONS}
            />
          </div>
        </div>

        {/* 5. Monthly Overtime Trends */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <h3 className="text-xs font-bold text-slate-800 mb-3">Monthly Overtime Trends (Hours)</h3>
          <div className="h-52">
            <Line
              data={{
                labels: monthly.map((m) => m.month),
                datasets: [
                  { label: "OT Hours", data: monthly.map((m) => m.ot_hours), borderColor: CHART_COLORS.amber, backgroundColor: "rgba(217,119,6,0.1)", fill: true, tension: 0.3 },
                ],
              }}
              options={COMPACT_CHART_OPTIONS}
            />
          </div>
        </div>

        {/* 6. Employees With & Without OT + Approval Status */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
            <h3 className="text-xs font-bold text-slate-800 mb-2">Employees With vs Without OT</h3>
            <div className="h-44">
              <Doughnut
                data={{
                  labels: ["With OT", "Without OT"],
                  datasets: [{ data: [otSplit.with_ot, otSplit.without_ot], backgroundColor: [CHART_COLORS.amber, CHART_COLORS.blue] }],
                }}
                options={{ responsive: true, maintainAspectRatio: false, plugins: { legend: { position: "bottom", labels: { boxWidth: 10, font: { size: 10 } } } } }}
              />
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
            <h3 className="text-xs font-bold text-slate-800 mb-2">Attendance Approval Status</h3>
            <div className="h-44">
              <Doughnut
                data={{
                  labels: approvals.map((a) => a.status.toUpperCase()),
                  datasets: [{ data: approvals.map((a) => a.count), backgroundColor: [CHART_COLORS.amber, CHART_COLORS.blue, CHART_COLORS.green, CHART_COLORS.navy] }],
                }}
                options={{ responsive: true, maintainAspectRatio: false, plugins: { legend: { position: "bottom", labels: { boxWidth: 10, font: { size: 10 } } } } }}
              />
            </div>
          </div>
        </div>

        {/* 7. Attendance Deduction Breakdown */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <h3 className="text-xs font-bold text-slate-800 mb-3">Attendance Deduction Breakdown</h3>
          <div className="h-52">
            <Bar
              data={{
                labels: dedBreak.map((d) => d.label),
                datasets: [{ label: "Amount (₹)", data: dedBreak.map((d) => d.amount), backgroundColor: CHART_COLORS.red, borderRadius: 4 }],
              }}
              options={{ ...COMPACT_CHART_OPTIONS, indexAxis: "y" }}
            />
          </div>
        </div>

        {/* 8. Category-wise Attendance */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <h3 className="text-xs font-bold text-slate-800 mb-3">Category-wise Attendance (Paid Days)</h3>
          {catAtt.length === 0 ? (
            <div className="h-52 flex items-center justify-center text-xs text-slate-400">No category attendance data</div>
          ) : (
            <div className="h-52">
              <Bar
                data={{
                  labels: catAtt.map((x) => x.category),
                  datasets: [{ label: "Paid Days", data: catAtt.map((x) => x.paid_days), backgroundColor: CHART_COLORS.green, borderRadius: 4 }],
                }}
                options={COMPACT_CHART_OPTIONS}
              />
            </div>
          )}
        </div>
      </div>

      {/* Company-wise Attendance Summary Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 font-bold text-xs text-slate-800">
          Company-wise Attendance Summary
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left whitespace-nowrap">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-3 py-2.5 font-semibold">Company Name</th>
                <th className="px-3 py-2.5 font-semibold text-right">Eligible</th>
                <th className="px-3 py-2.5 font-semibold text-right">Recorded</th>
                <th className="px-3 py-2.5 font-semibold text-right">Missing</th>
                <th className="px-3 py-2.5 font-semibold text-right">Paid Days</th>
                <th className="px-3 py-2.5 font-semibold text-right">OT Hours</th>
                <th className="px-3 py-2.5 font-semibold text-right">Add. Deductions</th>
                <th className="px-3 py-2.5 font-semibold text-center">Status</th>
                <th className="px-3 py-2.5 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {table.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-6 text-center text-slate-400">
                    No attendance recorded for this selection.
                  </td>
                </tr>
              ) : (
                table.map((row) => (
                  <tr key={row.company_id} className="hover:bg-slate-50">
                    <td className="px-3 py-2 font-semibold text-slate-900">{row.company_name}</td>
                    <td className="px-3 py-2 text-right">{row.eligible_employees}</td>
                    <td className="px-3 py-2 text-right font-semibold text-blue-700">{row.recorded_employees}</td>
                    <td className="px-3 py-2 text-right text-amber-700">{row.missing_attendance}</td>
                    <td className="px-3 py-2 text-right">{row.total_paid_days}</td>
                    <td className="px-3 py-2 text-right">{row.total_ot_hours}</td>
                    <td className="px-3 py-2 text-right">{formatINR(row.total_additional_deductions)}</td>
                    <td className="px-3 py-2 text-center">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-slate-100 text-slate-700">
                        {row.approval_status.replace("_", " ")}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => navigate(`/attendance/company/${row.company_id}`)}
                        className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-800 font-semibold cursor-pointer"
                      >
                        <span>View Details</span>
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
