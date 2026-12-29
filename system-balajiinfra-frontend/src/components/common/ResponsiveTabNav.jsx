import React from "react";

/**
 * ResponsiveTabNav
 * Renders an accessible native <select> dropdown on small screens (< md)
 * and horizontal pill tabs on medium+ screens (md:flex).
 *
 * Props:
 * - tabs: Array<{ id: string, label: string, icon?: React.ComponentType<{ className?: string }> }>
 * - activeTab: string
 * - onChange: (tabId: string) => void
 * - label?: string (accessible label for mobile dropdown)
 * - className?: string
 */
export default function ResponsiveTabNav({
  tabs = [],
  activeTab,
  onChange,
  label = "Section navigation",
  className = "",
}) {
  if (!tabs.length) return null;

  return (
    <div className={className}>
      {/* Mobile & small tablet: accessible select dropdown */}
      <div className="md:hidden w-full">
        <label className="sr-only">{label}</label>
        <select
          aria-label={label}
          value={activeTab}
          onChange={(e) => onChange(e.target.value)}
          className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-800 shadow-xs focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
        >
          {tabs.map((tab) => (
            <option key={tab.id} value={tab.id}>
              {tab.label}
            </option>
          ))}
        </select>
      </div>

      {/* Desktop & tablet (md+): horizontal pill tabs */}
      <div
        role="tablist"
        aria-label={label}
        className="hidden md:flex flex-wrap items-center gap-1.5 bg-slate-100 p-1.5 rounded-xl border border-slate-200 w-full"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onChange(tab.id)}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                isActive
                  ? "bg-white text-blue-600 shadow-sm border border-slate-200"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/50"
              }`}
            >
              {Icon && <Icon className="w-4 h-4 shrink-0" />}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
