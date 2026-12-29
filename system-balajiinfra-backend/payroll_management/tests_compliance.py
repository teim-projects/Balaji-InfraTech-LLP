from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient

from .compliance_engine import (
    build_compliance_xlsx,
    build_epfo_ecr_txt,
    sync_company_compliance_for_month,
)
from .models import (
    AttendanceBatch,
    AttendanceRecord,
    Company,
    ComplianceBatch,
    Employee_detail,
)


class ComplianceIntegrationTests(TestCase):
    def setUp(self):
        User = get_user_model()
        self.user = User.objects.create_user(email="comp_admin@example.com", password="pass1234")
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)

        self.company = Company.objects.create(
            name="Anantapur Test Co",
            pf=13.00,
            esic=3.25,
            lwf=75.00,
            formulas={"wage_sheet": {"hra_pct": 5, "bonus_pct": 8.33, "leave_pct": 5}},
        )
        self.emp1 = Employee_detail.objects.create(
            company=self.company,
            balaji_emp_code="EMP001",
            name="Ramesh Kumar",
            uan_no="100123456789",
            esic_no="3100012345",
            basic=15239,
            calculation_days=27,
        )
        self.emp2 = Employee_detail.objects.create(
            company=self.company,
            balaji_emp_code="EMP002",
            name="Suresh Patel",
            uan_no="",  # Missing UAN
            esic_no="",
            basic=12519,
            calculation_days=27,
        )

        self.att_batch = AttendanceBatch.objects.create(
            company=self.company,
            payroll_month="2026-12",
            status="approved",
        )
        # Separate duty + OT rows for EMP001
        AttendanceRecord.objects.create(
            company=self.company,
            batch=self.att_batch,
            employee=self.emp1,
            attendance_date="2026-12",
            emp_code="EMP001",
            emp_name="Ramesh Kumar",
            payable_mandays=20,
            values={"paid_days": 20, "ot_hours": 0},
        )
        AttendanceRecord.objects.create(
            company=self.company,
            batch=self.att_batch,
            employee=self.emp1,
            attendance_date="2026-12",
            emp_code="EMP001",
            emp_name="Ramesh Kumar",
            payable_mandays=7,
            payable_ot=8,
            values={"paid_days": 7, "ot_hours": 8},
        )
        AttendanceRecord.objects.create(
            company=self.company,
            batch=self.att_batch,
            employee=self.emp2,
            attendance_date="2026-12",
            emp_code="EMP002",
            emp_name="Suresh Patel",
            payable_mandays=27,
            values={"paid_days": 27, "ot_hours": 0},
        )

    def test_compliance_template_save_and_formula_validation(self):
        res = self.client.get(f"/payroll/companies/{self.company.id}/compliance-template/")
        self.assertEqual(res.status_code, 200)
        tpl = res.data["template"]
        tpl["registration"]["epf_code"] = "APANT00999"
        tpl["sections"]["epfo"].append({
            "id": "custom_tot_pf",
            "field_code": "custom_tot_pf",
            "label": "Total PF",
            "group": "EPFO / PF",
            "formula_expression": "ee_pf + er_pf",
            "data_type": "currency",
            "visible": True,
        })
        save_res = self.client.post(
            f"/payroll/companies/{self.company.id}/compliance-template/",
            {"template": tpl},
            format="json",
        )
        self.assertEqual(save_res.status_code, 200)
        self.assertEqual(save_res.data["template"]["version"], 1)

        # Invalid formula must fail
        tpl["sections"]["epfo"][-1]["formula_expression"] = "__import__('os').system('echo x')"
        bad_res = self.client.post(
            f"/payroll/companies/{self.company.id}/compliance-template/",
            {"template": tpl},
            format="json",
        )
        self.assertEqual(bad_res.status_code, 400)

    def test_sync_aggregates_duty_and_ot_and_flags_missing_ids(self):
        batch = sync_company_compliance_for_month(self.company, "2026-12", user=self.user)
        self.assertEqual(batch.records.count(), 2)
        self.assertEqual(batch.status, "validation_required")
        self.assertEqual(batch.summary_totals["employees_covered"], 2)
        self.assertEqual(batch.summary_totals["missing_uan_count"], 1)

        rec1 = batch.records.get(employee=self.emp1)
        # 20 + 7 = 27 paid days -> earned basic = 15239 -> EPF wages capped at 15000 -> ee_pf = 1800
        self.assertEqual(float(rec1.epf_wages), 15000.0)
        self.assertEqual(float(rec1.ee_pf), 1800.0)

    def test_workflow_requires_references_and_ecr_does_not_auto_file(self):
        # Fix emp2 identifiers and resync
        self.emp2.uan_no = "100999888777"
        self.emp2.esic_no = "3100099988"
        self.emp2.save()

        sync_res = self.client.post(
            "/payroll/compliances/sync/",
            {"company": self.company.id, "payroll_month": "2026-12"},
            format="json",
        )
        self.assertEqual(sync_res.status_code, 200)
        self.assertEqual(sync_res.data["status"], "draft")

        # Export ECR & XLSX must not mark batch as filed
        ecr_res = self.client.get(f"/payroll/compliances/export-ecr/?company={self.company.id}&payroll_month=2026-12")
        self.assertEqual(ecr_res.status_code, 200)
        self.assertIn("100123456789#~#RAMESH KUMAR", ecr_res.content.decode("utf-8"))

        xlsx_res = self.client.get(f"/payroll/compliances/export-xlsx/?company={self.company.id}&payroll_month=2026-12&type=all")
        self.assertEqual(xlsx_res.status_code, 200)

        batch = ComplianceBatch.objects.get(company=self.company, payroll_month="2026-12")
        self.assertEqual(batch.status, "draft")

        # Ready for filing -> Filed (requires reference)
        r1 = self.client.post(
            "/payroll/compliances/transition/",
            {"company": self.company.id, "payroll_month": "2026-12", "status": "ready_for_filing"},
            format="json",
        )
        self.assertEqual(r1.status_code, 200)

        r_fail = self.client.post(
            "/payroll/compliances/transition/",
            {"company": self.company.id, "payroll_month": "2026-12", "status": "filed"},
            format="json",
        )
        self.assertEqual(r_fail.status_code, 400)

        r_filed = self.client.post(
            "/payroll/compliances/transition/",
            {"company": self.company.id, "payroll_month": "2026-12", "status": "filed", "reference": "TRRN-12345"},
            format="json",
        )
        self.assertEqual(r_filed.status_code, 200)
        self.assertEqual(r_filed.data["status"], "filed")

    def test_reopening_attendance_flags_compliance_needs_sync(self):
        sync_company_compliance_for_month(self.company, "2026-12", user=self.user)
        res = self.client.post(
            f"/payroll/attendance-batches/{self.att_batch.id}/transition/",
            {"status": "draft", "reason": "Correcting OT hours"},
            format="json",
        )
        self.assertEqual(res.status_code, 200)
        comp_batch = ComplianceBatch.objects.get(company=self.company, payroll_month="2026-12")
        self.assertTrue(comp_batch.needs_sync)

    def test_master_data_overview_endpoint(self):
        res = self.client.get("/payroll/dashboard/master-data-overview/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["kpis"]["total_companies"], 1)
        self.assertEqual(res.data["kpis"]["total_employees"], 2)
        self.assertEqual(res.data["kpis"]["active_employees"], 2)
        self.assertEqual(res.data["action_required"]["missing_uan"], 1)
        self.assertEqual(len(res.data["company_readiness"]), 1)

    def test_company_directory_and_delete_safeguard(self):
        dir_res = self.client.get("/payroll/companies/directory/")
        self.assertEqual(dir_res.status_code, 200)
        self.assertEqual(dir_res.data["kpis"]["assigned_employees"], 2)
        self.assertEqual(dir_res.data["companies"][0]["total_employees"], 2)
        self.assertTrue(dir_res.data["companies"][0]["has_dependent_records"])

        # Deleting company with assigned employees must be blocked
        del_res = self.client.delete(f"/payroll/companies/{self.company.id}/")
        self.assertEqual(del_res.status_code, 400)
