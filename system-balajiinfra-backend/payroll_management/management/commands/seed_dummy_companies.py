import datetime
from decimal import Decimal
from django.core.management.base import BaseCommand

from payroll_management.attendance_engine import ANANTAPUR_REFERENCE_COLUMNS
from payroll_management.compliance_engine import (
    default_compliance_template,
    sync_company_compliance_for_month,
)
from payroll_management.models import (
    AttendanceBatch,
    AttendanceRecord,
    Company,
    CompanySalaryCategory,
    CompanySalaryComponent,
    CompanyStatutoryRule,
    EmployeeSalaryStructure,
    Employee_detail,
)
from payroll_management.statutory_engine import (
    get_default_salary_components_payload,
    get_default_statutory_rules_payload,
)
from payroll_management.wagesheet_engine import ANANTAPUR_DUTY_WAGESHEET_COLUMNS


def _att_col(code, label, group, color, ctype, fmap="", dtype="decimal", formula=""):
    return {
        "id": f"att_{code}",
        "field_code": code,
        "label": label,
        "group": group,
        "color": color,
        "font_color": "#ffffff",
        "column_type": ctype,
        "data_type": dtype,
        "field_mapping": fmap or code,
        "formula_expression": formula,
        "decimal_precision": 2 if dtype == "decimal" else 0,
        "required": ctype == "manual_input" and code in ("paid_days", "actual_days"),
        "visible": True,
        "editable": ctype == "manual_input",
        "width": 120,
        "align": "left" if dtype == "text" else "right",
        "status": "active",
    }


def _ws_col(code, label, group, color, ctype, dsrc, fmap="", dtype="currency", formula="", align="right"):
    return {
        "id": f"ws_{code}",
        "field_code": code,
        "label": label,
        "group": group,
        "color": color,
        "column_type": ctype,
        "data_source": dsrc,
        "field_mapping": fmap or code,
        "data_type": dtype,
        "decimal_precision": 2,
        "rounding_method": "two_decimals",
        "formula_expression": formula,
        "width": 115,
        "align": align,
        "visible": True,
        "status": "active",
    }


class Command(BaseCommand):
    help = "Seed 3 dummy companies with 5-10 employees each and distinct templates/data."

    def handle(self, *args, **options):
        payroll_month = datetime.date.today().strftime("%Y-%m")

        # ── 1. Company Definitions with Distinct Templates ──────────────────
        comp1_att = list(ANANTAPUR_REFERENCE_COLUMNS)
        comp1_ws = list(ANANTAPUR_DUTY_WAGESHEET_COLUMNS)
        comp1_comp = default_compliance_template()
        comp1_comp["registration"] = {
            "epf_code": "MHPUN0045123000",
            "esic_code": "31000451230001001",
            "pt_rc": "27120045123P",
            "lwf_reg": "MHLWF-4512",
            "jurisdiction": "Maharashtra - Pune",
            "consolidated_group_code": "",
        }

        comp2_att = [
            _att_col("serial_no", "SR NO", "EMPLOYEE", "#0f766e", "auto_number", "serial_no", "integer"),
            _att_col("employee_code", "EMP ID", "EMPLOYEE", "#0f766e", "employee_master", "balaji_emp_code", "text"),
            _att_col("employee_name", "FULL NAME", "EMPLOYEE", "#0f766e", "employee_master", "name", "text"),
            _att_col("paid_days", "PRESENT DAYS", "ATTENDANCE", "#0284c7", "manual_input", "paid_days", "decimal"),
            _att_col("absent_days", "ABSENT DAYS", "ATTENDANCE", "#0284c7", "manual_input", "absent_days", "decimal"),
            _att_col("ot_hours", "OT HRS", "ATTENDANCE", "#0284c7", "manual_input", "ot_hours", "decimal"),
            _att_col("canteen", "CANTEEN", "DEDUCTIONS", "#b45309", "manual_input", "canteen", "decimal"),
            _att_col("uniform_ded", "UNIFORM", "DEDUCTIONS", "#b45309", "manual_input", "uniform_ded", "decimal"),
            _att_col("total_deduction", "TOTAL DED", "DEDUCTIONS", "#b45309", "calculated", "", "decimal", "canteen + uniform_ded"),
        ]
        comp2_ws = [
            _ws_col("serial_no", "S.No", "INFO", "#0f766e", "auto_number", "system", "serial_no", "integer", align="center"),
            _ws_col("employee_code", "EMP ID", "INFO", "#0f766e", "employee_master", "employee_master", "balaji_emp_code", "text", align="left"),
            _ws_col("employee_name", "EMPLOYEE NAME", "INFO", "#0f766e", "employee_master", "employee_master", "name", "text", align="left"),
            _ws_col("category", "CATEGORY", "INFO", "#0f766e", "employee_master", "employee_master", "category", "text", align="left"),
            _ws_col("paid_days", "PRESENT DAYS", "ATTENDANCE", "#0284c7", "attendance", "attendance", "paid_days", "decimal"),
            _ws_col("ot_hours", "OT HRS", "ATTENDANCE", "#0284c7", "attendance", "attendance", "ot_hours", "decimal"),
            _ws_col("basic", "BASIC RATE", "SALARY", "#1d4ed8", "salary_structure", "salary_structure", "basic"),
            _ws_col("earned_basic", "EARNED BASIC", "EARNED", "#047857", "calculated", "formula", "", "currency", "basic / 26 * paid_days"),
            _ws_col("gross_pay", "GROSS PAY", "EARNED", "#047857", "calculated", "formula", "", "currency", "earned_basic"),
            _ws_col("ee_pf", "PF (12%)", "DEDUCTION", "#b91c1c", "statutory_config", "statutory", "ee_pf"),
            _ws_col("total_deductions", "TOTAL DED", "DEDUCTION", "#b91c1c", "calculated", "formula", "", "currency", "ee_pf"),
            _ws_col("net_pay", "NET PAYABLE", "PAYMENT", "#0f172a", "calculated", "formula", "", "currency", "gross_pay - total_deductions"),
        ]
        comp2_comp = default_compliance_template()
        comp2_comp["applicable_types"] = {"epfo": True, "esic": True, "pt": True, "lwf": False}
        comp2_comp["registration"] = {
            "epf_code": "MHNAG0077889000",
            "esic_code": "31000778890001001",
            "pt_rc": "27440077889P",
            "lwf_reg": "",
            "jurisdiction": "Maharashtra - Nagpur",
            "consolidated_group_code": "",
        }
        for col in comp2_comp["sections"]["epfo"]:
            col["color"] = "#0f766e"

        comp3_att = [
            _att_col("serial_no", "SR", "STAFF", "#6d28d9", "auto_number", "serial_no", "integer"),
            _att_col("employee_code", "CODE", "STAFF", "#6d28d9", "employee_master", "balaji_emp_code", "text"),
            _att_col("employee_name", "NAME", "STAFF", "#6d28d9", "employee_master", "name", "text"),
            _att_col("paid_days", "PAID DAYS", "HOURS & DAYS", "#4f46e5", "manual_input", "paid_days", "decimal"),
            _att_col("comp_off", "COMP OFF", "HOURS & DAYS", "#4f46e5", "manual_input", "comp_off", "decimal"),
            _att_col("regular_paid_hours", "REG HOURS", "HOURS & DAYS", "#4f46e5", "calculated", "", "decimal", "paid_days * 8"),
            _att_col("other_deduction", "ADVANCE / OTHER", "RECOVERY", "#be123c", "manual_input", "other_deduction", "decimal"),
            _att_col("remarks", "REMARKS", "NOTES", "#475569", "manual_input", "remarks", "text"),
        ]
        comp3_ws = [
            _ws_col("serial_no", "SR", "STAFF", "#6d28d9", "auto_number", "system", "serial_no", "integer", align="center"),
            _ws_col("employee_code", "CODE", "STAFF", "#6d28d9", "employee_master", "employee_master", "balaji_emp_code", "text", align="left"),
            _ws_col("employee_name", "NAME", "STAFF", "#6d28d9", "employee_master", "employee_master", "name", "text", align="left"),
            _ws_col("paid_days", "PAID DAYS", "DAYS", "#4f46e5", "attendance", "attendance", "paid_days", "decimal"),
            _ws_col("basic", "BASIC", "STRUCTURE", "#1e40af", "salary_structure", "salary_structure", "basic"),
            _ws_col("cca_site_allowance", "SITE ALLOWANCE", "STRUCTURE", "#1e40af", "salary_structure", "salary_structure", "cca_site_allowance"),
            _ws_col("earned_gross", "EARNED GROSS", "EARNINGS", "#059669", "calculated", "formula", "", "currency", "(basic + cca_site_allowance) / 27 * paid_days"),
            _ws_col("net_pay", "NET SALARY", "PAYMENT", "#0f172a", "calculated", "formula", "", "currency", "earned_gross"),
        ]
        comp3_comp = default_compliance_template()
        comp3_comp["applicable_types"] = {"epfo": True, "esic": False, "pt": True, "lwf": False}
        comp3_comp["registration"] = {
            "epf_code": "MPIND0091234000",
            "esic_code": "",
            "pt_rc": "23110091234P",
            "lwf_reg": "",
            "jurisdiction": "Madhya Pradesh - Indore",
            "consolidated_group_code": "",
        }
        for col in comp3_comp["sections"]["epfo"]:
            col["color"] = "#6d28d9"

        companies_spec = [
            {
                "name": "Apex Renewable Infra Pvt Ltd",
                "address": "Plot 14, MIDC Chakan, Pune, Maharashtra 410501",
                "vendor": "Apex Energy Group",
                "gst": "27AABCA1234F1Z5",
                "pf": Decimal("13.00"),
                "esic": Decimal("3.25"),
                "lwf": Decimal("75.00"),
                "uniform_charge": Decimal("300.00"),
                "admin_charge": Decimal("7.00"),
                "att_tpl": comp1_att,
                "ws_tpl": comp1_ws,
                "comp_tpl": comp1_comp,
                "formulas": {
                    "wage_sheet": {"hra_pct": 5, "bonus_pct": 8.33, "leave_pct": 5},
                    "salary_slip_template": {"headerTitle": "Apex Renewable Infra Pvt Ltd", "showSignature": True},
                },
                "att_status": "approved",
                "categories": [
                    ("Skilled Technician", "SKILLED", Decimal("15500"), Decimal("0"), Decimal("500")),
                    ("Semi-Skilled Operator", "SEMI_SKILLED", Decimal("13800"), Decimal("0"), Decimal("300")),
                    ("Site Supervisor", "SUPERVISOR", Decimal("18500"), Decimal("500"), Decimal("1000")),
                    ("Helper / Un-Skilled", "UNSKILLED", Decimal("12500"), Decimal("0"), Decimal("0")),
                ],
                "employees": [
                    ("APX001", "HRMS101", "Rohan Deshmukh", "Skilled Technician", "SKILLED", "Technician", 15500, "100112233441", "3100112231", True),
                    ("APX002", "HRMS102", "Sneha Kulkarni", "Site Supervisor", "SUPERVISOR", "Supervisor", 18500, "100112233442", "3100112232", True),
                    ("APX003", "HRMS103", "Vikram Jadhav", "Semi-Skilled Operator", "SEMI_SKILLED", "Operator", 13800, "100112233443", "3100112233", True),
                    ("APX004", "HRMS104", "Mahesh Shinde", "Helper / Un-Skilled", "UNSKILLED", "Helper", 12500, "100112233444", "3100112234", True),
                    ("APX005", "HRMS105", "Pooja Pawar", "Skilled Technician", "SKILLED", "Technician", 15500, "100112233445", "3100112235", True),
                    ("APX006", "HRMS106", "Amol Patil", "Semi-Skilled Operator", "SEMI_SKILLED", "Operator", 13800, "100112233446", "3100112236", True),
                    ("APX007", "HRMS107", "Kiran More", "Skilled Technician", "SKILLED", "Electrician", 15500, "100112233447", "3100112237", True),
                    ("APX008", "HRMS108", "Nilesh Bhosale", "Helper / Un-Skilled", "UNSKILLED", "Helper", 12500, "100112233448", "3100112238", True),
                ],
            },
            {
                "name": "Surya Solar Logistics LLP",
                "address": "Sector 8, MIHAN SEZ, Nagpur, Maharashtra 441108",
                "vendor": "Surya Logistics",
                "gst": "27AABCS5678G1Z9",
                "pf": Decimal("13.00"),
                "esic": Decimal("3.25"),
                "lwf": Decimal("0.00"),
                "uniform_charge": Decimal("250.00"),
                "admin_charge": Decimal("6.50"),
                "att_tpl": comp2_att,
                "ws_tpl": comp2_ws,
                "comp_tpl": comp2_comp,
                "formulas": {"wage_sheet": {"hra_pct": 10, "bonus_pct": 8.33, "leave_pct": 5}},
                "att_status": "submitted",
                "categories": [
                    ("Driver Heavy", "DRIVER", Decimal("16200"), Decimal("0"), Decimal("1500")),
                    ("Loader", "LOADER", Decimal("12800"), Decimal("0"), Decimal("0")),
                    ("Dispatch Coordinator", "COORDINATOR", Decimal("17500"), Decimal("500"), Decimal("500")),
                ],
                "employees": [
                    ("SUR001", "HRMS201", "Rajesh Meshram", "Driver Heavy", "DRIVER", "Driver", 16200, "100223344551", "3100223341", True),
                    ("SUR002", "HRMS202", "Deepak Gajbhiye", "Loader", "LOADER", "Loader", 12800, "100223344552", "3100223342", True),
                    ("SUR003", "HRMS203", "Priya Raut", "Dispatch Coordinator", "COORDINATOR", "Coordinator", 17500, "100223344553", "3100223343", True),
                    ("SUR004", "HRMS204", "Santosh Thakre", "Driver Heavy", "DRIVER", "Driver", 16200, "100223344554", "3100223344", True),
                    ("SUR005", "HRMS205", "Anil Borkar", "Loader", "LOADER", "Loader", 12800, "", "3100223345", True),  # Missing UAN
                    ("SUR006", "HRMS206", "Meena Wankhede", "Dispatch Coordinator", "COORDINATOR", "Executive", 17500, "100223344556", "3100223346", True),
                    ("SUR007", "HRMS207", "Ganesh Shende", "Loader", "LOADER", "Helper", 12800, "100223344557", "3100223347", True),
                ],
            },
            {
                "name": "Vindhya Wind Tech Services",
                "address": "Plot 22, Pithampur Industrial Area, Indore, MP 454775",
                "vendor": "Vindhya Renewables",
                "gst": "23AABCV9012H1Z3",
                "pf": Decimal("12.00"),
                "esic": Decimal("0.00"),
                "lwf": Decimal("0.00"),
                "uniform_charge": Decimal("0.00"),
                "admin_charge": Decimal("8.00"),
                "att_tpl": comp3_att,
                "ws_tpl": comp3_ws,
                "comp_tpl": comp3_comp,
                "formulas": {"wage_sheet": {"hra_pct": 5, "bonus_pct": 8.33, "leave_pct": 5}},
                "att_status": "draft",
                "categories": [
                    ("Wind Engineer", "ENG", Decimal("22000"), Decimal("1000"), Decimal("1200")),
                    ("Blade Technician", "TECH", Decimal("15800"), Decimal("0"), Decimal("800")),
                    ("Site Assistant", "ASST", Decimal("13000"), Decimal("0"), Decimal("200")),
                ],
                "employees": [
                    ("VIN001", "HRMS301", "Arjun Chouhan", "Wind Engineer", "ENG", "Engineer", 22000, "100334455661", "", True),
                    ("VIN002", "HRMS302", "Neha Verma", "Blade Technician", "TECH", "Technician", 15800, "100334455662", "", True),
                    ("VIN003", "HRMS303", "Karan Tiwari", "Site Assistant", "ASST", "Assistant", 13000, "", "", False),  # Missing UAN + Bank
                    ("VIN004", "HRMS304", "Ravi Patidar", "Blade Technician", "TECH", "Technician", 15800, "100334455664", "", True),
                    ("VIN005", "HRMS305", "Swati Joshi", "Wind Engineer", "ENG", "Engineer", 22000, "100334455665", "", True),
                    ("VIN006", "HRMS306", "Manish Solanki", "Site Assistant", "ASST", "Assistant", 13000, "100334455666", "", True),
                ],
            },
        ]

        for spec in companies_spec:
            comp, _ = Company.objects.update_or_create(
                name=spec["name"],
                defaults={
                    "address": spec["address"],
                    "vendor": spec["vendor"],
                    "gst": spec["gst"],
                    "pf": spec["pf"],
                    "esic": spec["esic"],
                    "lwf": spec["lwf"],
                    "uniform_charge": spec["uniform_charge"],
                    "admin_charge": spec["admin_charge"],
                    "attendance_template": spec["att_tpl"],
                    "wagesheet_template": spec["ws_tpl"],
                    "compliance_template": spec["comp_tpl"],
                    "formulas": spec["formulas"],
                    "is_active": True,
                    "salary_type": "monthly",
                },
            )

            # Seed salary components & statutory rules if empty
            if not CompanySalaryComponent.objects.filter(company=comp).exists():
                for c_payload in get_default_salary_components_payload():
                    CompanySalaryComponent.objects.create(company=comp, **c_payload)
            if not CompanyStatutoryRule.objects.filter(company=comp).exists():
                for r_payload in get_default_statutory_rules_payload():
                    CompanyStatutoryRule.objects.create(company=comp, **r_payload)

            # Seed Categories
            cat_map = {}
            for cname, ccode, basic_amt, da_amt, cca_amt in spec["categories"]:
                cat, _ = CompanySalaryCategory.objects.update_or_create(
                    company=comp,
                    code=ccode,
                    defaults={
                        "name": cname,
                        "basic_salary": basic_amt,
                        "da": da_amt,
                        "cca_site_allowance": cca_amt,
                        "default_calculation_days": 27,
                        "is_active": True,
                    },
                )
                cat_map[cname] = cat

            # Seed Attendance Batch
            batch, _ = AttendanceBatch.objects.update_or_create(
                company=comp,
                payroll_month=payroll_month,
                defaults={
                    "status": spec["att_status"],
                    "template_snapshot": spec["att_tpl"],
                },
            )
            AttendanceRecord.objects.filter(company=comp, attendance_date=payroll_month).delete()

            # Seed Employees + Salary Structure + Attendance Rows
            for idx, (code, hrms, name, cat_name, _ccode, desig, basic_amt, uan, esic, has_bank) in enumerate(
                spec["employees"], start=1
            ):
                cat_obj = cat_map.get(cat_name)
                emp, _ = Employee_detail.objects.update_or_create(
                    company=comp,
                    balaji_emp_code=code,
                    defaults={
                        "hrms_id": hrms,
                        "name": name,
                        "category": cat_name,
                        "salary_category": cat_obj,
                        "department": "Operations",
                        "designation": desig,
                        "basic": Decimal(str(basic_amt)),
                        "cca_site_allowance": cat_obj.cca_site_allowance if cat_obj else Decimal("0"),
                        "calculation_days": 27,
                        "uan_no": uan,
                        "esic_no": esic,
                        "bank_name": "State Bank of India" if has_bank else "",
                        "account_no": f"3000100200{idx:02d}" if has_bank else "",
                        "ifsc_code": "SBIN0001234" if has_bank else "",
                        "is_deleted": False,
                    },
                )

                EmployeeSalaryStructure.objects.filter(employee=emp, company=comp).delete()
                EmployeeSalaryStructure.objects.create(
                    employee=emp,
                    company=comp,
                    category=cat_obj,
                    category_name=cat_name,
                    basic=Decimal(str(basic_amt)) if hasattr(EmployeeSalaryStructure, "basic") else None,
                    components_snapshot={
                        "basic": float(basic_amt),
                        "da": float(cat_obj.da if cat_obj else 0),
                        "cca_site_allowance": float(cat_obj.cca_site_allowance if cat_obj else 0),
                    },
                    gross_salary=Decimal(str(basic_amt)),
                    ctc=Decimal(str(basic_amt)),
                    is_current=True,
                ) if False else EmployeeSalaryStructure.objects.create(
                    employee=emp,
                    company=comp,
                    category=cat_obj,
                    category_name=cat_name,
                    components_snapshot={
                        "basic": float(basic_amt),
                        "da": float(cat_obj.da if cat_obj else 0),
                        "cca_site_allowance": float(cat_obj.cca_site_allowance if cat_obj else 0),
                    },
                    gross_salary=Decimal(str(basic_amt)),
                    ctc=Decimal(str(basic_amt)),
                    is_current=True,
                )

                paid_days = 27 - (idx % 3)
                ot_hrs = (idx * 2) if idx % 2 == 0 else 0
                canteen_val = 250 if idx % 2 == 0 else 150
                AttendanceRecord.objects.create(
                    company=comp,
                    batch=batch,
                    employee=emp,
                    attendance_date=payroll_month,
                    sr_no=idx,
                    emp_code=code,
                    hrms_id=hrms,
                    emp_name=name,
                    mandays=Decimal(str(paid_days)),
                    payable_mandays=Decimal(str(paid_days)),
                    ot=Decimal(str(ot_hrs)),
                    payable_ot=Decimal(str(ot_hrs)),
                    canteen=Decimal(str(canteen_val)),
                    values={
                        "serial_no": idx,
                        "balaji_emp_code": code,
                        "employee_code": code,
                        "hrms_id": hrms,
                        "employee_name": name,
                        "paid_days": paid_days,
                        "actual_days": 27,
                        "ot_hours": ot_hrs,
                        "canteen": canteen_val,
                        "other_deduction": 100 if idx == 1 else 0,
                        "total_deduction": canteen_val + (100 if idx == 1 else 0),
                    },
                )

            # Sync Compliance Batch
            try:
                sync_company_compliance_for_month(comp, payroll_month)
            except ValueError:
                pass

            self.stdout.write(
                self.style.SUCCESS(
                    f"Seeded '{comp.name}' with {len(spec['employees'])} employees and distinct templates."
                )
            )
