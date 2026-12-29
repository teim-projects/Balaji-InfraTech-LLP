from django.db import migrations


OBSERVED_CATEGORIES = [
    {"name": "ITI's (Skilled)", "code": "SKILLED_ITI", "basic_salary": 15239.00, "cca_site_allowance": 0.00, "leave_encashment_ref": 733.00, "match_tokens": ["iti", "skilled"]},
    {"name": "12th (Semi-Skilled)", "code": "SEMI_SKILLED_12TH", "basic_salary": 13879.00, "cca_site_allowance": 0.00, "leave_encashment_ref": 668.00, "match_tokens": ["12th", "semiskilled"]},
    {"name": "Un-Skilled", "code": "UNSKILLED", "basic_salary": 12519.00, "cca_site_allowance": 0.00, "leave_encashment_ref": 602.00, "match_tokens": ["unskilled"]},
    {"name": "Diploma (Skilled-1)", "code": "DIPLOMA_SKILLED_1", "basic_salary": 15239.00, "cca_site_allowance": 500.00, "leave_encashment_ref": 733.00, "match_tokens": ["diploma"]},
    {"name": "Shift Supervisors", "code": "SHIFT_SUPERVISORS", "basic_salary": 15239.00, "cca_site_allowance": 1000.00, "leave_encashment_ref": 733.00, "match_tokens": ["supervisor", "shiftsupervisor"]},
    {"name": "Hydra Driver (Skilled)", "code": "HYDRA_DRIVER_SKILLED", "basic_salary": 15239.00, "cca_site_allowance": 2000.00, "leave_encashment_ref": 733.00, "match_tokens": ["hydra"]},
    {"name": "Welder", "code": "WELDER", "basic_salary": 15239.00, "cca_site_allowance": 0.00, "leave_encashment_ref": 733.00, "match_tokens": ["welder"]},
    {"name": "Executive", "code": "EXECUTIVE", "basic_salary": 15239.00, "cca_site_allowance": 0.00, "leave_encashment_ref": 733.00, "match_tokens": ["executive"]},
    {"name": "Managerial", "code": "MANAGERIAL", "basic_salary": 15239.00, "cca_site_allowance": 0.00, "leave_encashment_ref": 733.00, "match_tokens": ["managerial"]},
]


def _normalize(val):
    return "".join(ch for ch in str(val or "").lower() if ch.isalnum())


def migrate_observed_categories(apps, schema_editor):
    Company = apps.get_model("payroll_management", "Company")
    Employee = apps.get_model("payroll_management", "Employee_detail")
    CompanySalaryCategory = apps.get_model("payroll_management", "CompanySalaryCategory")
    CompanyStatutoryConfigVersion = apps.get_model("payroll_management", "CompanyStatutoryConfigVersion")

    for company in Company.objects.all():
        emp_qs = Employee.objects.filter(company=company, is_deleted=False)
        if not emp_qs.exists():
            continue

        # Only migrate observed categories for companies whose employees actually use them
        matched_any = False
        emp_cats = set(_normalize(c) for c in emp_qs.values_list("category", flat=True) if c)
        for cat in OBSERVED_CATEGORIES:
            if any(tok in ec for ec in emp_cats for tok in cat["match_tokens"]):
                matched_any = True
                break

        if not matched_any:
            continue

        for cat in OBSERVED_CATEGORIES:
            CompanySalaryCategory.objects.get_or_create(
                company=company,
                code=cat["code"],
                defaults={
                    "name": cat["name"],
                    "basic_salary": cat["basic_salary"],
                    "da": 0.00,
                    "cca_site_allowance": cat["cca_site_allowance"],
                    "attendance_bonus_default": 0.00,
                    "transport_allowance": 1500.00,
                    "other_fixed_allowances": {
                        "uniform_shoes": 300.00,
                        "leave_encashment_ref": cat["leave_encashment_ref"],
                    },
                    "default_calculation_days": 27,
                    "is_active": True,
                },
            )

        if not CompanyStatutoryConfigVersion.objects.filter(company=company).exists():
            CompanyStatutoryConfigVersion.objects.create(
                company=company,
                version_number=1,
                change_type="initial_seed",
                summary="Migrated observed salary categories for this company",
                snapshot={},
            )


def noop_reverse(apps, schema_editor):
    pass


class Migration(migrations.Migration):

    dependencies = [
        ("payroll_management", "0036_employee_detail_custom_salary_components_and_more"),
    ]

    operations = [
        migrations.RunPython(migrate_observed_categories, noop_reverse),
    ]
