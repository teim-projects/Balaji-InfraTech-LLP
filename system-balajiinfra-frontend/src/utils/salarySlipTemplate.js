export function getDefaultSalarySlipTemplate(companyObj = null) {
  return {
    companyName: companyObj?.name || "BALAJI RENEW INFRATECH LLP",
    companyAddress:
      companyObj?.address ||
      "Plot no 9, Ambika Colony, Janata Raja Chouk, Nandurbar, Maharashtra 425412",
    slipTitle: "Monthly Salary Slip",
    headerBgColor: "#d9d9d9",
    leftSignature: "Signature of the Employee..................................",
    rightSignature: "Director.............................................",
    earningsFields: [
      { key: "basic", label: "Basic", enabled: true },
      { key: "hra", label: "H.R.A", enabled: true },
      { key: "transport", label: "Transport", enabled: true },
      { key: "cca", label: "CCA/Site A", enabled: true },
      { key: "incentive", label: "Incentive", enabled: true },
      { key: "bonus", label: "Bonus", enabled: true },
      { key: "leaveEnc", label: "Leave Encashment", enabled: true },
      { key: "daDiff", label: "DA Diff", enabled: true },
    ],
    deductionFields: [
      { key: "pf", label: "Provident Fund", enabled: true },
      { key: "esi", label: "E.S.I", enabled: true },
      { key: "canteen", label: "Canteen", enabled: true },
      { key: "tax", label: "Tax", enabled: true },
      { key: "lwf", label: "LWF", enabled: true },
    ],
    showOtRow: true,
    otLabel: "OT",
  };
}

export function mergeSalarySlipTemplate(companyObj) {
  const defaults = getDefaultSalarySlipTemplate(companyObj);
  const saved = companyObj?.formulas?.salary_slip_template;
  if (!saved || typeof saved !== "object") return defaults;
  return {
    ...defaults,
    ...saved,
    earningsFields:
      Array.isArray(saved.earningsFields) && saved.earningsFields.length > 0
        ? saved.earningsFields
        : defaults.earningsFields,
    deductionFields:
      Array.isArray(saved.deductionFields) && saved.deductionFields.length > 0
        ? saved.deductionFields
        : defaults.deductionFields,
  };
}
