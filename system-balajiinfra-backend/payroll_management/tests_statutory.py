import datetime
from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient
from rest_framework import status

from .models import (
    Company,
    Employee_detail,
    CompanySalaryCategory,
    CompanySalaryComponent,
    CompanyStatutoryRule,
    CompanyStatutoryConfigVersion,
    EmployeeSalaryStructure,
)
from .statutory_engine import (
    FormulaValidationError,
    calculate_nominal_salary_structure,
    get_default_salary_components_payload,
    get_default_statutory_rules_payload,
    topological_sort_components,
    validate_formula_expression,
)


class EmployeeStatutoryModuleTests(TestCase):
    def setUp(self):
        User = get_user_model()
        self.user = User.objects.create_user(email="test_admin@example.com", password="password123")
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)
        self.company_a = Company.objects.create(name="Alpha Infra")
        self.company_b = Company.objects.create(name="Beta Infra")

        self.cat_skilled = CompanySalaryCategory.objects.create(
            company=self.company_a,
            name="ITI's (Skilled)",
            code="SKILLED_ITI",
            basic_salary=15239.00,
            cca_site_allowance=0.00,
            transport_allowance=1500.00,
            other_fixed_allowances={"uniform_shoes": 300, "leave_encashment_ref": 733},
            default_calculation_days=27,
            is_active=True,
        )
        self.cat_unskilled = CompanySalaryCategory.objects.create(
            company=self.company_a,
            name="Un-Skilled",
            code="UNSKILLED",
            basic_salary=12519.00,
            cca_site_allowance=0.00,
            transport_allowance=1500.00,
            other_fixed_allowances={"uniform_shoes": 300, "leave_encashment_ref": 602},
            default_calculation_days=27,
            is_active=True,
        )

    def test_category_crud_duplicate_toggle_and_isolation(self):
        # Company A categories should not appear for Company B
        res_b = self.client.get(f"/payroll/salary-categories/?company={self.company_b.id}")
        self.assertEqual(res_b.status_code, status.HTTP_200_OK)
        self.assertEqual(len(res_b.data), 0)

        # Duplicate Skilled category in Company A
        dup_res = self.client.post(f"/payroll/salary-categories/{self.cat_skilled.id}/duplicate/")
        self.assertEqual(dup_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(dup_res.data["company"], self.company_a.id)
        self.assertIn("COPY", dup_res.data["code"])

        # Toggle inactive
        tog_res = self.client.post(f"/payroll/salary-categories/{dup_res.data['id']}/toggle-active/")
        self.assertEqual(tog_res.status_code, status.HTTP_200_OK)
        self.assertFalse(tog_res.data["is_active"])

    def test_skilled_5pct_vs_unskilled_10pct_hra_override(self):
        # Initialize company A defaults (HRA 5%)
        self.client.post("/payroll/salary-components/initialize-defaults/", {"company": self.company_a.id}, format="json")
        self.client.post("/payroll/statutory-rules/initialize-defaults/", {"company": self.company_a.id}, format="json")

        # Override Un-Skilled HRA to 10%
        CompanySalaryComponent.objects.create(
            company=self.company_a,
            category=self.cat_unskilled,
            code="hra",
            name="HRA",
            component_type="allowance",
            calculation_mode="percentage",
            percentage=10.0,
            calculation_base="basic",
            rounding_mode="two_decimals",
            include_in_gross=True,
            is_enabled=True,
        )

        # Skilled uses 5%
        res_skilled = self.client.post(
            "/payroll/employee-salary-structures/calculate-preview/",
            {"company": self.company_a.id, "category_id": self.cat_skilled.id},
            format="json",
        )
        self.assertEqual(res_skilled.status_code, status.HTTP_200_OK)
        self.assertEqual(res_skilled.data["components"]["hra"]["amount"], 761.95)

        # Un-Skilled uses 10%
        res_unskilled = self.client.post(
            "/payroll/employee-salary-structures/calculate-preview/",
            {"company": self.company_a.id, "category_id": self.cat_unskilled.id},
            format="json",
        )
        self.assertEqual(res_unskilled.status_code, status.HTTP_200_OK)
        self.assertEqual(res_unskilled.data["components"]["hra"]["amount"], 1251.9)
        self.assertEqual(res_unskilled.data["components"]["hra"]["source"], "Category Override")

    def test_disabled_and_zero_override_do_not_fallback_to_default(self):
        self.client.post("/payroll/salary-components/initialize-defaults/", {"company": self.company_a.id}, format="json")

        # Explicitly disable Bonus for Un-Skilled
        CompanySalaryComponent.objects.create(
            company=self.company_a,
            category=self.cat_unskilled,
            code="bonus",
            name="Bonus",
            component_type="earning",
            calculation_mode="percentage",
            percentage=8.33,
            calculation_base="basic",
            is_enabled=False,
        )
        # Override HRA to 0 fixed for Un-Skilled
        CompanySalaryComponent.objects.create(
            company=self.company_a,
            category=self.cat_unskilled,
            code="hra",
            name="HRA",
            component_type="allowance",
            calculation_mode="fixed",
            fixed_amount=0.00,
            include_in_gross=True,
            is_enabled=True,
        )

        res = self.client.post(
            "/payroll/employee-salary-structures/calculate-preview/",
            {"company": self.company_a.id, "category_id": self.cat_unskilled.id},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertNotIn("bonus", res.data["components"])
        self.assertEqual(res.data["components"]["hra"]["amount"], 0.0)

    def test_custom_components_dependency_and_limits(self):
        self.client.post("/payroll/salary-components/initialize-defaults/", {"company": self.company_a.id}, format="json")

        # Add custom component: skill_allowance = 1000
        CompanySalaryComponent.objects.create(
            company=self.company_a,
            code="skill_allowance",
            name="Skill Allowance",
            component_type="custom",
            calculation_mode="fixed",
            fixed_amount=1000.00,
            include_in_gross=True,
            is_enabled=True,
            is_custom=True,
            sort_order=15,
        )
        # Add dependent custom formula: special_incentive = IF(skill_allowance > 500, skill_allowance * 0.5, 0) capped at 400
        CompanySalaryComponent.objects.create(
            company=self.company_a,
            code="special_incentive",
            name="Special Incentive",
            component_type="custom",
            calculation_mode="formula",
            formula_expression="IF(skill_allowance > 500, skill_allowance * 0.5, 0)",
            max_limit=400.00,
            include_in_gross=True,
            is_enabled=True,
            is_custom=True,
            sort_order=16,
        )

        res = self.client.post(
            "/payroll/employee-salary-structures/calculate-preview/",
            {"company": self.company_a.id, "category_id": self.cat_skilled.id},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data["components"]["skill_allowance"]["amount"], 1000.0)
        self.assertEqual(res.data["components"]["special_incentive"]["amount"], 400.0)

    def test_formula_validation_errors_and_circular_dependencies(self):
        # Unknown variable
        with self.assertRaises(FormulaValidationError):
            validate_formula_expression("basic + unknown_field", known_variables={"basic"})

        # Self reference
        with self.assertRaises(FormulaValidationError):
            validate_formula_expression("hra + 100", known_variables={"hra"}, self_code="hra")

        # Division by zero
        with self.assertRaises(FormulaValidationError):
            validate_formula_expression("basic / 0", known_variables={"basic"})

        # Circular dependency
        with self.assertRaises(FormulaValidationError):
            topological_sort_components([
                {"code": "a", "calculation_mode": "formula", "formula_expression": "b + 1"},
                {"code": "b", "calculation_mode": "formula", "formula_expression": "a + 1"},
            ])

        # Validate endpoint returns 400 with readable detail
        bad_res = self.client.post(
            "/payroll/salary-components/validate-formula/",
            {"company": self.company_a.id, "code": "hra", "formula_expression": "hra * 2"},
            format="json",
        )
        self.assertEqual(bad_res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("detail", bad_res.data)

    def test_slab_based_statutory_rule_and_effective_date(self):
        self.client.post("/payroll/salary-components/initialize-defaults/", {"company": self.company_a.id}, format="json")
        CompanyStatutoryRule.objects.create(
            company=self.company_a,
            code="professional_tax",
            name="Professional Tax",
            contribution_side="employee",
            calculation_mode="slab",
            calculation_base="gross_salary",
            slabs=[
                {"min": 0, "max": 10000, "amount": 0},
                {"min": 10001, "max": 20000, "amount": 200},
                {"min": 20001, "max": None, "amount": 300},
            ],
            is_enabled=True,
            effective_from=datetime.date(2025, 1, 1),
        )
        res = self.client.post(
            "/payroll/employee-salary-structures/calculate-preview/",
            {"company": self.company_a.id, "category_id": self.cat_skilled.id},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data["statutory"]["professional_tax"]["amount"], 200.0)

    def test_employee_salary_structure_snapshot_not_mutated_by_config_changes(self):
        emp = Employee_detail.objects.create(
            name="Test Worker",
            company=self.company_a,
            salary_category=self.cat_skilled,
            category=self.cat_skilled.name,
            basic=15239.00,
            hra=761.95,
            gross_salary=17270.00,
            ctc=21500.00,
        )
        EmployeeSalaryStructure.objects.create(
            employee=emp,
            company=self.company_a,
            category=self.cat_skilled,
            category_name=self.cat_skilled.name,
            config_version=1,
            revision_number=1,
            gross_salary=17270.00,
            ctc=21500.00,
            is_current=True,
        )

        # Now change Skilled Basic Salary in Company A
        self.client.patch(
            f"/payroll/salary-categories/{self.cat_skilled.id}/",
            {"basic_salary": 18000.00},
            format="json",
        )

        # Existing saved employee salary structure must remain unchanged
        saved_struct = EmployeeSalaryStructure.objects.get(employee=emp, revision_number=1)
        self.assertEqual(float(saved_struct.gross_salary), 17270.00)
        self.assertEqual(float(saved_struct.ctc), 21500.00)
        # Version history should have incremented
        self.assertTrue(CompanyStatutoryConfigVersion.objects.filter(company=self.company_a).exists())
