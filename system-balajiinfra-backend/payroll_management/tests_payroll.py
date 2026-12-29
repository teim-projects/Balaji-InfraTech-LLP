from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient

from .models import (
    AttendanceBatch,
    AttendanceRecord,
    Company,
    Employee_detail,
    PayrollBatch,
)


class PayrollModuleTests(TestCase):
    def setUp(self):
        User = get_user_model()
        self.user = User.objects.create_user(email="pay_admin@example.com", password="pass1234")
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)

        self.company = Company.objects.create(
            name="Payroll Test Co",
            formulas={"wage_sheet": {"hra_pct": 5, "bonus_pct": 8.33, "leave_pct": 5}},
        )
        self.other_company = Company.objects.create(name="Other Co")

        self.emp1 = Employee_detail.objects.create(
            company=self.company,
            balaji_emp_code="PAY001",
            name="Alice",
            basic=15000,
            calculation_days=27,
            bank_name="SBI",
            account_no="1234567890",
            ifsc_code="SBIN0001111",
        )
        self.emp_other = Employee_detail.objects.create(
            company=self.other_company,
            balaji_emp_code="OTH001",
            name="Bob",
            basic=15000,
        )

        self.att_batch = AttendanceBatch.objects.create(
            company=self.company,
            payroll_month="2026-12",
            status="approved",
        )
        AttendanceRecord.objects.create(
            company=self.company,
            batch=self.att_batch,
            employee=self.emp1,
            attendance_date="2026-12",
            emp_code="PAY001",
            emp_name="Alice",
            payable_mandays=27,
            values={"paid_days": 27, "ot_hours": 0},
        )

    def test_company_scoped_payroll_approval_payment_and_bank_export(self):
        # Overview & company detail must scope strictly to company's 1 record (not other_company)
        detail = self.client.get(f"/payroll/payrolls/company-detail/?company={self.company.id}&payroll_month=2026-12")
        self.assertEqual(detail.status_code, 200)
        recs = detail.data["batch"]["records"]
        self.assertEqual(len(recs), 1)
        rec_id = recs[0]["id"]

        # Cannot pay before approval
        pay_unapproved = self.client.post(
            "/payroll/payrolls/confirm-payment/",
            {"company": self.company.id, "payroll_month": "2026-12", "record_id": rec_id, "status": "paid", "payment_reference": "UTR1"},
            format="json",
        )
        self.assertEqual(pay_unapproved.status_code, 400)

        # Approve
        app_res = self.client.post(
            "/payroll/payrolls/approve/",
            {"company": self.company.id, "payroll_month": "2026-12", "approve_all": True},
            format="json",
        )
        self.assertEqual(app_res.status_code, 200)
        self.assertEqual(app_res.data["summary_totals"]["approved_employees"], 1)

        # Bank export must succeed and NOT mark as paid
        bank_res = self.client.get(f"/payroll/payrolls/export-bank/?company={self.company.id}&payroll_month=2026-12")
        self.assertEqual(bank_res.status_code, 200)
        batch = PayrollBatch.objects.get(company=self.company, payroll_month="2026-12")
        self.assertEqual(batch.records.first().payment_status, "awaiting_payment")

        # Partial payment then full payment
        part_res = self.client.post(
            "/payroll/payrolls/confirm-payment/",
            {"company": self.company.id, "payroll_month": "2026-12", "record_id": rec_id, "status": "partially_paid", "amount": 5000, "payment_reference": "UTR-PART"},
            format="json",
        )
        self.assertEqual(part_res.status_code, 200)
        self.assertEqual(part_res.data["records"][0]["payment_status"], "partially_paid")

        full_res = self.client.post(
            "/payroll/payrolls/confirm-payment/",
            {"company": self.company.id, "payroll_month": "2026-12", "record_id": rec_id, "status": "paid", "payment_reference": "UTR-FULL"},
            format="json",
        )
        self.assertEqual(full_res.status_code, 200)
        self.assertEqual(full_res.data["summary_totals"]["outstanding_payment"], 0.0)

    def test_billing_config_versioning_restore_and_pending_state(self):
        # Newly created company has no billing components -> Configuration Pending
        get_empty = self.client.get(f"/payroll/companies/{self.other_company.id}/billing-config/")
        self.assertEqual(get_empty.status_code, 200)
        self.assertFalse(get_empty.data["is_configured"])

        # Save initial billing config v1
        v1_res = self.client.post(
            f"/payroll/companies/{self.other_company.id}/billing-config/",
            {
                "effective_from": "2026-01-01",
                "reason": "Initial setup",
                "components": [
                    {"name": "PF Billing", "code": "pf_billing", "calculation_mode": "percentage", "calculation_base": "basic_plus_da", "rate_or_amount": 13.0, "unit": "monthly", "rounding_mode": "nearest_rupee", "is_active": True},
                    {"name": "Admin Charge", "code": "admin_service_charges", "calculation_mode": "percentage", "calculation_base": "ctc", "rate_or_amount": 7.0, "unit": "monthly", "rounding_mode": "two_decimals", "is_active": True},
                ],
            },
            format="json",
        )
        self.assertEqual(v1_res.status_code, 200)
        self.assertTrue(v1_res.data["is_configured"])
        v1_id = v1_res.data["versions"][0]["id"]

        # Update to v2 with custom formula and verify legacy field sync
        v2_res = self.client.post(
            f"/payroll/companies/{self.other_company.id}/billing-config/",
            {
                "effective_from": "2026-06-01",
                "reason": "Rate revision",
                "components": [
                    {"name": "PF Billing", "code": "pf_billing", "calculation_mode": "percentage", "calculation_base": "basic_plus_da", "rate_or_amount": 13.5, "unit": "monthly", "rounding_mode": "nearest_rupee", "is_active": True},
                    {"name": "Safety Fee", "code": "safety_fee", "calculation_mode": "formula", "calculation_base": "earned_gross", "rate_or_amount": 0, "formula_expression": "earned_gross * 0.01", "unit": "monthly", "rounding_mode": "two_decimals", "is_active": True, "is_custom": True},
                ],
            },
            format="json",
        )
        self.assertEqual(v2_res.status_code, 200)
        self.other_company.refresh_from_db()
        self.assertEqual(float(self.other_company.pf), 13.5)

        # Restore v1 -> creates v3 without deleting v1 or v2
        rest_res = self.client.post(
            f"/payroll/companies/{self.other_company.id}/billing-restore/",
            {"version_id": v1_id, "reason": "Reverting to 13%"},
            format="json",
        )
        self.assertEqual(rest_res.status_code, 200)
        self.assertEqual(len(rest_res.data["versions"]), 3)
        self.assertEqual(rest_res.data["versions"][0]["is_restored_from"], 1)
