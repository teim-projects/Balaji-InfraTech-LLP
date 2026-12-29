from io import BytesIO
import openpyxl
from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework import status
from rest_framework.test import APIClient

from .models import (
    AttendanceBatch,
    AttendanceRecord,
    AttendanceTemplateVersion,
    Company,
    Employee_detail,
)
from .attendance_engine import ANANTAPUR_REFERENCE_COLUMNS


class AttendanceModuleTests(TestCase):
    def setUp(self):
        User = get_user_model()
        self.user = User.objects.create_user(email="att_admin@example.com", password="password123")
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)

        self.company_a = Company.objects.create(name="Anantapur Site")
        self.company_b = Company.objects.create(name="Other Site")

        self.emp_a1 = Employee_detail.objects.create(
            name="Ramesh Kumar",
            balaji_emp_code="BI001",
            hrms_id="GATE-101",
            company=self.company_a,
            department="Operations",
            designation="Technician",
            category="Skilled",
            calculation_days=27,
        )
        self.emp_a2 = Employee_detail.objects.create(
            name="Suresh Patel",
            balaji_emp_code="BI002",
            hrms_id="GATE-102",
            company=self.company_a,
            department="Operations",
            designation="Helper",
            category="Un-Skilled",
            calculation_days=27,
        )
        self.emp_b1 = Employee_detail.objects.create(
            name="Other Company Emp",
            balaji_emp_code="OB001",
            hrms_id="GATE-999",
            company=self.company_b,
        )

    def test_template_isolation_custom_field_and_circular_formula_rejection(self):
        # Save Anantapur reference + custom calculated field for Company A
        cols = list(ANANTAPUR_REFERENCE_COLUMNS) + [
            {
                "id": "custom_reg_hrs",
                "field_code": "regular_paid_hours",
                "label": "Regular Paid Hours",
                "group": "Attendance",
                "column_type": "calculated",
                "data_type": "decimal",
                "decimal_precision": 2,
                "visible": True,
                "editable": False,
                "width": 130,
                "color": "#2563eb",
                "font_color": "#ffffff",
                "font_size": 11,
                "text_align": "right",
                "status": "active",
                "formula_expression": "paid_days * standard_hours",
            }
        ]
        res = self.client.post(
            "/payroll/attendance-batches/validate-and-save-template/",
            {"company": self.company_a.id, "columns": cols, "change_summary": "Initial Anantapur setup"},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data["version"]["version_number"], 1)

        # Company B remains independent
        self.company_b.refresh_from_db()
        self.assertNotEqual(self.company_b.attendance_template, res.data["columns"])

        # Circular formula must be rejected
        bad_cols = [
            {"field_code": "f1", "label": "F1", "column_type": "calculated", "formula_expression": "f2 + 1"},
            {"field_code": "f2", "label": "F2", "column_type": "calculated", "formula_expression": "f1 + 1"},
        ]
        bad_res = self.client.post(
            "/payroll/attendance-batches/validate-and-save-template/",
            {"company": self.company_a.id, "columns": bad_cols},
            format="json",
        )
        self.assertEqual(bad_res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("Circular", bad_res.data["detail"])

    def test_employee_lookup_cross_company_isolation_and_duplicate_prevention(self):
        # Found in Company A
        ok_res = self.client.post(
            "/payroll/attendance-batches/lookup-employee/",
            {"company": self.company_a.id, "identifier": "GATE-101"},
            format="json",
        )
        self.assertEqual(ok_res.status_code, status.HTTP_200_OK)
        self.assertEqual(ok_res.data["employee"]["balaji_emp_code"], "BI001")

        # Employee from Company B must NOT be fetched for Company A
        cross_res = self.client.post(
            "/payroll/attendance-batches/lookup-employee/",
            {"company": self.company_a.id, "identifier": "OB001"},
            format="json",
        )
        self.assertEqual(cross_res.status_code, status.HTTP_404_NOT_FOUND)

        # Duplicate employee in save-draft must be rejected
        self.client.post(
            "/payroll/attendance-batches/validate-and-save-template/",
            {"company": self.company_a.id, "columns": ANANTAPUR_REFERENCE_COLUMNS},
            format="json",
        )
        dup_res = self.client.post(
            "/payroll/attendance-batches/save-draft/",
            {
                "company": self.company_a.id,
                "payroll_month": "2026-10",
                "records": [
                    {"employee_id": self.emp_a1.id, "values": {"paid_days": 23.5, "ot_hours": 8.5}},
                    {"employee_id": self.emp_a1.id, "values": {"paid_days": 20, "ot_hours": 0}},
                ],
            },
            format="json",
        )
        self.assertEqual(dup_res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("Duplicate", dup_res.data["detail"])

    def test_fractional_values_background_formulas_and_approval_workflow(self):
        self.client.post(
            "/payroll/attendance-batches/validate-and-save-template/",
            {"company": self.company_a.id, "columns": ANANTAPUR_REFERENCE_COLUMNS},
            format="json",
        )
        save_res = self.client.post(
            "/payroll/attendance-batches/save-draft/",
            {
                "company": self.company_a.id,
                "payroll_month": "2026-10",
                "period_start": "2026-10-21",
                "period_end": "2026-11-20",
                "records": [
                    {
                        "employee_id": self.emp_a1.id,
                        "values": {
                            "paid_days": 23.5,
                            "ot_hours": 8.5,
                            "other_deduction": 100,
                            "shoes_deduction": 250,
                            "rashan": 500,
                            "room_rent": 0,
                            "light_bill": 150,
                            "lpg": 0,
                        },
                    }
                ],
            },
            format="json",
        )
        self.assertEqual(save_res.status_code, status.HTTP_200_OK)
        rec = AttendanceRecord.objects.get(company=self.company_a, employee=self.emp_a1)
        self.assertEqual(float(rec.mandays), 23.5)
        self.assertEqual(float(rec.ot), 8.5)
        self.assertEqual(float(rec.total_deduction), 1000.0)
        self.assertEqual(rec.values["duty_salary"], "Pending Payroll")

        batch_id = save_res.data["batch"]["id"]
        # Submit -> Approve -> Lock
        self.assertEqual(
            self.client.post(f"/payroll/attendance-batches/{batch_id}/transition/", {"status": "submitted"}, format="json").status_code,
            200,
        )
        self.assertEqual(
            self.client.post(f"/payroll/attendance-batches/{batch_id}/transition/", {"status": "approved"}, format="json").status_code,
            200,
        )
        self.assertEqual(
            self.client.post(f"/payroll/attendance-batches/{batch_id}/transition/", {"status": "locked"}, format="json").status_code,
            200,
        )

        # Locked batch cannot be overwritten directly
        locked_edit = self.client.post(
            "/payroll/attendance-batches/save-draft/",
            {"company": self.company_a.id, "payroll_month": "2026-10", "records": []},
            format="json",
        )
        self.assertEqual(locked_edit.status_code, status.HTTP_400_BAD_REQUEST)

        # Reopen requires reason
        no_reason = self.client.post(
            f"/payroll/attendance-batches/{batch_id}/transition/", {"status": "draft"}, format="json"
        )
        self.assertEqual(no_reason.status_code, status.HTTP_400_BAD_REQUEST)
        with_reason = self.client.post(
            f"/payroll/attendance-batches/{batch_id}/transition/",
            {"status": "draft", "reason": "Correction authorized by HR"},
            format="json",
        )
        self.assertEqual(with_reason.status_code, status.HTTP_200_OK)

    def test_multisheet_excel_import_and_formatted_xlsx_export(self):
        self.client.post(
            "/payroll/attendance-batches/validate-and-save-template/",
            {"company": self.company_a.id, "columns": ANANTAPUR_REFERENCE_COLUMNS},
            format="json",
        )

        # Build Anantapur-style multi-sheet workbook in memory
        wb = openpyxl.Workbook()
        ws1 = wb.active
        ws1.title = "DUTY PAYROLL"
        ws1.append(["BALAJI EMP Code", "NAME", "Paid Days", "8 Hrs"])
        ws1.append(["BI001", "Ramesh Kumar", 26.5, 99999])  # 99999 must NOT be imported as input
        ws1.append(["UNKNOWN99", "Ghost", 20, 0])

        ws2 = wb.create_sheet("OT PAYROLL")
        ws2.append(["BALAJI EMP Code", "Paid OT Hours", "4 Hrs"])
        ws2.append(["BI001", 12.5, 88888])

        ws3 = wb.create_sheet("Adv Deduction")
        ws3.append(["BALAJI EMP Code", "Rashan", "Room Rent"])
        ws3.append(["BI001", 400, 600])

        buf = BytesIO()
        wb.save(buf)
        buf.seek(0)
        buf.name = "anantapur_test.xlsx"

        imp_res = self.client.post(
            "/payroll/attendance-batches/import-preview/",
            {"company": self.company_a.id, "payroll_month": "2026-10", "file": buf},
            format="multipart",
        )
        self.assertEqual(imp_res.status_code, status.HTTP_200_OK)
        self.assertEqual(imp_res.data["summary"]["valid_count"], 1)
        self.assertEqual(imp_res.data["summary"]["unmatched_count"], 1)
        matched = imp_res.data["matched_rows"][0]
        self.assertEqual(matched["values"]["paid_days"], 26.5)
        self.assertEqual(matched["values"]["ot_hours"], 12.5)
        self.assertEqual(matched["values"]["total_deduction"], 1000.0)
        self.assertEqual(matched["values"]["duty_salary"], "Pending Payroll")

        # Export template & sheet as real .xlsx
        tpl_res = self.client.get(f"/payroll/attendance-batches/export-template/?company={self.company_a.id}")
        self.assertEqual(tpl_res.status_code, status.HTTP_200_OK)
        self.assertIn("spreadsheetml", tpl_res["Content-Type"])

        sheet_res = self.client.post(
            "/payroll/attendance-batches/export-sheet/",
            {
                "company": self.company_a.id,
                "payroll_month": "2026-10",
                "records": [{"values": matched["values"]}],
            },
            format="json",
        )
        self.assertEqual(sheet_res.status_code, status.HTTP_200_OK)
        out_wb = openpyxl.load_workbook(BytesIO(sheet_res.content))
        out_ws = out_wb.active
        self.assertGreater(len(out_ws.merged_cells.ranges), 0)
        self.assertEqual(out_ws.cell(row=6, column=1).value, "TOTAL")

    def test_employee_identifier_string_preservation_and_no_zero_text_default(self):
        emp_b1703 = Employee_detail.objects.create(
            name="Vikram Singh",
            balaji_emp_code="B1703",
            hrms_id="0042",
            company=self.company_a,
            department="",
            designation="Operator",
        )
        # Lookup preserves B1703 and leading-zero 0042 as strings
        res = self.client.post(
            "/payroll/attendance-batches/lookup-employee/",
            {"company": self.company_a.id, "identifier": "B1703"},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data["employee"]["balaji_emp_code"], "B1703")
        self.assertEqual(res.data["employee"]["hrms_id"], "0042")
        self.assertEqual(res.data["employee"]["name"], "Vikram Singh")
        self.assertEqual(res.data["employee"]["department"], "")

        # Calculate row with Employee Master columns preserves strings and blank missing text
        cols = [
            {"field_code": "employee_code", "label": "BALAJI EMP Code", "column_type": "employee_master", "data_type": "text", "field_mapping": "balaji_emp_code"},
            {"field_code": "gate_no", "label": "Gate No.", "column_type": "employee_master", "data_type": "text", "field_mapping": "hrms_id"},
            {"field_code": "emp_name", "label": "NAME", "column_type": "employee_master", "data_type": "text", "field_mapping": "name"},
            {"field_code": "dept", "label": "Dept", "column_type": "employee_master", "data_type": "text", "field_mapping": "department"},
        ]
        calc_res = self.client.post(
            "/payroll/attendance-batches/calculate-row/",
            {"company": self.company_a.id, "columns": cols, "values": {}, "employee_data": res.data["employee"]},
            format="json",
        )
        self.assertEqual(calc_res.status_code, status.HTTP_200_OK)
        self.assertEqual(calc_res.data["values"]["employee_code"], "B1703")
        self.assertEqual(calc_res.data["values"]["gate_no"], "0042")
        self.assertEqual(calc_res.data["values"]["emp_name"], "Vikram Singh")
        self.assertEqual(calc_res.data["values"]["dept"], "")
