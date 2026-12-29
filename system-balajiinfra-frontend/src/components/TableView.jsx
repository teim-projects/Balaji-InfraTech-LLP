import React, { useState } from "react";
import { MdOutlineNavigateNext, MdOutlineNavigateBefore } from "react-icons/md";
import { ChevronDown, ChevronUp } from "lucide-react";

/**
 * TableView
 *
 * Props:
 * - columns: [{ key, label, render? }]
 * - rows: array
 * - loading: bool
 * - error: string|null
 * - page: number
 * - totalPages: number
 * - onPageChange: fn(newPage)
 * - pageSize: number (for Sr.No calculation)
 * - actions: function(row) => ReactNode (optional actions column)
 * - emptyMessage: string
 */
export default function TableView({
  columns = [],
  rows = [],
  loading = false,
  error = null,
  page = 1,
  totalPages = 1,
  onPageChange = () => { },
  pageSize = 10,
  onPageSizeChange = null,
  pageSizeOptions = [10, 20, 30, 50, 100],
  actions = null,
  emptyMessage = "No records",
  rowClassName,
}) {
  const [expandedRows, setExpandedRows] = useState({});

  const toggleRow = (rowKey) => {
    setExpandedRows((prev) => ({ ...prev, [rowKey]: !prev[rowKey] }));
  };

  // Pick up to 4 summary columns for mobile card header/summary, keeping remaining columns expandable
  const summaryColumns = columns.slice(0, 4);
  const detailColumns = columns.slice(4);

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-300 overflow-hidden">
      {loading ? (
        <div className="py-8 text-center text-slate-500 font-medium animate-pulse">Loading data...</div>
      ) : error ? (
        <div className="py-7 text-center text-red-500 bg-red-50 font-medium">Error: {error}</div>
      ) : (
        <>
          {/* Mobile Card View (< md) */}
          <div className="md:hidden divide-y divide-slate-200">
            {rows.length === 0 ? (
              <div className="py-10 px-4 text-center text-slate-500">
                <div className="flex flex-col items-center justify-center space-y-2">
                  <span className="text-lg opacity-50">📂</span>
                  <p className="text-sm">{emptyMessage}</p>
                </div>
              </div>
            ) : (
              rows.map((row, idx) => {
                const rowKey = row.id ?? idx;
                const isExpanded = !!expandedRows[rowKey];
                const customClass = rowClassName ? rowClassName(row) : "";
                const isHighlighted =
                  customClass.includes("bg-gray-200") ||
                  customClass.includes("bg-slate-200") ||
                  customClass.includes("highlight");

                return (
                  <div
                    key={rowKey}
                    id={isHighlighted ? "highlighted-employee-row-mobile" : undefined}
                    className={`p-3.5 space-y-3 transition-colors ${customClass}`}
                  >
                    <div className="grid grid-cols-2 gap-x-3 gap-y-2">
                      {summaryColumns.map((col, cIdx) => {
                        const val = col.render ? col.render(row, idx) : (row[col.key] ?? "");
                        return (
                          <div
                            key={col.key}
                            className={cIdx === 0 && summaryColumns.length > 2 ? "col-span-2" : "min-w-0"}
                          >
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                              {col.label}
                            </div>
                            <div className="text-sm font-medium text-slate-800 break-words mt-0.5">
                              {val === "" || val === null || val === undefined ? "-" : val}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {detailColumns.length > 0 && isExpanded && (
                      <div className="pt-2.5 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-slate-50/70 rounded-lg p-2.5">
                        {detailColumns.map((col) => {
                          const val = col.render ? col.render(row, idx) : (row[col.key] ?? "");
                          return (
                            <div key={col.key} className="min-w-0">
                              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                {col.label}
                              </div>
                              <div className="text-xs font-medium text-slate-700 break-words mt-0.5">
                                {val === "" || val === null || val === undefined ? "-" : val}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {(actions || detailColumns.length > 0) && (
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                        {detailColumns.length > 0 ? (
                          <button
                            type="button"
                            onClick={() => toggleRow(rowKey)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 py-1 px-2 rounded-md hover:bg-blue-50 transition-colors"
                          >
                            {isExpanded ? (
                              <>
                                <ChevronUp className="w-3.5 h-3.5" />
                                <span>Less details</span>
                              </>
                            ) : (
                              <>
                                <ChevronDown className="w-3.5 h-3.5" />
                                <span>More details ({detailColumns.length})</span>
                              </>
                            )}
                          </button>
                        ) : (
                          <span />
                        )}

                        {actions && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {actions(row)}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Desktop Table View (md+) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="min-w-full text-sm whitespace-nowrap">
              <thead className="bg-gray-200 border-b border-slate-300">
                <tr>
                  {columns.map(col => (
                    <th key={col.key} className="py-3.5 px-4 text-left font-semibold text-black uppercase tracking-wider text-xs">
                      {col.label}
                    </th>
                  ))}
                  {actions && <th className="py-3.5 px-4 text-center font-semibold text-black uppercase tracking-wider text-xs">Actions</th>}
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={columns.length + (actions ? 1 : 0)} className="py-10 text-center text-slate-500">
                      <div className="flex flex-col items-center justify-center space-y-2">
                        <span className="text-lg opacity-50">📂</span>
                        <p>{emptyMessage}</p>
                      </div>
                    </td>
                  </tr>
                ) : rows.map((row, idx) => {
                  const customClass = rowClassName ? rowClassName(row) : "";
                  const isHighlighted = customClass.includes("bg-gray-200") || customClass.includes("bg-slate-200") || customClass.includes("highlight");
                  return (
                    <tr
                      key={row.id ?? idx}
                      id={isHighlighted ? "highlighted-employee-row" : undefined}
                      className={`hover:bg-slate-50/80 transition-colors ${customClass}`}
                    >
                    {columns.map(col => (
                      <td key={col.key} className="py-3 px-4 text-left text-slate-800">
                        {col.render ? col.render(row, idx) : (row[col.key] ?? "")}
                      </td>
                    ))}

                    {actions && (
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-center text-center gap-2">
                          {actions(row)}
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="px-4 py-3 border-t border-slate-200 bg-slate-50/50 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 flex-wrap">
              <div className="text-sm font-medium text-slate-500">
                Page <span className="text-slate-800 font-semibold">{page}</span> of <span className="text-slate-800 font-semibold">{totalPages}</span>
              </div>

              {onPageSizeChange && (
                <div className="flex items-center gap-1.5 text-xs text-slate-500">
                  <span>Show</span>
                  <select
                    value={pageSize}
                    onChange={(e) => onPageSizeChange(Number(e.target.value))}
                    className="px-2 py-1 bg-white border border-slate-200 rounded-md text-xs font-semibold text-slate-700 outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 cursor-pointer"
                  >
                    {pageSizeOptions.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                  <span>per page</span>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => onPageChange(Math.max(1, page - 1))}
                disabled={page === 1}
                className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40 disabled:cursor-not-allowed transition-all shadow-sm"
                aria-label="Previous page"
              >
                <MdOutlineNavigateBefore className="w-5 h-5" />
              </button>

              <button
                onClick={() => onPageChange(Math.min(totalPages, page + 1))}
                disabled={page === totalPages}
                className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40 disabled:cursor-not-allowed transition-all shadow-sm"
                aria-label="Next page"
              >
                <MdOutlineNavigateNext className="w-5 h-5" />
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
