import ExcelJS from "exceljs";

/**
 * Export employees to an Excel workbook matching the exact Master RBU
 * "Contract Worker Upload Report" format (Calibri 10pt, #00B050 green headers,
 * Quick Instructions, separate reference sheets, and Data Validation dropdowns).
 */
export async function exportEmployeesMasterRbuExcel(
  employees = [],
  companiesList = [],
  fileName = "Employees_Master_Report.xlsx"
) {
  const workbook = new ExcelJS.Workbook();
  const ws = workbook.addWorksheet("Details");

  const thinBorder = {
    top: { style: "thin", color: { argb: "FF000000" } },
    left: { style: "thin", color: { argb: "FF000000" } },
    bottom: { style: "thin", color: { argb: "FF000000" } },
    right: { style: "thin", color: { argb: "FF000000" } },
  };

  // Rows 1-4: Title & Quick Instructions (exact Calibri 10pt)
  const r1 = ws.addRow(["Contract Worker Upload Report"]);
  r1.getCell(1).font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF000000" } };

  const r2 = ws.addRow(["Quick Instructions"]);
  r2.getCell(1).font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF000000" } };

  const r3 = ws.addRow(["*Prepare separate upload sheet for separate contractors"]);
  r3.getCell(1).font = { name: "Calibri", size: 10, bold: false, color: { argb: "FF000000" } };

  const r4 = ws.addRow(["*Select values from drop down whereever list is available"]);
  r4.getCell(1).font = { name: "Calibri", size: 10, bold: false, color: { argb: "FF000000" } };

  // Row 5: Exact 46 Headers
  const headers = [
    { label: "Employee ID*", bold: false, width: 14 },
    { label: "Current Biometric ID*", bold: true, width: 22 },
    { label: "Salutation*", bold: false, width: 12 },
    { label: "First Name*", bold: true, width: 16 },
    { label: "Middle Name", bold: true, width: 16 },
    { label: "Last Name*", bold: true, width: 16 },
    { label: "Gender*", bold: false, width: 14 },
    { label: "Blood Group", bold: false, width: 13 },
    { label: "Date Of Birth*(dd/mm/yyyy)", bold: false, width: 26 },
    { label: "Date Of Join*(dd/mm/yyyy)", bold: false, width: 26 },
    { label: "Job Location*", bold: false, width: 20 },
    { label: "Department*", bold: false, width: 18 },
    { label: "Designation*", bold: false, width: 18 },
    { label: "Grade*", bold: false, width: 12 },
    { label: "PayGradematrix*", bold: false, width: 28 },
    { label: "Employee Type*", bold: false, width: 22 },
    { label: "Working Hr Per Day*", bold: false, width: 20 },
    { label: "Holiday Group*", bold: false, width: 16 },
    { label: "Week Off Defination", bold: false, width: 20 },
    { label: "Current Shift*", bold: false, width: 20 },
    { label: "PF Number*", bold: false, width: 16 },
    { label: "PF UAN*", bold: false, width: 16 },
    { label: "ESIC No*", bold: false, width: 16 },
    { label: "PAN Number*", bold: false, width: 15 },
    { label: "LIN Number", bold: false, width: 14 },
    { label: "Aadhar Number*", bold: false, width: 18 },
    { label: "Mobile Number*", bold: false, width: 16 },
    { label: "Marital Status", bold: false, width: 15 },
    { label: "Anniversary Date (dd/mm/yyyy)", bold: false, width: 28 },
    { label: "Emergency Contact Person", bold: false, width: 25 },
    { label: "Emergency Contact No", bold: false, width: 22 },
    { label: "Reporting to", bold: false, width: 18 },
    { label: "Current Address Line 1", bold: false, width: 26 },
    { label: "Current Address Line 2", bold: false, width: 22 },
    { label: "Current Address State", bold: false, width: 22 },
    { label: "Current Address City", bold: false, width: 20 },
    { label: "Current Address Pincode", bold: false, width: 22 },
    { label: "Permanent Address Line 1", bold: false, width: 26 },
    { label: "Permanent Address Line 2", bold: false, width: 22 },
    { label: "Permanent State", bold: false, width: 18 },
    { label: "Permanent Address City", bold: false, width: 22 },
    { label: "Permanent Address Pincode", bold: false, width: 24 },
    { label: "Bank Name", bold: false, width: 26 },
    { label: "Bank Account Number", bold: false, width: 22 },
    { label: "Bank IFSC Code", bold: false, width: 18 },
    { label: "Employee Name in Bank", bold: true, width: 28 },
  ];

  const headerRow = ws.addRow(headers.map((h) => h.label));
  headerRow.height = 22;
  headers.forEach((h, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.font = {
      name: "Calibri",
      size: 10,
      bold: h.bold,
      color: { argb: "FFFFFFFF" },
    };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF00B050" },
    };
    cell.alignment = { vertical: "middle", horizontal: "left" };
    cell.border = thinBorder;
    ws.getColumn(idx + 1).width = h.width;
  });

  // Helper to format YYYY-MM-DD -> dd/mm/yyyy
  const fmtDate = (d) => {
    if (!d) return "";
    const s = String(d).trim();
    const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return `${m[3]}/${m[2]}/${m[1]}`;
    return s;
  };

  // Populate Employee Data Rows (Row 6+)
  employees.forEach((emp, idx) => {
    const parts = String(emp.name || "").trim().split(/\s+/).filter(Boolean);
    const firstName = parts[0] || "";
    const lastName = parts.length >= 2 ? parts[parts.length - 1] : "";
    const middleName =
      parts.length >= 3
        ? parts.slice(1, -1).join(" ")
        : emp.father_or_husband_name || "";

    const compName =
      typeof emp.company === "object"
        ? emp.company?.name || ""
        : companiesList.find((c) => String(c.id) === String(emp.company))?.name ||
          emp.company ||
          "";

    const genderStr =
      emp.sex === "Female"
        ? "2 Female"
        : emp.sex === "Other"
          ? "3 Transgender"
          : "1 Male";

    const rowNum = 6 + idx;
    const rowValues = [
      idx + 1,
      emp.balaji_emp_code || "",
      emp.salutation || "Mr.",
      firstName,
      middleName,
      lastName,
      genderStr,
      "",
      fmtDate(emp.dob),
      fmtDate(emp.doj),
      compName,
      emp.department || "",
      emp.designation || "",
      "1 L1",
      emp.category || "Skilled",
      "9 Contactor Workers",
      "12HR",
      "4 Dhule",
      "4 Sunday",
      "11 G Shift (Dhule)",
      emp.uan_no || "",
      emp.uan_no || "",
      emp.esic_no || "",
      emp.pan_number || "",
      "",
      emp.adhar_no || "",
      emp.mobile_no || "",
      emp.marital_status || "Not Married",
      "",
      emp.nominee_name || emp.father_or_husband_name || "",
      emp.emergency_contact_no || emp.mobile_no || "",
      "",
      emp.current_address_line1 || "",
      emp.current_address_line2 || "",
      emp.current_address_state || "Maharashtra",
      emp.current_address_city || compName || "",
      emp.current_address_pincode || "",
      emp.permanent_address_line1 || emp.current_address_line1 || "",
      emp.permanent_address_line2 || emp.current_address_line2 || "",
      emp.permanent_address_state || emp.current_address_state || "Maharashtra",
      emp.permanent_address_city || emp.current_address_city || compName || "",
      emp.permanent_address_pincode || emp.current_address_pincode || "",
      emp.bank_name || "",
      emp.account_no || "",
      emp.ifsc_code || "",
      emp.bank_holder_name || { formula: `TRIM(D${rowNum}&" "&E${rowNum}&" "&F${rowNum})`, result: emp.name || "" },
    ];

    const dataRow = ws.addRow(rowValues);
    dataRow.eachCell({ includeEmpty: true }, (cell) => {
      cell.font = { name: "Calibri", size: 10, color: { argb: "FF000000" } };
      cell.border = thinBorder;
    });
  });

  // ── Separate Master Reference Sheets ────────────────────────────────────────
  const addRefSheet = (sheetName, rows) => {
    const s = workbook.addWorksheet(sheetName);
    rows.forEach((r) => s.addRow(r));
    return s;
  };

  addRefSheet("Gender", [
    [null, null],
    [null, "1 Male"],
    [null, "2 Female"],
    [null, "3 Transgender"],
  ]);

  const uniqueCompanies = Array.from(
    new Set([
      ...companiesList.map((c) => c.name).filter(Boolean),
      ...employees
        .map((e) => (typeof e.company === "object" ? e.company?.name : ""))
        .filter(Boolean),
      "5 RBU Dhule",
    ])
  );
  addRefSheet("Office", [
    [null, null, null],
    ...uniqueCompanies.map((c, i) => [null, i + 1, c]),
  ]);

  const uniqueDepts = Array.from(
    new Set([
      "4 Production",
      "9 Maintenance",
      "10 NDT",
      "11 Quality",
      "12 Process Control",
      ...employees.map((e) => e.department).filter(Boolean),
    ])
  );
  addRefSheet("Department", [
    [null, null, null],
    ...uniqueDepts.map((d, i) => [null, i + 1, d]),
  ]);

  const uniqueDesigs = Array.from(
    new Set([
      "15 ShiftIncharge",
      "16 ShiftSupervisor",
      "17 JuniorEngineer",
      "18 Engineer",
      "19 SeniorEngineer",
      "ITI",
      "Diploma",
      "Technician",
      "Helper",
      ...employees.map((e) => e.designation).filter(Boolean),
    ])
  );
  addRefSheet("Designation", [
    [null, null, null],
    ...uniqueDesigs.map((d, i) => [null, i + 1, d]),
  ]);

  addRefSheet("Grade", [
    [null, null, null],
    [null, 1, "1 L1"],
    [null, 3, "3 L2"],
    [null, 4, "4 L3"],
    [null, 5, "5 L4"],
    [null, 6, "6 NA"],
  ]);

  addRefSheet("PayGradeMatrix", [
    [null, null, null],
    [null, 21, "Skilled"],
    [null, 22, "Semi-Skilled"],
    [null, 23, "Unskilled"],
    [null, 24, "21 Dhule_10Th - Semi-Skilled"],
    [null, 25, "23 Dhule_Diploma - Skilled-1"],
    [null, 26, "25 Dhule_ITI - Skilled"],
  ]);

  addRefSheet("EmployeeType", [
    [null, null, null],
    [null, 9, "9 Contactor Workers"],
  ]);

  addRefSheet("HolidayGroup", [
    [null, null, null],
    [null, 4, "4 Dhule"],
  ]);

  addRefSheet("WeeklyOff", [
    [null, null],
    [null, "4 Sunday"],
  ]);

  addRefSheet("Data", [
    [null, null],
    [9, "9 M Shift (Dhule)"],
    [10, "10 A Shift (Dhule)"],
    [11, "11 G Shift (Dhule)"],
    [12, "12 C Shift (Dhule)"],
    [21, "21 B Shift (Dhule)"],
  ]);

  addRefSheet("ConstantData", [
    [null, null, null, null, null, null, null],
    [null, null, "Married", null, "A+", "Yes", "Mr."],
    [null, null, "Not Married", null, "A-", "No", "Mrs."],
    [null, null, "Divorcee", null, "B+", null, "Ms."],
    [null, null, "Widow/Widower", null, "B-", null, null],
    [null, null, null, null, "AB+", null, null],
    [null, null, null, null, "AB-", null, null],
    [null, null, null, null, "O+", null, null],
    [null, null, null, null, "O-", null, null],
  ]);

  // ── Data Validations (Dropdowns on Details rows 6..500) ─────────────────────
  const maxRow = Math.max(500, employees.length + 50);
  const addListValidation = (colLetter, formula) => {
    ws.dataValidations.add(`${colLetter}6:${colLetter}${maxRow}`, {
      type: "list",
      allowBlank: true,
      formulae: [formula],
    });
  };

  addListValidation("C", "=ConstantData!$G$2:$G$4");
  addListValidation("G", "=Gender!$B$2:$B$4");
  addListValidation("H", "=ConstantData!$E$2:$E$9");
  addListValidation("K", `=Office!$C$2:$C$${uniqueCompanies.length + 1}`);
  addListValidation("L", `=Department!$C$2:$C$${uniqueDepts.length + 1}`);
  addListValidation("M", `=Designation!$C$2:$C$${uniqueDesigs.length + 1}`);
  addListValidation("N", "=Grade!$C$2:$C$6");
  addListValidation("O", "=PayGradeMatrix!$C$2:$C$7");
  addListValidation("P", "=EmployeeType!$C$2:$C$2");
  addListValidation("R", "=HolidayGroup!$C$2:$C$2");
  addListValidation("S", "=WeeklyOff!$B$2:$B$2");
  addListValidation("T", "=Data!$B$2:$B$6");
  addListValidation("AB", "=ConstantData!$C$2:$C$5");

  // Write & Trigger Download
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.URL.revokeObjectURL(url);
}
