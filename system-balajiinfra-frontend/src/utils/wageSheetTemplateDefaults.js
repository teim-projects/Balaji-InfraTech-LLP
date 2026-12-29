/**
 * Default 70-column Wage Sheet template matching the exact IRN Wage Sheet headings & groups.
 */
const TEMPLATE_GROUPS = [
  {
    group: "MEMBER DETAILS",
    color: "#475569",
    labels: [
      "S.NO.",
      "EMP Code",
      "NAME",
      "FATHER NAME",
      "SEX",
      "ADDRESS",
      "DOB",
      "DOJ",
      "ADHAR NO.",
      "BANK NAME",
      "A/C NO.",
      "IFSC CODE",
      "UAN NO.",
      "ESIC NO",
      "MOBILE NO",
      "NOMINEE",
      "Department",
      "Designation",
      "CATEGORY",
    ],
  },
  {
    group: "DAYS DATA",
    color: "#2563eb",
    labels: [
      "Calc Days",
      "Work Days",
      "C Off",
      "PH",
      "Paid Days",
      "OT Hrs",
      "Arrear Pay",
      "Canteen",
      "Advance",
      "Other Ded",
    ],
  },
  {
    group: "RATES (MONTHLY BASE)",
    color: "#d97706",
    labels: [
      "Basic",
      "HRA",
      "CCA/Site",
      "Att Bonus",
      "Bonus",
      "Leave Enc",
      "Gross Salary",
      "Transport",
      "PF 13%",
      "ESIC 3.25%",
      "Uniform",
      "Services 7%",
      "CTC",
      "Per Day CTC",
      "Site Paid Rate",
      "Site Bill Rate",
    ],
  },
  {
    group: "EARNINGS",
    color: "#059669",
    labels: [
      "Basic",
      "HRA",
      "CCA/Site",
      "Incentive",
      "Bonus",
      "Leave Enc",
      "Transport",
      "Site Allow",
      "Arrear Pay",
      "Gross Earning",
    ],
  },
  {
    group: "DEDUCTIONS",
    color: "#e11d48",
    labels: [
      "PF 12%",
      "ESIC 0.75%",
      "P.Tax",
      "Advance",
      "Other Ded",
      "Canteen",
      "LWF",
      "Total Ded",
      "Net Salary",
    ],
  },
  {
    group: "BILLING SUMMARY",
    color: "#7c3aed",
    labels: [
      "PF @13%",
      "ESIC @3.25%",
      "LWF",
      "Uniform",
      "Admin Rate (7%)",
      "Billing CTC",
    ],
  },
];

let colCounter = 1;
export const DEFAULT_WAGESHEET_HEADINGS = TEMPLATE_GROUPS.flatMap((g) =>
  g.labels.map((label) => ({
    id: `ws_col_${colCounter++}`,
    label,
    group: g.group,
    color: g.color,
  }))
);

export const DEFAULT_GROUP_COLORS = Object.fromEntries(
  TEMPLATE_GROUPS.map((g) => [g.group, g.color])
);

export const getColColor = (col) =>
  col?.color || DEFAULT_GROUP_COLORS[col?.group] || "#4f46e5";

/**
 * Resolve dynamic percentage labels for standard Wage Sheet columns
 * based on the selected company's billing & formula configuration.
 */
export const resolveTemplateHeaderLabel = (col, companyObj, wageFormulas = {}) => {
  if (!col) return "";
  const label = String(col.label || "");

  const pfEr =
    companyObj?.pf !== null && companyObj?.pf !== undefined && companyObj?.pf !== ""
      ? parseFloat(companyObj.pf)
      : parseFloat(wageFormulas.pf_employer_pct) || 13;
  const esicEr =
    companyObj?.esic !== null && companyObj?.esic !== undefined && companyObj?.esic !== ""
      ? parseFloat(companyObj.esic)
      : parseFloat(wageFormulas.esic_employer_pct) || 3.25;
  const adminPct =
    companyObj?.admin_charge !== null && companyObj?.admin_charge !== undefined && companyObj?.admin_charge !== ""
      ? parseFloat(companyObj.admin_charge)
      : parseFloat(wageFormulas.service_charge_pct) || 7;
  const pfEe = parseFloat(wageFormulas.pf_employee_pct) || 12;
  const esicEe = parseFloat(wageFormulas.esic_employee_pct) || 0.75;

  if (col.id === "ws_col_38" && /^pf\s*[\d.]+%?$/i.test(label.trim())) return `PF ${pfEr}%`;
  if (col.id === "ws_col_39" && /^esic\s*[\d.]+%?$/i.test(label.trim())) return `ESIC ${esicEr}%`;
  if (col.id === "ws_col_41" && /^services\s*[\d.]+%?$/i.test(label.trim())) return `Services ${adminPct}%`;
  if (col.id === "ws_col_56" && /^pf\s*[\d.]+%?$/i.test(label.trim())) return `PF ${pfEe}%`;
  if (col.id === "ws_col_57" && /^esic\s*[\d.]+%?$/i.test(label.trim())) return `ESIC ${esicEe}%`;
  if (col.id === "ws_col_65" && /^pf\s*@?\s*[\d.]+%?$/i.test(label.trim())) return `PF @${pfEr}%`;
  if (col.id === "ws_col_66" && /^esic\s*@?\s*[\d.]+%?$/i.test(label.trim())) return `ESIC @${esicEr}%`;
  if (col.id === "ws_col_69" && /^admin rate\s*\([\d.]+%?\)$/i.test(label.trim())) return `Admin Rate (${adminPct}%)`;

  return label;
};
