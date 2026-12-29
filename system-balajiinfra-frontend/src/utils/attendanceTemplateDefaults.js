// src/utils/attendanceTemplateDefaults.js
/**
 * Default Attendance & Deduction Template headings (18 columns)
 * matching the standard Balaji Attendance & Deduction Sheet.
 */

export const ATT_GROUP_SPECS = [
  {
    group: "MEMBER DETAILS",
    color: "#475569",
    labels: ["SR.NO", "EMPLOYEE CODE", "EMPLOYEE NAME"],
  },
  {
    group: "ATTENDANCE DATA",
    color: "#2563eb",
    labels: [
      "MANDAY",
      "OT",
      "EXTRA DAY",
      "EXTRA OT",
      "PAYABLE MANDAYS",
      "PAYABLE OT",
      "REMARK",
    ],
  },
  {
    group: "ADD DEDUCTION",
    color: "#e11d48",
    labels: [
      "OTHER",
      "SHOWS & TSHIRT",
      "RASHAN",
      "ROOM RENT",
      "LIGHT BILL",
      "LPG",
      "TOTAL DEDUCTION",
      "EXTRA DEDUCTIONS",
    ],
  },
];

export const DEFAULT_ATTENDANCE_HEADINGS = (() => {
  const list = [];
  let idx = 1;
  for (const spec of ATT_GROUP_SPECS) {
    for (const label of spec.labels) {
      list.push({
        id: `att_col_${idx}`,
        label,
        group: spec.group,
        color: spec.color,
      });
      idx += 1;
    }
  }
  return list;
})();

export function getAttColColor(col) {
  if (col?.color && /^#[0-9a-f]{6}$/i.test(col.color)) return col.color;
  const g = (col?.group || "").toUpperCase();
  if (g.includes("MEMBER")) return "#475569";
  if (g.includes("ATTENDANCE")) return "#2563eb";
  if (g.includes("DEDUCTION")) return "#e11d48";
  return "#2563eb";
}
