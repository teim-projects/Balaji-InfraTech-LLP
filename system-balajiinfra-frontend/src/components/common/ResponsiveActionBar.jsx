import React, { useState, useRef, useEffect } from "react";
import { MoreVertical } from "lucide-react";

/**
 * ResponsiveActionBar
 * Shows primary actions inline and collapses secondary actions into an accessible
 * "More Actions" dropdown menu on mobile (< sm / < md) while keeping all actions
 * visible inline on larger screens.
 *
 * Each action item:
 * {
 *   id: string,
 *   label: string,
 *   icon?: React.ReactNode,
 *   onClick: () => void,
 *   disabled?: boolean,
 *   hidden?: boolean,
 *   primary?: boolean, // stays visible on mobile
 *   className?: string, // desktop/inline button styling
 *   danger?: boolean,
 *   title?: string,
 * }
 */
export default function ResponsiveActionBar({
  actions = [],
  className = "",
  moreLabel = "More Actions",
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  const visibleActions = actions.filter((a) => !a.hidden);
  const primaryActions = visibleActions.filter((a) => a.primary);
  const secondaryActions = visibleActions.filter((a) => !a.primary);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, [menuOpen]);

  if (!visibleActions.length) return null;

  return (
    <div className={`flex flex-wrap items-center gap-2 ${className}`}>
      {/* Desktop / Tablet (md+): render all actions inline */}
      <div className="hidden md:flex flex-wrap items-center gap-2">
        {visibleActions.map((action) => (
          <button
            key={action.id}
            type="button"
            onClick={action.onClick}
            disabled={action.disabled}
            title={action.title || action.label}
            className={
              action.className ||
              "inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            }
          >
            {action.icon}
            <span>{action.label}</span>
          </button>
        ))}
      </div>

      {/* Mobile (< md): show primary actions + More Actions dropdown for secondary */}
      <div className="flex md:hidden flex-wrap items-center gap-2 w-full sm:w-auto">
        {primaryActions.map((action) => (
          <button
            key={action.id}
            type="button"
            onClick={action.onClick}
            disabled={action.disabled}
            title={action.title || action.label}
            className={
              action.className ||
              "inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            }
          >
            {action.icon}
            <span>{action.label}</span>
          </button>
        ))}

        {secondaryActions.length > 0 && (
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition-colors"
            >
              <MoreVertical className="w-4 h-4" />
              <span>{primaryActions.length === 0 ? "Actions" : moreLabel}</span>
            </button>

            {menuOpen && (
              <div
                role="menu"
                className="absolute right-0 mt-1.5 w-56 max-w-[85vw] rounded-xl border border-slate-200 bg-white shadow-lg py-1.5 z-50"
              >
                {secondaryActions.map((action) => (
                  <button
                    key={action.id}
                    type="button"
                    role="menuitem"
                    disabled={action.disabled}
                    onClick={() => {
                      setMenuOpen(false);
                      action.onClick?.();
                    }}
                    className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 text-left text-xs font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                      action.danger
                        ? "text-red-600 hover:bg-red-50"
                        : "text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    {action.icon && <span className="shrink-0">{action.icon}</span>}
                    <span className="truncate">{action.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
