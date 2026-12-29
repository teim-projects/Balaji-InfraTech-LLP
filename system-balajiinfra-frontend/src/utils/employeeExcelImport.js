import * as XLSX from "xlsx";

/**
 * Parse an Excel/CSV file into employee payload objects for /payroll/employee-details/bulk-import/.
 * When forcedCompanyId is provided, every imported employee is assigned to that company ID.
 */
export function parseEmployeesFromExcelFile(file, forcedCompanyId = null) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = (evt) => {
      try {
        const data = new Uint8Array(evt.target.result);
        const workbook = XLSX.read(data, { type: "array", cellDates: true });

        let selectedSheetName = workbook.SheetNames[0];
        for (const sName of workbook.SheetNames) {
          const lower = sName.toLowerCase();
          if (lower.includes("detail") || lower.includes("master") || lower.includes("employee")) {
            selectedSheetName = sName;
            break;
          }
        }

        const sheet = workbook.Sheets[selectedSheetName];
        const rowsJson = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });

        if (!rowsJson || rowsJson.length < 2) {
          resolve({ empty: true, employees: [] });
          return;
        }

        let headerIdx = -1;
        for (let i = 0; i < Math.min(15, rowsJson.length); i++) {
          const rowText = rowsJson[i].map((c) => String(c).toLowerCase()).join(" ");
          if (
            (rowText.includes("first name") || rowText.includes("name") || rowText.includes("emp code")) &&
            (rowText.includes("biometric") || rowText.includes("emp") || rowText.includes("employee id") || rowText.includes("adhar") || rowText.includes("bank"))
          ) {
            headerIdx = i;
            break;
          }
        }

        if (headerIdx === -1) {
          for (let i = 0; i < Math.min(15, rowsJson.length); i++) {
            const rowText = rowsJson[i].map((c) => String(c).toLowerCase()).join(" ");
            if (rowText.includes("name") || rowText.includes("code") || rowText.includes("adhar")) {
              headerIdx = i;
              break;
            }
          }
        }

        if (headerIdx === -1) headerIdx = 0;

        const headers = rowsJson[headerIdx].map((h) => String(h || "").trim().toLowerCase());
        const clean = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");

        const getCol = (targetNames) => {
          for (const t of targetNames) {
            const cleanT = clean(t);
            const idx = headers.findIndex((h) => clean(h) === cleanT);
            if (idx !== -1) return idx;
          }
          for (const t of targetNames) {
            const cleanT = clean(t);
            const idx = headers.findIndex((h) => clean(h).includes(cleanT));
            if (idx !== -1) return idx;
          }
          return -1;
        };

        const colBiometric = getCol(["current biometric id", "biometric id", "biometric"]);
        const colEmpId = getCol(["balaji emp code", "employee code", "emp code", "employee id", "code"]);
        const colSalutation = getCol(["salutation", "title"]);
        const colFirstName = getCol(["first name", "firstname"]);
        const colMiddleName = getCol(["middle name", "middlename"]);
        const colLastName = getCol(["last name", "lastname", "surname"]);
        const colFullName = getCol(["employee name", "emp name", "full name", "name"]);
        const colFatherName = getCol(["father name", "father / husband name", "father"]);
        const colGender = getCol(["gender", "sex"]);
        const colDob = getCol(["date of birth", "dob", "birth"]);
        const colDoj = getCol(["date of join", "date of joining", "doj", "joining"]);
        const colLocation = getCol(["job location", "location", "company", "company name"]);
        const colDept = getCol(["department", "dept"]);
        const colDesig = getCol(["designation", "desig", "role"]);
        const colCategory = getCol(["paygradematrix", "grade", "category", "skill category", "skill"]);
        const colUan = getCol(["pf uan", "uan no", "uan"]);
        const colEsic = getCol(["esic no", "esic"]);
        const colPan = getCol(["pan number", "pan no", "pan"]);
        const colAdhar = getCol(["aadhar number", "aadhar no", "adhar no", "aadhar", "adhar", "uid"]);
        const colMobile = getCol(["mobile number", "mobile no", "mobile", "phone", "contact"]);
        const colEmail = getCol(["email", "email id", "email address", "mail"]);
        const colMarital = getCol(["marital status", "marital"]);
        const colEmergPerson = getCol(["emergency contact person", "emergency contact name", "nominee name", "nominee"]);
        const colEmergNo = getCol(["emergency contact no", "emergency contact number", "emergency no"]);
        const colBlood = getCol(["blood group", "blood"]);
        const colGrade = getCol(["grade"]);
        const colEmpType = getCol(["employee type"]);
        const colWorkHr = getCol(["working hr per day", "working hr", "working hours"]);
        const colHolidayGroup = getCol(["holiday group"]);
        const colWeekOff = getCol(["week off defination", "week off definition", "week off"]);
        const colShift = getCol(["current shift", "shift"]);
        const colLin = getCol(["lin number", "lin"]);
        const colReporting = getCol(["reporting to", "reporting"]);
        const colQual = getCol(["qualification", "degree"]);

        const colCurrAdd1 = getCol(["current address line 1", "current address line1", "current address", "add.", "address"]);
        const colCurrAdd2 = getCol(["current address line 2", "current address line2"]);
        const colCurrCity = getCol(["current address city", "current city"]);
        const colCurrState = getCol(["current address state", "current state"]);
        const colCurrPin = getCol(["current address pincode", "current pincode"]);

        const colPermAdd1 = getCol(["permanent address line 1", "permanent address line1", "permanent address"]);
        const colPermAdd2 = getCol(["permanent address line 2", "permanent address line2"]);
        const colPermCity = getCol(["permanent address city", "permanent city"]);
        const colPermState = getCol(["permanent state", "permanent address state"]);
        const colPermPin = getCol(["permanent address pincode", "permanent pincode"]);

        const colBank = getCol(["bank name", "bank"]);
        const colAcc = getCol(["bank account number", "account number", "a/c no", "account no"]);
        const colIfsc = getCol(["bank ifsc code", "ifsc code", "ifsc"]);
        const colBankHolder = getCol(["employee name in bank", "bank holder name", "holder name"]);

        const colBasic = getCol(["basic", "basic rate"]);
        const colHra = getCol(["hra"]);
        const colCca = getCol(["cca / site allowance", "cca", "site allowance"]);
        const colAttBonus = getCol(["attendance bonus"]);
        const colBonus = getCol(["bonus"]);
        const colLeave = getCol(["leave encashment"]);
        const colGross = getCol(["gross salary", "gross"]);
        const colPf13 = getCol(["pf 13%", "pf (er)", "pf", "provident fund"]);
        const colTransport = getCol(["transport"]);
        const colEsic325 = getCol(["esic 3.25%", "esic (er)"]);
        const colUniform = getCol(["uniform/shoes", "uniform"]);
        const colServices = getCol(["services 7%", "admin charge"]);
        const colCtc = getCol(["ctc"]);
        const colCalcDays = getCol(["calculation days", "days"]);

        const parseDateVal = (raw) => {
          if (!raw) return null;
          if (raw instanceof Date) {
            return !isNaN(raw.getTime()) ? raw.toISOString().split("T")[0] : null;
          }
          if (typeof raw === "number") {
            const d = new Date(Math.round((raw - 25569) * 86400 * 1000));
            return !isNaN(d.getTime()) ? d.toISOString().split("T")[0] : null;
          }
          const s = String(raw).trim();
          if (!s) return null;
          const dm = s.match(/^(\d{1,2})[\.\/\-](\d{1,2})[\.\/\-](\d{4})$/);
          if (dm) return `${dm[3]}-${dm[2].padStart(2, "0")}-${dm[1].padStart(2, "0")}`;
          const ym = s.match(/^(\d{4})[\.\/\-](\d{1,2})[\.\/\-](\d{1,2})$/);
          if (ym) return `${ym[1]}-${ym[2].padStart(2, "0")}-${ym[3].padStart(2, "0")}`;
          const typo = s.match(/^(\d{1,2})[\.\/\-]?(\d{2})(\d{4})$/);
          if (typo) return `${typo[3]}-${typo[2].padStart(2, "0")}-${typo[1].padStart(2, "0")}`;
          return s || null;
        };

        const parseNum = (val) => {
          if (val === "" || val === null || val === undefined) return 0;
          const num = parseFloat(String(val).replace(/[^0-9.-]/g, ""));
          return isNaN(num) ? 0 : num;
        };

        const employees = [];

        for (let i = headerIdx + 1; i < rowsJson.length; i++) {
          const r = rowsJson[i];
          if (!r || r.length === 0) continue;

          const fName = colFirstName !== -1 ? String(r[colFirstName] || "").trim() : "";
          const mName = colMiddleName !== -1 ? String(r[colMiddleName] || "").trim() : "";
          const lName = colLastName !== -1 ? String(r[colLastName] || "").trim() : "";
          const rawFullName = colFullName !== -1 ? String(r[colFullName] || "").trim() : "";
          const bankHolder = colBankHolder !== -1 ? String(r[colBankHolder] || "").trim() : "";

          let nameVal = [fName, mName, lName].filter(Boolean).join(" ");
          if (!nameVal) nameVal = rawFullName || bankHolder;
          nameVal = nameVal.replace(/\s+/g, " ").trim();

          const bioVal = colBiometric !== -1 ? String(r[colBiometric] || "").trim() : "";
          const empIdVal = colEmpId !== -1 ? String(r[colEmpId] || "").trim() : "";
          const empCodeVal = bioVal || empIdVal;

          if (!nameVal && !empCodeVal) continue;
          if (nameVal.toLowerCase().includes("emp name") || nameVal.toLowerCase().includes("total")) continue;

          let fatherName = colFatherName !== -1 ? String(r[colFatherName] || "").trim() : "";
          if (!fatherName && mName) fatherName = mName;
          if (!fatherName && colEmergPerson !== -1) fatherName = String(r[colEmergPerson] || "").trim();

          const sexVal = colGender !== -1 ? String(r[colGender] || "").trim().toLowerCase() : "male";
          const sex = sexVal.includes("female") || sexVal.includes("2") ? "Female" : "Male";

          let rawDept = colDept !== -1 ? String(r[colDept] || "").trim() : "";
          rawDept = rawDept.replace(/^\d+\s*/, "");

          let rawDesig = colDesig !== -1 ? String(r[colDesig] || "").trim() : "";
          rawDesig = rawDesig.replace(/^\d+\s*/, "");

          let rawCat = colCategory !== -1 ? String(r[colCategory] || "").trim() : "Skilled";
          rawCat = rawCat.replace(/^\d+\s*/, "");
          if (/semiskill/i.test(rawCat)) rawCat = "Semi-Skilled";
          else if (/unskill/i.test(rawCat)) rawCat = "Unskilled";
          else if (/skill/i.test(rawCat)) rawCat = "Skilled";

          let rawLoc = colLocation !== -1 ? String(r[colLocation] || "").trim() : "";
          rawLoc = rawLoc.replace(/^\d+\s*/, "");

          const rawMarital = colMarital !== -1 ? String(r[colMarital] || "").trim().toUpperCase() : "";
          let maritalStatus = "Not Married";
          if (rawMarital === "MARRIED" || rawMarital === "YES") maritalStatus = "Married";

          const qualVal = colQual !== -1 ? String(r[colQual] || "").trim() : "";
          const resolvedQual =
            qualVal ||
            (["ITI", "12TH", "DIPLOMA", "GRADUATE"].some((q) => rawDesig.toUpperCase().includes(q))
              ? rawDesig
              : "");

          const remarksList = [
            colGrade !== -1 && r[colGrade] ? `Grade: ${String(r[colGrade]).trim()}` : null,
            colEmpType !== -1 && r[colEmpType] ? `Type: ${String(r[colEmpType]).trim()}` : null,
            colWorkHr !== -1 && r[colWorkHr] ? `Working Hr: ${String(r[colWorkHr]).trim()}` : null,
            colHolidayGroup !== -1 && r[colHolidayGroup] ? `Holiday Group: ${String(r[colHolidayGroup]).trim()}` : null,
            colWeekOff !== -1 && r[colWeekOff] ? `Week Off: ${String(r[colWeekOff]).trim()}` : null,
            colShift !== -1 && r[colShift] ? `Shift: ${String(r[colShift]).trim()}` : null,
            colBlood !== -1 && r[colBlood] ? `Blood: ${String(r[colBlood]).trim()}` : null,
            colLin !== -1 && r[colLin] ? `LIN: ${String(r[colLin]).trim()}` : null,
            colReporting !== -1 && r[colReporting] ? `Reporting: ${String(r[colReporting]).trim()}` : null,
          ].filter(Boolean);

          const remark = remarksList.join(" | ") || undefined;

          const curr1 = colCurrAdd1 !== -1 ? String(r[colCurrAdd1] || "").trim() : "";
          const perm1 = colPermAdd1 !== -1 ? String(r[colPermAdd1] || "").trim() : "";
          const isPermSame = Boolean(curr1 && perm1 && curr1.toLowerCase() === perm1.toLowerCase());

          const calcDays = colCalcDays !== -1 ? parseInt(r[colCalcDays], 10) || 27 : 27;
          let basic = parseNum(colBasic !== -1 ? r[colBasic] : 0);
          if (basic <= 0) {
            if (rawCat === "Unskilled") basic = 12519;
            else if (rawCat === "Semi-Skilled") basic = 13879;
            else basic = 15239;
          }

          let hra = parseNum(colHra !== -1 ? r[colHra] : 0);
          if (hra <= 0) hra = parseFloat((basic * 0.05).toFixed(2));

          const cca = parseNum(colCca !== -1 ? r[colCca] : 0);
          const attBonus = parseNum(colAttBonus !== -1 ? r[colAttBonus] : 0);

          let bonus = parseNum(colBonus !== -1 ? r[colBonus] : 0);
          if (bonus <= 0) bonus = parseFloat((basic * 0.0833).toFixed(2));

          let leave = parseNum(colLeave !== -1 ? r[colLeave] : 0);
          if (leave <= 0) leave = parseFloat((basic * 0.05).toFixed(2));

          const rawGross = parseNum(colGross !== -1 ? r[colGross] : 0);
          const calcGross = parseFloat((basic + hra + cca + attBonus + bonus + leave).toFixed(2));
          const gross = rawGross > 1.2 ? rawGross : calcGross;

          const rawTrans = parseNum(colTransport !== -1 ? r[colTransport] : 0);
          const transport = rawTrans > 0 ? rawTrans : 1500;

          const rawPf = parseNum(colPf13 !== -1 ? r[colPf13] : 0);
          const pf_13 =
            rawPf > 0
              ? rawPf
              : basic > 15000
                ? 15000 * 0.13
                : parseFloat((basic * 0.13).toFixed(2));

          const rawEsic = parseNum(colEsic325 !== -1 ? r[colEsic325] : 0);
          const esic_3_25 =
            rawEsic > 0 ? rawEsic : parseFloat(((gross - bonus) * 0.0325).toFixed(2));

          const rawUni = parseNum(colUniform !== -1 ? r[colUniform] : 0);
          const uniform_shoes = rawUni > 0 ? rawUni : 300;

          const rawServ = parseNum(colServices !== -1 ? r[colServices] : 0);
          const services_7 =
            rawServ > 0
              ? rawServ
              : parseFloat(((gross + transport + esic_3_25 + uniform_shoes) * 0.07).toFixed(2));

          const rawCtc = parseNum(colCtc !== -1 ? r[colCtc] : 0);
          const calcCtc = parseFloat(
            (gross + transport + pf_13 + esic_3_25 + uniform_shoes + services_7).toFixed(2)
          );
          const ctc = rawCtc > 0 ? rawCtc : calcCtc;

          const per_day_ctc = calcDays > 0 ? parseFloat((ctc / calcDays).toFixed(2)) : 0;
          const site_allowance_paid_rate =
            calcDays > 0 ? parseFloat(((basic + hra + cca) / calcDays / 8).toFixed(2)) : 0;
          const site_allowance_billing_rate = parseFloat(
            (site_allowance_paid_rate * 1.0325 * 1.07).toFixed(2)
          );

          employees.push({
            balaji_emp_code: empCodeVal || undefined,
            name: nameVal || `Employee ${employees.length + 1}`,
            father_or_husband_name: fatherName || "",
            sex,
            salutation: colSalutation !== -1 ? String(r[colSalutation] || "").trim() || "Mr." : "Mr.",
            dob: parseDateVal(colDob !== -1 ? r[colDob] : null),
            doj: parseDateVal(colDoj !== -1 ? r[colDoj] : null),
            adhar_no: colAdhar !== -1 ? String(r[colAdhar] || "").replace(/[^0-9]/g, "") : "",
            pan_number: colPan !== -1 ? String(r[colPan] || "").trim().toUpperCase() : "",
            uan_no: colUan !== -1 ? String(r[colUan] || "").replace(/[^0-9]/g, "") : "",
            esic_no: colEsic !== -1 ? String(r[colEsic] || "").replace(/[^0-9]/g, "") : "",
            mobile_no: colMobile !== -1 ? String(r[colMobile] || "").replace(/[^0-9]/g, "") : "",
            emergency_contact_no: colEmergNo !== -1 ? String(r[colEmergNo] || "").replace(/[^0-9]/g, "") : "",
            email: colEmail !== -1 ? String(r[colEmail] || "").trim() : "",
            marital_status: maritalStatus,
            nominee_name: colEmergPerson !== -1 ? String(r[colEmergPerson] || "").trim() : "",
            department: rawDept,
            designation: rawDesig,
            category: rawCat,
            company: forcedCompanyId !== null ? forcedCompanyId : rawLoc || undefined,
            qualification: resolvedQual || undefined,
            remark,
            is_permanent_same_as_current: isPermSame,
            current_address_line1: colCurrAdd1 !== -1 ? String(r[colCurrAdd1] || "").trim() : "",
            current_address_line2: colCurrAdd2 !== -1 ? String(r[colCurrAdd2] || "").trim() : "",
            current_address_city: colCurrCity !== -1 ? String(r[colCurrCity] || "").trim() : "",
            current_address_state: colCurrState !== -1 ? String(r[colCurrState] || "").trim() : "",
            current_address_pincode: colCurrPin !== -1 ? String(r[colCurrPin] || "").trim() : "",
            permanent_address_line1: colPermAdd1 !== -1 ? String(r[colPermAdd1] || "").trim() : "",
            permanent_address_line2: colPermAdd2 !== -1 ? String(r[colPermAdd2] || "").trim() : "",
            permanent_address_city: colPermCity !== -1 ? String(r[colPermCity] || "").trim() : "",
            permanent_address_state: colPermState !== -1 ? String(r[colPermState] || "").trim() : "",
            permanent_address_pincode: colPermPin !== -1 ? String(r[colPermPin] || "").trim() : "",
            bank_name: colBank !== -1 ? String(r[colBank] || "").trim() : "",
            account_no: colAcc !== -1 ? String(r[colAcc] || "").trim() : "",
            ifsc_code: colIfsc !== -1 ? String(r[colIfsc] || "").trim().toUpperCase() : "",
            bank_holder_name: bankHolder || nameVal,
            calculation_days: calcDays,
            basic,
            hra,
            cca_site_allowance: cca,
            attendance_bonus: attBonus,
            bonus,
            leave_encashment: leave,
            gross_salary: gross,
            transport,
            pf_13,
            esic_3_25,
            uniform_shoes,
            services_7,
            ctc,
            per_day_ctc,
            site_allowance_paid_rate,
            site_allowance_billing_rate,
          });
        }

        resolve({ empty: false, employees });
      } catch (err) {
        reject(err);
      }
    };

    reader.onerror = () => reject(new Error("Failed to read Excel file"));
    reader.readAsArrayBuffer(file);
  });
}
