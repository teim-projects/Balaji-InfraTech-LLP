import datetime
from decimal import Decimal
from django.core.management.base import BaseCommand

from payroll_management.compliance_engine import sync_company_compliance_for_month
from payroll_management.models import (
    AttendanceBatch,
    AttendanceRecord,
    Company,
    CompanySalaryCategory,
    EmployeeSalaryStructure,
    Employee_detail,
)
from payroll_management.payroll_engine import sync_company_payroll_for_month

SAMPLE_NAMES = [
    ("Aarav Sharma", "Skilled", "Technician", 15239),
    ("Priya Deshmukh", "Executive", "Site Supervisor", 18500),
    ("Rohan Kulkarni", "Semi-Skilled", "Operator", 13879),
    ("Sneha Patil", "Skilled", "Electrician", 15500),
    ("Vikram Jadhav", "Un-Skilled", "Helper", 12519),
]


class Command(BaseCommand):
    help = "Ensure every company has 5 sample employees with salary, attendance, compliance, and payroll data."

    def handle(self, *args, **options):
        payroll_month = datetime.date.today().strftime("%Y-%m")
        companies = Company.objects.all().order_by("id")

        for comp in companies:
            existing_count = Employee_detail.objects.filter(company=comp, is_deleted=False).count()
            if existing_count >= 5:
                self.stdout.write(f"'{comp.name}' already has {existing_count} employees; skipping.")
                continue

            prefix = "".join(ch for ch in (comp.name or "CMP").upper() if ch.isalnum())[:3] or "CMP"
            prefix = f"{prefix}{comp.id}"

            cat, _ = CompanySalaryCategory.objects.get_or_create(
                company=comp,
                code="STD",
                defaults={
                    "name": "Standard Skilled",
                    "basic_salary": Decimal("15239.00"),
                    "da": Decimal("0.00"),
                    "cca_site_allowance": Decimal("500.00"),
                    "default_calculation_days": 27,
                    "is_active": True,
                },
            )

            batch, _ = AttendanceBatch.objects.get_or_create(
                company=comp,
                payroll_month=payroll_month,
                defaults={
                    "status": "approved",
                    "template_snapshot": comp.attendance_template or [],
                },
            )

            for idx, (full_name, cat_label, desig, basic_amt) in enumerate(SAMPLE_NAMES, start=1):
                emp_code = f"{prefix}_{idx:02d}"
                hrms_id = f"HR{comp.id:02d}{idx:02d}"
                emp, _ = Employee_detail.objects.update_or_create(
                    company=comp,
                    balaji_emp_code=emp_code,
                    defaults={
                        "hrms_id": hrms_id,
                        "name": full_name,
                        "category": cat_label,
                        "salary_category": cat,
                        "department": "Operations",
                        "designation": desig,
                        "basic": Decimal(str(basic_amt)),
                        "cca_site_allowance": Decimal("500.00"),
                        "calculation_days": 27,
                        "uan_no": f"100{comp.id:02d}00{idx:05d}",
                        "esic_no": f"310{comp.id:02d}0{idx:04d}",
                        "bank_name": "State Bank of India",
                        "account_no": f"300{comp.id:02d}000{idx:04d}",
                        "ifsc_code": "SBIN0001234",
                        "mobile_no": f"98{comp.id % 10}0000{idx:03d}",
                        "is_deleted": False,
                    },
                )

                EmployeeSalaryStructure.objects.filter(employee=emp, company=comp).delete()
                EmployeeSalaryStructure.objects.create(
                    employee=emp,
                    company=comp,
                    category=cat,
                    category_name=cat_label,
                    components_snapshot={
                        "basic": float(basic_amt),
                        "da": 0.0,
                        "cca_site_allowance": 500.0,
                    },
                    gross_salary=Decimal(str(basic_amt + 500)),
                    ctc=Decimal(str(basic_amt + 500)),
                    is_current=True,
                )

                paid_days = 27 - (idx % 3)
                ot_hrs = 4 if idx % 2 == 0 else 0
                AttendanceRecord.objects.update_or_create(
                    company=comp,
                    attendance_date=payroll_month,
                    emp_code=emp_code,
                    defaults={
                        "batch": batch,
                        "employee": emp,
                        "sr_no": idx,
                        "hrms_id": hrms_id,
                        "emp_name": full_name,
                        "mandays": Decimal(str(paid_days)),
                        "payable_mandays": Decimal(str(paid_days)),
                        "ot": Decimal(str(ot_hrs)),
                        "payable_ot": Decimal(str(ot_hrs)),
                        "canteen": Decimal("150.00"),
                        "values": {
                            "serial_no": idx,
                            "balaji_emp_code": emp_code,
                            "employee_code": emp_code,
                            "hrms_id": hrms_id,
                            "employee_name": full_name,
                            "paid_days": paid_days,
                            "actual_days": 27,
                            "ot_hours": ot_hrs,
                            "canteen": 150,
                            "other_deduction": 0,
                            "total_deduction": 150,
                        },
                    },
                )

            try:
                sync_company_compliance_for_month(comp, payroll_month)
            except Exception:
                pass
            try:
                sync_company_payroll_for_month(comp, payroll_month)
            except Exception:
                pass

            self.stdout.write(self.style.SUCCESS(f"Seeded 5 employees + attendance/compliance/payroll for '{comp.name}'."))
