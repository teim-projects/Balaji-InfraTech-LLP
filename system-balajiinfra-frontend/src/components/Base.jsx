import React from "react";

export default function Base({
  title = "Page",
  breadcrumb = null,
  noPadding = false,
  children,
}) {
  return (
    <div className="relative h-full flex">
      {/* Main content area */}
      <div className="flex-1 flex flex-col transition-all duration-300 overflow-hidden">
        {/* Header */}
        {title && (
          <div className="flex items-center justify-between px-3 sm:px-6 pt-3 sm:pt-5 pb-1 bg-transparent">
            <div className="min-w-0">
              <h2 className="text-xl sm:text-2xl font-semibold text-slate-800 truncate">{title}</h2>
            </div>
          </div>
        )}

        {/* Content area */}
        <div className={`flex-1 ${noPadding ? "p-0" : "px-3 sm:px-6 py-3 sm:py-6"} overflow-y-auto overflow-x-hidden`}>
          {children}
        </div>
      </div>
    </div>
  );
}
