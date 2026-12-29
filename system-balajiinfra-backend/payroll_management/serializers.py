from rest_framework import serializers
from rest_framework.exceptions import ValidationError
from .models import (
    Employee_detail,
    Company,
    WageSheet,
    AttendanceRecord,
    CompanySalaryCategory,
    CompanySalaryComponent,
    CompanyStatutoryRule,
    CompanyStatutoryConfigVersion,
    EmployeeSalaryStructure,
    AttendanceBatch,
    AttendanceTemplateVersion,
    ComplianceTemplateVersion,
    ComplianceBatch,
    ComplianceRecord,
    PayrollBatch,
    PayrollRecord,
    CompanyBillingComponent,
    CompanyBillingVersion,
)
from .statutory_engine import (
    FormulaValidationError,
    extract_expression_variables,
    topological_sort_components,
)


class EmployeeDetailSerializer(serializers.ModelSerializer):
    class Meta:
        model = Employee_detail
        fields = "__all__"

    def validate_pan_number(self, value):
        if value:
            return str(value).strip().upper()
        return value


class WageSheetSerializer(serializers.ModelSerializer):
    company_name = serializers.CharField(source="company.name", read_only=True)

    class Meta:
        model = WageSheet
        fields = ["id", "company", "company_name", "name", "description", "is_active", "created_at"]


class CompanySerializer(serializers.ModelSerializer):
    wage_sheets = WageSheetSerializer(many=True, read_only=True)
    total_employees = serializers.SerializerMethodField()
    billing_configured = serializers.SerializerMethodField()

    class Meta:
        model = Company
        fields = [
            "id", "name", "description", "is_active", "created_at", "wage_sheets",
            "address", "vendor", "gst", "pf", "esic", "lwf", "uniform_charge", "admin_charge", "ctc", "salary_type",
            "wagesheet_template", "attendance_template", "compliance_template", "payroll_config", "formulas", "total_employees",
            "billing_configured",
        ]

    def get_total_employees(self, obj):
        return obj.employees.filter(is_deleted=False).count()

    def get_billing_configured(self, obj):
        return obj.billing_components.exists()


class AttendanceRecordSerializer(serializers.ModelSerializer):
    employee_data = serializers.SerializerMethodField()

    class Meta:
        model = AttendanceRecord
        fields = "__all__"

    def get_employee_data(self, obj):
        emp = getattr(obj, "employee", None)
        if not emp:
            return None
        return {
            "id": emp.id,
            "balaji_emp_code": str(emp.balaji_emp_code or ""),
            "hrms_id": str(emp.hrms_id or ""),
            "name": str(emp.name or ""),
            "company": emp.company_id,
            "company_name": str(emp.company.name if emp.company else ""),
            "department": str(emp.department or ""),
            "designation": str(emp.designation or ""),
            "category": str(emp.category or ""),
            "calculation_days": emp.calculation_days or 27,
            "sex": str(emp.sex or ""),
            "doj": str(emp.doj) if emp.doj else "",
            "mobile_no": str(emp.mobile_no or ""),
            "uan_no": str(emp.uan_no or ""),
            "esic_no": str(emp.esic_no or ""),
            "qualification": str(emp.qualification or ""),
        }


class CompanySalaryCategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = CompanySalaryCategory
        fields = "__all__"

    def validate(self, attrs):
        company = attrs.get("company") or getattr(self.instance, "company", None)
        code = attrs.get("code") or getattr(self.instance, "code", None)
        name = attrs.get("name") or getattr(self.instance, "name", None)
        if company and code:
            qs = CompanySalaryCategory.objects.filter(company=company, code__iexact=code.strip())
            if self.instance:
                qs = qs.exclude(pk=self.instance.pk)
            if qs.exists():
                raise ValidationError({"code": "Category code must be unique within this company."})
            attrs["code"] = code.strip()
        if company and name:
            qs = CompanySalaryCategory.objects.filter(company=company, name__iexact=name.strip())
            if self.instance:
                qs = qs.exclude(pk=self.instance.pk)
            if qs.exists():
                raise ValidationError({"name": "Category name must be unique within this company."})
            attrs["name"] = name.strip()
        return attrs


class CompanySalaryComponentSerializer(serializers.ModelSerializer):
    category_name = serializers.CharField(source="category.name", read_only=True, default=None)

    class Meta:
        model = CompanySalaryComponent
        fields = "__all__"

    def validate(self, attrs):
        company = attrs.get("company") or getattr(self.instance, "company", None)
        category = attrs.get("category", getattr(self.instance, "category", None))
        if category and company and category.company_id != company.id:
            raise ValidationError({"category": "Selected category does not belong to this company."})

        for expr_field in ("calculation_base", "formula_expression", "condition_expression", "true_expression", "false_expression"):
            expr = attrs.get(expr_field, getattr(self.instance, expr_field, ""))
            if expr and str(expr).strip():
                try:
                    extract_expression_variables(expr)
                except FormulaValidationError as exc:
                    raise ValidationError({expr_field: str(exc)})

        # Validate circular dependency across company/category components
        if company:
            code = attrs.get("code") or getattr(self.instance, "code", "")
            existing_qs = CompanySalaryComponent.objects.filter(company=company, category=category)
            if self.instance:
                existing_qs = existing_qs.exclude(pk=self.instance.pk)
            candidate_list = [
                {
                    "code": c.code,
                    "calculation_mode": c.calculation_mode,
                    "calculation_base": c.calculation_base,
                    "formula_expression": c.formula_expression,
                    "condition_expression": c.condition_expression,
                    "true_expression": c.true_expression,
                    "false_expression": c.false_expression,
                    "sort_order": c.sort_order,
                }
                for c in existing_qs
            ]
            candidate_list.append({
                "code": code,
                "calculation_mode": attrs.get("calculation_mode", getattr(self.instance, "calculation_mode", "fixed")),
                "calculation_base": attrs.get("calculation_base", getattr(self.instance, "calculation_base", "")),
                "formula_expression": attrs.get("formula_expression", getattr(self.instance, "formula_expression", "")),
                "condition_expression": attrs.get("condition_expression", getattr(self.instance, "condition_expression", "")),
                "true_expression": attrs.get("true_expression", getattr(self.instance, "true_expression", "")),
                "false_expression": attrs.get("false_expression", getattr(self.instance, "false_expression", "")),
                "sort_order": attrs.get("sort_order", getattr(self.instance, "sort_order", 0)),
            })
            try:
                topological_sort_components(candidate_list)
            except FormulaValidationError as exc:
                raise ValidationError({"formula_expression": str(exc)})

        return attrs


class CompanyStatutoryRuleSerializer(serializers.ModelSerializer):
    category_name = serializers.CharField(source="category.name", read_only=True, default=None)

    class Meta:
        model = CompanyStatutoryRule
        fields = "__all__"

    def validate(self, attrs):
        company = attrs.get("company") or getattr(self.instance, "company", None)
        category = attrs.get("category", getattr(self.instance, "category", None))
        if category and company and category.company_id != company.id:
            raise ValidationError({"category": "Selected category does not belong to this company."})

        for expr_field in ("calculation_base", "eligibility_condition", "formula_expression"):
            expr = attrs.get(expr_field, getattr(self.instance, expr_field, ""))
            if expr and str(expr).strip():
                try:
                    extract_expression_variables(expr)
                except FormulaValidationError as exc:
                    raise ValidationError({expr_field: str(exc)})
        return attrs


class CompanyStatutoryConfigVersionSerializer(serializers.ModelSerializer):
    created_by_name = serializers.CharField(source="created_by.username", read_only=True, default="")

    class Meta:
        model = CompanyStatutoryConfigVersion
        fields = "__all__"


class EmployeeSalaryStructureSerializer(serializers.ModelSerializer):
    class Meta:
        model = EmployeeSalaryStructure
        fields = "__all__"


class AttendanceTemplateVersionSerializer(serializers.ModelSerializer):
    created_by_name = serializers.CharField(source="created_by.email", read_only=True, default="")

    class Meta:
        model = AttendanceTemplateVersion
        fields = "__all__"


class AttendanceBatchSerializer(serializers.ModelSerializer):
    class Meta:
        model = AttendanceBatch
        fields = "__all__"


class ComplianceTemplateVersionSerializer(serializers.ModelSerializer):
    created_by_name = serializers.CharField(source="created_by.email", read_only=True, default="")

    class Meta:
        model = ComplianceTemplateVersion
        fields = "__all__"


class ComplianceRecordSerializer(serializers.ModelSerializer):
    class Meta:
        model = ComplianceRecord
        fields = "__all__"


class ComplianceBatchSerializer(serializers.ModelSerializer):
    company_name = serializers.CharField(source="company.name", read_only=True)
    records = ComplianceRecordSerializer(many=True, read_only=True)

    class Meta:
        model = ComplianceBatch
        fields = "__all__"


class PayrollRecordSerializer(serializers.ModelSerializer):
    class Meta:
        model = PayrollRecord
        fields = "__all__"


class PayrollBatchSerializer(serializers.ModelSerializer):
    company_name = serializers.CharField(source="company.name", read_only=True)
    records = PayrollRecordSerializer(many=True, read_only=True)

    class Meta:
        model = PayrollBatch
        fields = "__all__"


class CompanyBillingComponentSerializer(serializers.ModelSerializer):
    class Meta:
        model = CompanyBillingComponent
        fields = "__all__"


class CompanyBillingVersionSerializer(serializers.ModelSerializer):
    updated_by_name = serializers.CharField(source="updated_by.email", read_only=True, default="")

    class Meta:
        model = CompanyBillingVersion
        fields = "__all__"