from io import BytesIO
import openpyxl
from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework import status
from rest_framework.test import APIClient

from .models import (
    AttendanceRecord,
    Company,
    CompanySalaryComponent,
    CompanyStatutoryRule,
    Employee_detail,
    EmployeeSalaryStructure,
)
from .wagesheet_engine import ANANTAPUR_DUTY_WAGESHEET_COLUMNS


class WageSheetModuleTests(TestCase):
    def setUp(self):
        User = get_user_model()
        self.user = User.objects.create_user(email="ws_admin@example.com", password="password123")
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)

        self.anantapur = Company.objects.create(
            name="Anantapur Site",
            pf=13.00,
            esic=3.25,
            lwf=75.00,
            uniform_charge=300.00,
            admin_charge=7.00,
            formulas={
                "attendance": {"standard_hours": 8, "ot_day_divisor": 26},
                "wage_sheet": {"canteen_deduction_day": 15, "pf_employee_pct": 12, "esic_employee_pct": 0.75},
            },
        )
        self.dhule = Company.objects.create(
            name="Dhule Site",
            pf=13.00,
            esic=3.25,
            lwf=0.00,
            uniform_charge=300.00,
            admin_charge=7.00,
            formulas={
                "attendance": {"standard_hours": 8, "ot_day_divisor": 27},
                "wage_sheet": {"canteen_deduction_day": 15},
            },
        )

        self.emp_anantapur = Employee_detail.objects.create(
            name="Kiran Rao",
            balaji_emp_code="ANT001",
            hrms_id="G-101",
            company=self.anantapur,
            sex="Male",
            category="Skilled",
            calculation_days=27,
            basic=15239.00,
            cca_site_allowance=500.00,
        )
        EmployeeSalaryStructure.objects.create(
            employee=self.emp_anantapur,
            company=self.anantapur,
            category_name="Skilled",
            calculation_days=27,
            components_snapshot={
                "basic": 15239.00,
                "da": 0.00,
                "cca_site_allowance": 500.00,
                "hra": 761.95,
                "bonus": 1269.00,
                "leave_encashment": 733.00,
                "transport": 1500.00,
                "uniform_shoes": 300.00,
                "gross_salary": 17770.00,
                "ctc": 22056.28,
            },
            is_current=True,
        )
        AttendanceRecord.objects.create(
            company=self.anantapur,
            employee=self.emp_anantapur,
            attendance_date="2026-10",
            emp_code="ANT001",
            hrms_id="G-101",
            emp_name="Kiran Rao",
            mandays=27,
            ot=16,
            total_deduction=500,
            values={"actual_days": 27, "paid_days": 27, "ot_hours": 16, "total_deduction": 500},
        )

    def test_field_catalog_and_template_validation(self):
        CompanySalaryComponent.objects.create(
            company=self.anantapur,
            code="site_hazard_pay",
            name="Site Hazard Pay",
            component_type="custom",
            calculation_mode="fixed",
            fixed_amount=250.00,
            is_custom=True,
            is_enabled=True,
        )
        cat_res = self.client.get(f"/payroll/wage-sheets/field-catalog/?company={self.anantapur.id}")
        self.assertEqual(cat_res.status_code, status.HTTP_200_OK)
        sal_codes = [c["code"] for c in cat_res.data["salary_structure"]]
        self.assertIn("site_hazard_pay", sal_codes)

        # Circular dependency rejected
        bad_res = self.client.post(
            "/payroll/wage-sheets/validate-and-save-template/",
            {
                "company": self.anantapur.id,
                "columns": [
                    {"field_code": "x", "label": "X", "column_type": "calculated", "formula_expression": "y + 1"},
                    {"field_code": "y", "label": "Y", "column_type": "calculated", "formula_expression": "x + 1"},
                ],
            },
            format="json",
        )
        self.assertEqual(bad_res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("Circular", bad_res.data["detail"])

        # Auto-mapping flags ambiguous/unmapped columns
        map_res = self.client.post(
            "/payroll/wage-sheets/validate-and-save-template/",
            {
                "company": self.anantapur.id,
                "columns": [
                    {"id": "1", "label": "EMP ID"},
                    {"id": "2", "label": "Mystery Column"},
                ],
            },
            format="json",
        )
        self.assertEqual(map_res.status_code, status.HTTP_200_OK)
        self.assertEqual(map_res.data["unmapped_count"], 1)

    def test_anantapur_duty_and_ot_generation_and_xlsx_export(self):
        # Save reversed order of Anantapur columns to prove dependency-order evaluation works regardless of display order!
        reversed_cols = list(reversed(ANANTAPUR_DUTY_WAGESHEET_COLUMNS))
        save_res = self.client.post(
            "/payroll/wage-sheets/validate-and-save-template/",
            {"company": self.anantapur.id, "columns": reversed_cols},
            format="json",
        )
        self.assertEqual(save_res.status_code, status.HTTP_200_OK)

        gen_res = self.client.post(
            "/payroll/wage-sheets/generate/",
            {"company": self.anantapur.id, "payroll_month": "2026-10"},
            format="json",
        )
        self.assertEqual(gen_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(gen_res.data["rows"]), 1)
        vals = gen_res.data["rows"][0]["values"]

        # Earned Basic = 15239 / 27 * 27 = 15239
        self.assertEqual(vals["earned_basic"], 15239.0)
        self.assertEqual(vals["earned_site_allowance"], 500.0)
        self.assertEqual(vals["earned_gross_salary"], 15739.0)
        # OT Hourly Rate = (15239 + 500) / 26 / 8 = 75.67
        self.assertEqual(vals["ot_hourly_rate"], 75.67)
        self.assertEqual(vals["ot_payable"], round(16 * 75.67))
        # Canteen = 27 * 15 = 405
        self.assertEqual(vals["canteen_charges"], 405.0)
        # Net Pay = gross_pay + ot_payable - total_deductions
        self.assertEqual(vals["net_pay"], round(vals["gross_pay"] + vals["ot_payable"] - vals["total_deductions"]))

        # Export empty template & populated sheet
        tpl_res = self.client.get(f"/payroll/wage-sheets/export-template/?company={self.anantapur.id}")
        self.assertEqual(tpl_res.status_code, status.HTTP_200_OK)

        exp_res = self.client.post(
            "/payroll/wage-sheets/export-sheet/",
            {"company": self.anantapur.id, "payroll_month": "2026-10", "rows": gen_res.data["rows"]},
            format="json",
        )
        self.assertEqual(exp_res.status_code, status.HTTP_200_OK)
        wb = openpyxl.load_workbook(BytesIO(exp_res.content))
        ws = wb.active
        self.assertGreater(len(ws.merged_cells.ranges), 0)
        self.assertEqual(ws.cell(row=6, column=1).value, "TOTAL")
