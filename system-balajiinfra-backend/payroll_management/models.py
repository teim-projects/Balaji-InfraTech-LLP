import datetime
from django.db import models
from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError

User = get_user_model()


# ---------------------------------------------------------
# Balaji InfraTech Models (HR & Payroll Management)
# ---------------------------------------------------------

def default_wagesheet_template():
    """Default 70-column Wage Sheet template matching the standard IRN Wage Sheet."""
    groups = [
        ("MEMBER DETAILS", "#475569", [
            "S.NO.", "EMP Code", "NAME", "FATHER NAME", "SEX", "ADDRESS",
            "DOB", "DOJ", "ADHAR NO.", "BANK NAME", "A/C NO.", "IFSC CODE",
            "UAN NO.", "ESIC NO", "MOBILE NO", "NOMINEE", "Department",
            "Designation", "CATEGORY",
        ]),
        ("DAYS DATA", "#2563eb", [
            "Calc Days", "Work Days", "C Off", "PH", "Paid Days",
            "OT Hrs", "Arrear Pay", "Canteen", "Advance", "Other Ded",
        ]),
        ("RATES (MONTHLY BASE)", "#d97706", [
            "Basic", "HRA", "CCA/Site", "Att Bonus", "Bonus", "Leave Enc",
            "Gross Salary", "Transport", "PF 13%", "ESIC 3.25%", "Uniform",
            "Services 7%", "CTC", "Per Day CTC", "Site Paid Rate", "Site Bill Rate",
        ]),
        ("EARNINGS", "#059669", [
            "Basic", "HRA", "CCA/Site", "Incentive", "Bonus", "Leave Enc",
            "Transport", "Site Allow", "Arrear Pay", "Gross Earning",
        ]),
        ("DEDUCTIONS", "#e11d48", [
            "PF 12%", "ESIC 0.75%", "P.Tax", "Advance", "Other Ded",
            "Canteen", "LWF", "Total Ded", "Net Salary",
        ]),
        ("BILLING SUMMARY", "#7c3aed", [
            "PF @13%", "ESIC @3.25%", "LWF", "Uniform",
            "Admin Rate (7%)", "Billing CTC",
        ]),
    ]
    template = []
    idx = 1
    for group_name, color, labels in groups:
        for label in labels:
            template.append({
                "id": f"ws_col_{idx}",
                "label": label,
                "group": group_name,
                "color": color,
            })
            idx += 1
    return template


def default_attendance_template():
    """Default 18-column Attendance & Deduction template."""
    groups = [
        ("MEMBER DETAILS", "#475569", [
            "SR.NO", "EMPLOYEE CODE", "EMPLOYEE NAME",
        ]),
        ("ATTENDANCE DATA", "#2563eb", [
            "MANDAY", "OT", "EXTRA DAY", "EXTRA OT",
            "PAYABLE MANDAYS", "PAYABLE OT", "REMARK",
        ]),
        ("ADD DEDUCTION", "#e11d48", [
            "OTHER", "SHOWS & TSHIRT", "RASHAN", "ROOM RENT",
            "LIGHT BILL", "LPG", "TOTAL DEDUCTION", "EXTRA DEDUCTIONS",
        ]),
    ]
    template = []
    idx = 1
    for group_name, color, labels in groups:
        for label in labels:
            template.append({
                "id": f"att_col_{idx}",
                "label": label,
                "group": group_name,
                "color": color,
            })
            idx += 1
    return template


class Company(models.Model):
    name = models.CharField(max_length=255)
    address = models.TextField(blank=True, null=True)
    vendor = models.CharField(max_length=255, blank=True, null=True)
    gst = models.CharField(max_length=50, blank=True, null=True)
    
    # Billing Section Fields
    pf = models.DecimalField(max_digits=10, decimal_places=2, blank=True, null=True, default=13.00)
    esic = models.DecimalField(max_digits=10, decimal_places=2, blank=True, null=True, default=3.25)
    lwf = models.DecimalField(max_digits=10, decimal_places=2, blank=True, null=True, default=75.00)
    uniform_charge = models.DecimalField(max_digits=10, decimal_places=2, blank=True, null=True, default=300.00)
    admin_charge = models.DecimalField(max_digits=10, decimal_places=2, blank=True, null=True, default=7.00)
    ctc = models.DecimalField(max_digits=12, decimal_places=2, blank=True, null=True)
    wagesheet_template = models.JSONField(default=default_wagesheet_template, blank=True)
    attendance_template = models.JSONField(default=default_attendance_template, blank=True)
    compliance_template = models.JSONField(default=dict, blank=True)
    payroll_config = models.JSONField(default=dict, blank=True)
    formulas = models.JSONField(default=dict, blank=True)

    description = models.TextField(blank=True, null=True)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    SALARY_TYPE_CHOICES = (
        ('daily', 'Daily'),
        ('monthly', 'Monthly'),
    )
    salary_type = models.CharField(max_length=20, choices=SALARY_TYPE_CHOICES, default='monthly')

    class Meta:
        db_table = 'balaji_company'
        verbose_name = 'Company'
        verbose_name_plural = 'Companies'

    def __str__(self):
        return self.name


class WageSheet(models.Model):
    company = models.ForeignKey(Company, on_delete=models.CASCADE, related_name='wage_sheets')
    name = models.CharField(max_length=255)
    description = models.TextField(blank=True, null=True)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'balaji_wagesheet'
        verbose_name = 'Wage Sheet'
        verbose_name_plural = 'Wage Sheets'

    def __str__(self):
        return f"{self.name} ({self.company.name})"


class Employee_detail(models.Model):
    GENDER_CHOICES = (
        ('Male', 'Male'),
        ('Female', 'Female'),
        ('Other', 'Other'),
    )

    balaji_emp_code = models.CharField(max_length=100, blank=True, null=True)
    hrms_id = models.CharField(max_length=100, blank=True, null=True)
    salutation = models.CharField(max_length=20, choices=[('Mr.', 'Mr.'), ('Mrs.', 'Mrs.'), ('Miss', 'Miss'), ('Ms.', 'Ms.'), ('Dr.', 'Dr.')], default='Mr.')
    name = models.CharField(max_length=255)
    sex = models.CharField(max_length=20, choices=GENDER_CHOICES, default='Male')
    marital_status = models.CharField(max_length=20, choices=[('Married', 'Married'), ('Not Married', 'Not Married')], default='Not Married')
    current_address_line1 = models.CharField(max_length=255, blank=True, null=True)
    current_address_line2 = models.CharField(max_length=255, blank=True, null=True)
    current_address_state = models.CharField(max_length=100, blank=True, null=True)
    current_address_city = models.CharField(max_length=100, blank=True, null=True)
    current_address_pincode = models.CharField(max_length=20, blank=True, null=True)
    permanent_address_line1 = models.CharField(max_length=255, blank=True, null=True)
    permanent_address_line2 = models.CharField(max_length=255, blank=True, null=True)
    permanent_address_state = models.CharField(max_length=100, blank=True, null=True)
    permanent_address_city = models.CharField(max_length=100, blank=True, null=True)
    permanent_address_pincode = models.CharField(max_length=20, blank=True, null=True)
    is_permanent_same_as_current = models.BooleanField(default=False)
    dob = models.DateField(null=True, blank=True)
    doj = models.DateField(null=True, blank=True)

    adhar_no = models.CharField(max_length=50, blank=True, null=True)
    bank_name = models.CharField(max_length=255, blank=True, null=True)
    account_no = models.CharField(max_length=50, blank=True, null=True)
    ifsc_code = models.CharField(max_length=50, blank=True, null=True)
    uan_no = models.CharField(max_length=50, blank=True, null=True)
    esic_no = models.CharField(max_length=50, blank=True, null=True)
    mobile_no = models.CharField(max_length=20, blank=True, null=True)
    whatsapp_no = models.CharField(max_length=20, blank=True, null=True)
    email = models.EmailField(blank=True, null=True)
    photo = models.FileField(upload_to='employee_photos/', blank=True, null=True)
    nominee_name = models.CharField(max_length=255, blank=True, null=True)
    nominee_relation = models.CharField(max_length=100, blank=True, null=True)

    father_or_husband_name = models.CharField(max_length=255, blank=True, null=True)
    qualification = models.CharField(max_length=255, blank=True, null=True)
    emergency_contact_no = models.CharField(max_length=20, blank=True, null=True)
    pan_number = models.CharField(max_length=20, blank=True, null=True)
    pan_image = models.FileField(upload_to='employee_documents/', blank=True, null=True)
    adhar_image = models.FileField(upload_to='employee_documents/', blank=True, null=True)
    identity_mark = models.CharField(max_length=255, blank=True, null=True)
    
    current_address_taluka = models.CharField(max_length=100, blank=True, null=True)
    permanent_address_taluka = models.CharField(max_length=100, blank=True, null=True)
    permanent_address_mobile_no = models.CharField(max_length=20, blank=True, null=True)

    bank_holder_name = models.CharField(max_length=255, blank=True, null=True)

    reference_1_name_address = models.TextField(blank=True, null=True)
    reference_1_mobile = models.CharField(max_length=20, blank=True, null=True)
    reference_2_name_address = models.TextField(blank=True, null=True)
    reference_2_mobile = models.CharField(max_length=20, blank=True, null=True)

    signature_image = models.FileField(upload_to='employee_documents/', blank=True, null=True)
    education_certificate = models.FileField(upload_to='employee_documents/', blank=True, null=True)
    experience_certificate = models.FileField(upload_to='employee_documents/', blank=True, null=True)
    remark = models.TextField(blank=True, null=True)

    department = models.CharField(max_length=100, blank=True, null=True)
    designation = models.CharField(max_length=100, blank=True, null=True)
    category = models.CharField(max_length=100, blank=True, null=True)

    company = models.ForeignKey(Company, on_delete=models.SET_NULL, null=True, blank=True, related_name='employees')
    salary_category = models.ForeignKey(
        'CompanySalaryCategory',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='employees',
    )
    wage_sheet = models.ForeignKey(WageSheet, on_delete=models.SET_NULL, null=True, blank=True, related_name='employees')
    salary_override_reason = models.TextField(blank=True, default='')
    custom_salary_components = models.JSONField(default=dict, blank=True)

    calculation_days = models.IntegerField(default=27, blank=True, null=True)

    basic = models.DecimalField(max_digits=12, decimal_places=2, default=15525.00)
    hra = models.DecimalField(max_digits=12, decimal_places=2, default=776.25)
    cca_site_allowance = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    attendance_bonus = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    bonus = models.DecimalField(max_digits=12, decimal_places=2, default=1293.00)
    leave_encashment = models.DecimalField(max_digits=12, decimal_places=2, default=776.00)
    gross_salary = models.DecimalField(max_digits=12, decimal_places=2, default=18371.00)
    transport = models.DecimalField(max_digits=12, decimal_places=2, default=1500.00)
    pf_13 = models.DecimalField(max_digits=12, decimal_places=2, default=1950.00)
    esic_3_25 = models.DecimalField(max_digits=12, decimal_places=2, default=555.00)
    uniform_shoes = models.DecimalField(max_digits=12, decimal_places=2, default=300.00)
    services_7 = models.DecimalField(max_digits=12, decimal_places=2, default=1482.00)
    ctc = models.DecimalField(max_digits=12, decimal_places=2, default=24158.00)
    per_day_ctc = models.DecimalField(max_digits=12, decimal_places=2, default=894.74)
    site_allowance_paid_rate = models.DecimalField(max_digits=12, decimal_places=2, default=75.47)
    site_allowance_billing_rate = models.DecimalField(max_digits=12, decimal_places=2, default=83.38)

    is_deleted = models.BooleanField(default=False)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'balaji_employee'
        verbose_name = 'Employee Detail'
        verbose_name_plural = 'Employee Details'

    def __str__(self):
        return f"{self.balaji_emp_code or ''} - {self.name}".strip()

    def generate_emp_code(self):
        import re
        all_codes = Employee_detail.objects.values_list('balaji_emp_code', flat=True)
        nums = []
        for code in all_codes:
            if code:
                m = re.search(r'B?(\d+)', str(code), re.IGNORECASE)
                if m:
                    try:
                        nums.append(int(m.group(1)))
                    except ValueError:
                        pass
        next_num = max(nums) + 1 if nums else 1
        return f"B{next_num:03d}"

    def save(self, *args, **kwargs):
        if not self.balaji_emp_code or not str(self.balaji_emp_code).strip():
            self.balaji_emp_code = self.generate_emp_code()

        if self.pan_number:
            self.pan_number = str(self.pan_number).strip().upper()

        # If basic is 0 or missing, default to 15525.00
        if not self.basic or float(self.basic) <= 0:
            self.basic = 15525.00

        basic_f = float(self.basic)
        if not self.hra or float(self.hra) <= 0:
            self.hra = round(basic_f * 0.05, 2)
        if not self.bonus or float(self.bonus) <= 0:
            self.bonus = round(basic_f * 0.0833, 2)
        if not self.leave_encashment or float(self.leave_encashment) <= 0:
            self.leave_encashment = round(basic_f * 0.05, 2)

        cca_f = float(self.cca_site_allowance or 0)
        att_f = float(self.attendance_bonus or 0)
        calculated_gross = round(basic_f + float(self.hra) + cca_f + att_f + float(self.bonus) + float(self.leave_encashment), 2)
        if not self.gross_salary or float(self.gross_salary) <= 1.2:
            self.gross_salary = calculated_gross

        if not self.transport or float(self.transport) <= 0:
            self.transport = 1500.00
        if not self.pf_13 or float(self.pf_13) <= 0:
            self.pf_13 = round(15000.0 * 0.13 if basic_f > 15000 else basic_f * 0.13, 2)
        if not self.esic_3_25 or float(self.esic_3_25) <= 0:
            self.esic_3_25 = round((float(self.gross_salary) - float(self.bonus)) * 0.0325, 2)
        if not self.uniform_shoes or float(self.uniform_shoes) <= 0:
            self.uniform_shoes = 300.00
        if not self.services_7 or float(self.services_7) <= 0:
            self.services_7 = round((float(self.gross_salary) + float(self.transport) + float(self.esic_3_25) + float(self.uniform_shoes)) * 0.07, 2)
        if not self.ctc or float(self.ctc) <= 0:
            self.ctc = round(float(self.gross_salary) + float(self.transport) + float(self.pf_13) + float(self.esic_3_25) + float(self.uniform_shoes) + float(self.services_7), 2)

        days = int(self.calculation_days or 27)
        if (not self.per_day_ctc or float(self.per_day_ctc) <= 0) and days > 0:
            self.per_day_ctc = round(float(self.ctc) / days, 2)
        if (not self.site_allowance_paid_rate or float(self.site_allowance_paid_rate) <= 0) and days > 0:
            self.site_allowance_paid_rate = round((basic_f + float(self.hra) + cca_f) / days / 8.0, 2)
        if not self.site_allowance_billing_rate or float(self.site_allowance_billing_rate) <= 0:
            self.site_allowance_billing_rate = round(float(self.site_allowance_paid_rate) * 1.0325 * 1.07, 2)

        super().save(*args, **kwargs)

# Model alias
Employee = Employee_detail


class AttendanceBatch(models.Model):
    STATUS_CHOICES = (
        ('draft', 'Draft'),
        ('submitted', 'Submitted'),
        ('approved', 'Approved'),
        ('locked', 'Locked'),
    )

    company = models.ForeignKey(Company, on_delete=models.CASCADE, related_name='attendance_batches')
    payroll_month = models.CharField(max_length=20)
    period_start = models.DateField(null=True, blank=True)
    period_end = models.DateField(null=True, blank=True)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='draft')
    template_version = models.PositiveIntegerField(default=1)
    formula_version = models.PositiveIntegerField(default=1)
    template_snapshot = models.JSONField(default=list, blank=True)

    submitted_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name='submitted_att_batches')
    submitted_at = models.DateTimeField(null=True, blank=True)
    approved_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name='approved_att_batches')
    approved_at = models.DateTimeField(null=True, blank=True)
    locked_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name='locked_att_batches')
    locked_at = models.DateTimeField(null=True, blank=True)

    created_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name='created_att_batches')
    updated_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name='updated_att_batches')
    audit_log = models.JSONField(default=list, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'balaji_attendance_batch'
        ordering = ['-payroll_month', '-created_at']

    def __str__(self):
        return f"{self.company.name} - {self.payroll_month} ({self.status})"


class AttendanceTemplateVersion(models.Model):
    company = models.ForeignKey(Company, on_delete=models.CASCADE, related_name='attendance_template_versions')
    version_number = models.PositiveIntegerField(default=1)
    columns = models.JSONField(default=list, blank=True)
    change_summary = models.TextField(blank=True, default='')
    created_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'balaji_attendance_template_version'
        ordering = ['-version_number', '-created_at']

    def __str__(self):
        return f"{self.company.name} Attendance Template v{self.version_number}"


class AttendanceRecord(models.Model):
    company = models.ForeignKey(Company, on_delete=models.CASCADE, related_name='attendance_records')
    batch = models.ForeignKey(AttendanceBatch, on_delete=models.SET_NULL, null=True, blank=True, related_name='records')
    employee = models.ForeignKey(Employee_detail, on_delete=models.SET_NULL, null=True, blank=True, related_name='attendance_records')
    attendance_date = models.CharField(max_length=20)
    sr_no = models.IntegerField(default=1)
    emp_code = models.CharField(max_length=100, blank=True, null=True)
    hrms_id = models.CharField(max_length=100, blank=True, null=True)
    emp_name = models.CharField(max_length=255, blank=True, null=True)
    mandays = models.DecimalField(max_digits=10, decimal_places=2, default=0.00)
    ot = models.DecimalField(max_digits=10, decimal_places=2, default=0.00)
    extra_days = models.DecimalField(max_digits=10, decimal_places=2, default=0.00)
    extra_ot = models.DecimalField(max_digits=10, decimal_places=2, default=0.00)
    payable_mandays = models.DecimalField(max_digits=10, decimal_places=2, default=0.00)
    payable_ot = models.DecimalField(max_digits=10, decimal_places=2, default=0.00)
    remark = models.TextField(blank=True, null=True)

    deduction_other = models.DecimalField(max_digits=10, decimal_places=2, default=0.00)
    deduction_shows_tshirt = models.DecimalField(max_digits=10, decimal_places=2, default=0.00)
    deduction_rashan = models.DecimalField(max_digits=10, decimal_places=2, default=0.00)
    deduction_room_rent = models.DecimalField(max_digits=10, decimal_places=2, default=0.00)
    deduction_light_bill = models.DecimalField(max_digits=10, decimal_places=2, default=0.00)
    deduction_lpg = models.DecimalField(max_digits=10, decimal_places=2, default=0.00)
    total_deduction = models.DecimalField(max_digits=10, decimal_places=2, default=0.00)
    extra_deductions = models.DecimalField(max_digits=10, decimal_places=2, default=0.00)

    pf = models.DecimalField(max_digits=10, decimal_places=2, default=0.00)
    esic = models.DecimalField(max_digits=10, decimal_places=2, default=0.00)
    ptax = models.DecimalField(max_digits=10, decimal_places=2, default=0.00)
    canteen = models.DecimalField(max_digits=10, decimal_places=2, default=0.00)
    lwf = models.DecimalField(max_digits=10, decimal_places=2, default=0.00)
    custom_fields = models.JSONField(default=dict, blank=True)
    template_version = models.PositiveIntegerField(default=1)
    formula_version = models.PositiveIntegerField(default=1)
    values = models.JSONField(default=dict, blank=True)
    overrides = models.JSONField(default=dict, blank=True)
    override_reason = models.TextField(blank=True, default='')

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'balaji_attendance_record'
        verbose_name = 'Attendance Record'
        verbose_name_plural = 'Attendance Records'

    def __str__(self):
        return f"{self.company.name} - {self.emp_name} ({self.attendance_date})"


class CompanySalaryCategory(models.Model):
    PAY_FREQUENCY_CHOICES = (
        ('monthly', 'Monthly'),
        ('daily', 'Daily'),
        ('hourly', 'Hourly'),
    )
    company = models.ForeignKey(Company, on_delete=models.CASCADE, related_name='salary_categories')
    name = models.CharField(max_length=150)
    code = models.CharField(max_length=80)
    pay_frequency = models.CharField(max_length=20, choices=PAY_FREQUENCY_CHOICES, default='monthly')
    basic_salary = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    da = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    cca_site_allowance = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    attendance_bonus_default = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    transport_allowance = models.DecimalField(max_digits=12, decimal_places=2, default=1500.00)
    other_fixed_allowances = models.JSONField(default=dict, blank=True)
    default_calculation_days = models.PositiveIntegerField(default=27)
    standard_working_hours = models.DecimalField(max_digits=5, decimal_places=2, default=8.00)
    effective_from = models.DateField(default=datetime.date.today)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'balaji_company_salary_category'
        ordering = ['id']
        constraints = [
            models.UniqueConstraint(fields=['company', 'code'], name='uniq_company_salary_category_code'),
            models.UniqueConstraint(fields=['company', 'name'], name='uniq_company_salary_category_name'),
        ]

    def __str__(self):
        return f"{self.company.name} - {self.name} ({self.code})"


class CompanySalaryComponent(models.Model):
    COMPONENT_TYPE_CHOICES = (
        ('earning', 'Earning'),
        ('allowance', 'Allowance'),
        ('summary', 'Summary'),
        ('custom', 'Custom'),
    )
    CALCULATION_MODE_CHOICES = (
        ('fixed', 'Fixed Amount'),
        ('category_fixed', 'Category-wise Fixed Amount'),
        ('percentage', 'Percentage'),
        ('manual', 'Manual Input'),
        ('formula', 'Custom Formula'),
        ('conditional', 'Conditional Formula'),
    )
    ROUNDING_CHOICES = (
        ('none', 'No Rounding'),
        ('two_decimals', '2 Decimals'),
        ('round', 'Nearest Integer'),
        ('ceil', 'Round Up (Ceil)'),
        ('floor', 'Round Down (Floor)'),
    )

    company = models.ForeignKey(Company, on_delete=models.CASCADE, related_name='salary_components')
    category = models.ForeignKey(
        CompanySalaryCategory,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name='component_overrides',
    )
    code = models.CharField(max_length=80)
    name = models.CharField(max_length=150)
    component_type = models.CharField(max_length=30, choices=COMPONENT_TYPE_CHOICES, default='earning')
    calculation_mode = models.CharField(max_length=30, choices=CALCULATION_MODE_CHOICES, default='fixed')
    fixed_amount = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    percentage = models.DecimalField(max_digits=8, decimal_places=4, default=0.0000)
    calculation_base = models.CharField(max_length=120, blank=True, default='basic')
    formula_expression = models.TextField(blank=True, default='')
    condition_expression = models.TextField(blank=True, default='')
    true_expression = models.TextField(blank=True, default='')
    false_expression = models.TextField(blank=True, default='')
    rounding_mode = models.CharField(max_length=20, choices=ROUNDING_CHOICES, default='two_decimals')
    min_limit = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    max_limit = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    include_in_gross = models.BooleanField(default=False)
    include_in_ctc = models.BooleanField(default=False)
    is_enabled = models.BooleanField(default=True)
    is_custom = models.BooleanField(default=False)
    sort_order = models.PositiveIntegerField(default=0)
    effective_from = models.DateField(default=datetime.date.today)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'balaji_company_salary_component'
        ordering = ['sort_order', 'id']

    def __str__(self):
        scope = self.category.name if self.category else "Company Default"
        return f"{self.company.name} [{scope}] - {self.name} ({self.code})"


class CompanyStatutoryRule(models.Model):
    SIDE_CHOICES = (
        ('employee', 'Employee Contribution'),
        ('employer', 'Employer Contribution'),
    )
    CALCULATION_MODE_CHOICES = (
        ('percentage', 'Percentage'),
        ('fixed', 'Fixed Amount'),
        ('slab', 'Slab-based'),
        ('formula', 'Custom Formula'),
        ('conditional', 'Conditional Formula'),
    )
    ROUNDING_CHOICES = (
        ('none', 'No Rounding'),
        ('two_decimals', '2 Decimals'),
        ('round', 'Nearest Integer'),
        ('ceil', 'Round Up (Ceil)'),
        ('floor', 'Round Down (Floor)'),
    )

    company = models.ForeignKey(Company, on_delete=models.CASCADE, related_name='statutory_rules')
    category = models.ForeignKey(
        CompanySalaryCategory,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name='statutory_overrides',
    )
    code = models.CharField(max_length=80)
    name = models.CharField(max_length=150)
    contribution_side = models.CharField(max_length=20, choices=SIDE_CHOICES, default='employee')
    calculation_mode = models.CharField(max_length=30, choices=CALCULATION_MODE_CHOICES, default='percentage')
    calculation_base = models.CharField(max_length=120, blank=True, default='basic')
    percentage = models.DecimalField(max_digits=8, decimal_places=4, default=0.0000)
    fixed_amount = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    wage_ceiling = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    max_contribution_limit = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    min_wage_threshold = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    eligibility_condition = models.TextField(blank=True, default='')
    formula_expression = models.TextField(blank=True, default='')
    slabs = models.JSONField(default=list, blank=True)
    rounding_mode = models.CharField(max_length=20, choices=ROUNDING_CHOICES, default='two_decimals')
    include_in_ctc = models.BooleanField(default=False)
    is_enabled = models.BooleanField(default=True)
    is_custom = models.BooleanField(default=False)
    effective_from = models.DateField(default=datetime.date.today)
    effective_to = models.DateField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'balaji_company_statutory_rule'
        ordering = ['id']

    def __str__(self):
        return f"{self.company.name} - {self.name} ({self.contribution_side})"


class CompanyStatutoryConfigVersion(models.Model):
    company = models.ForeignKey(Company, on_delete=models.CASCADE, related_name='statutory_versions')
    version_number = models.PositiveIntegerField(default=1)
    change_type = models.CharField(max_length=80, default='config_update')
    summary = models.TextField(blank=True, default='')
    snapshot = models.JSONField(default=dict, blank=True)
    created_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'balaji_company_statutory_version'
        ordering = ['-version_number', '-created_at']

    def __str__(self):
        return f"{self.company.name} v{self.version_number} ({self.change_type})"


class EmployeeSalaryStructure(models.Model):
    employee = models.ForeignKey(Employee_detail, on_delete=models.CASCADE, related_name='salary_structures')
    company = models.ForeignKey(Company, on_delete=models.CASCADE, related_name='employee_salary_structures')
    category = models.ForeignKey(CompanySalaryCategory, on_delete=models.SET_NULL, null=True, blank=True)
    category_name = models.CharField(max_length=150, blank=True, default='')
    config_version = models.PositiveIntegerField(default=1)
    revision_number = models.PositiveIntegerField(default=1)
    effective_from = models.DateField(default=datetime.date.today)
    calculation_days = models.PositiveIntegerField(default=27)
    components_snapshot = models.JSONField(default=dict, blank=True)
    statutory_snapshot = models.JSONField(default=dict, blank=True)
    overrides = models.JSONField(default=dict, blank=True)
    override_reason = models.TextField(blank=True, default='')
    gross_salary = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    ctc = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    is_current = models.BooleanField(default=True)
    created_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'balaji_employee_salary_structure'
        ordering = ['-revision_number', '-created_at']

    def __str__(self):
        return f"{self.employee.name} rev {self.revision_number} ({self.company.name})"


class ComplianceTemplateVersion(models.Model):
    company = models.ForeignKey(Company, on_delete=models.CASCADE, related_name='compliance_template_versions')
    version_number = models.PositiveIntegerField(default=1)
    effective_from = models.DateField(default=datetime.date.today)
    template_snapshot = models.JSONField(default=dict, blank=True)
    created_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'balaji_compliance_template_version'
        ordering = ['-version_number', '-created_at']

    def __str__(self):
        return f"{self.company.name} Compliance Template v{self.version_number}"


class ComplianceBatch(models.Model):
    STATUS_CHOICES = (
        ('not_generated', 'Not Generated'),
        ('draft', 'Draft'),
        ('validation_required', 'Validation Required'),
        ('ready_for_filing', 'Ready for Filing'),
        ('filed', 'Filed'),
        ('payment_pending', 'Payment Pending'),
        ('paid', 'Paid'),
    )
    TYPE_CHOICES = (
        ('all', 'All Compliances'),
        ('epfo', 'EPFO / PF Return'),
        ('esic', 'ESIC Return'),
        ('pt', 'Professional Tax'),
        ('lwf', 'Labour Welfare Fund'),
    )

    company = models.ForeignKey(Company, on_delete=models.CASCADE, related_name='compliance_batches')
    payroll_month = models.CharField(max_length=7)  # YYYY-MM
    compliance_type = models.CharField(max_length=20, choices=TYPE_CHOICES, default='all')
    status = models.CharField(max_length=30, choices=STATUS_CHOICES, default='draft')
    needs_sync = models.BooleanField(default=False)
    wagesheet_version_ref = models.CharField(max_length=120, blank=True, default='')
    template_version = models.PositiveIntegerField(default=1)
    filing_reference = models.CharField(max_length=150, blank=True, default='')
    filed_at = models.DateTimeField(null=True, blank=True)
    payment_reference = models.CharField(max_length=150, blank=True, default='')
    paid_at = models.DateTimeField(null=True, blank=True)
    due_date = models.DateField(null=True, blank=True)
    summary_totals = models.JSONField(default=dict, blank=True)
    validation_errors = models.JSONField(default=list, blank=True)
    audit_history = models.JSONField(default=list, blank=True)
    created_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name='created_compliance_batches')
    updated_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name='updated_compliance_batches')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'balaji_compliance_batch'
        unique_together = ('company', 'payroll_month', 'compliance_type')
        ordering = ['-payroll_month', 'company_id']

    def __str__(self):
        return f"{self.company.name} ({self.payroll_month} - {self.compliance_type})"


class ComplianceRecord(models.Model):
    batch = models.ForeignKey(ComplianceBatch, on_delete=models.CASCADE, related_name='records')
    company = models.ForeignKey(Company, on_delete=models.CASCADE, related_name='compliance_records')
    employee = models.ForeignKey(Employee_detail, on_delete=models.SET_NULL, null=True, blank=True, related_name='compliance_records')
    employee_code = models.CharField(max_length=80, blank=True, default='')
    employee_name = models.CharField(max_length=255, blank=True, default='')
    uan_number = models.CharField(max_length=80, blank=True, default='')
    esic_number = models.CharField(max_length=80, blank=True, default='')
    gross_wages = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    epf_wages = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    eps_wages = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    edli_wages = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    esic_wages = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    ee_pf = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    er_pf = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    ee_eps = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    epf_eps_diff = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    ee_esic = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    er_esic = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    pt = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    ee_lwf = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    er_lwf = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    ncp_days = models.DecimalField(max_digits=8, decimal_places=2, default=0.00)
    pf_applicable = models.BooleanField(default=True)
    esic_applicable = models.BooleanField(default=True)
    pt_applicable = models.BooleanField(default=True)
    lwf_applicable = models.BooleanField(default=True)
    source_data = models.JSONField(default=dict, blank=True)
    validation_issues = models.JSONField(default=list, blank=True)
    is_valid = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'balaji_compliance_record'
        ordering = ['id']

    def __str__(self):
        return f"{self.employee_code} - {self.employee_name} ({self.batch.payroll_month})"


class PayrollBatch(models.Model):
    STATUS_CHOICES = (
        ('not_generated', 'Not Generated'),
        ('pending_approval', 'Pending Approval'),
        ('partially_approved', 'Partially Approved'),
        ('approved', 'Approved'),
        ('awaiting_payment', 'Awaiting Payment'),
        ('payment_initiated', 'Payment Initiated'),
        ('partially_paid', 'Partially Paid'),
        ('paid', 'Paid'),
    )

    company = models.ForeignKey(Company, on_delete=models.CASCADE, related_name='payroll_batches')
    payroll_month = models.CharField(max_length=7)  # YYYY-MM
    status = models.CharField(max_length=30, choices=STATUS_CHOICES, default='pending_approval')
    needs_sync = models.BooleanField(default=False)
    wagesheet_version_ref = models.CharField(max_length=120, blank=True, default='')
    summary_totals = models.JSONField(default=dict, blank=True)
    audit_history = models.JSONField(default=list, blank=True)
    created_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name='created_payroll_batches')
    updated_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name='updated_payroll_batches')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'balaji_payroll_batch'
        unique_together = ('company', 'payroll_month')
        ordering = ['-payroll_month', 'company_id']

    def __str__(self):
        return f"{self.company.name} Payroll ({self.payroll_month})"


class PayrollRecord(models.Model):
    APPROVAL_CHOICES = (
        ('pending', 'Pending Approval'),
        ('approved', 'Approved'),
    )
    PAYMENT_CHOICES = (
        ('awaiting_payment', 'Awaiting Payment'),
        ('payment_initiated', 'Payment Initiated'),
        ('partially_paid', 'Partially Paid'),
        ('paid', 'Paid'),
        ('payment_failed', 'Payment Failed'),
    )

    batch = models.ForeignKey(PayrollBatch, on_delete=models.CASCADE, related_name='records')
    company = models.ForeignKey(Company, on_delete=models.CASCADE, related_name='payroll_records')
    employee = models.ForeignKey(Employee_detail, on_delete=models.SET_NULL, null=True, blank=True, related_name='payroll_records')
    employee_code = models.CharField(max_length=80, blank=True, default='')
    employee_name = models.CharField(max_length=255, blank=True, default='')
    department = models.CharField(max_length=120, blank=True, default='')
    designation = models.CharField(max_length=120, blank=True, default='')
    category = models.CharField(max_length=120, blank=True, default='')
    paid_days = models.DecimalField(max_digits=8, decimal_places=2, default=0.00)
    ot_hours = models.DecimalField(max_digits=8, decimal_places=2, default=0.00)
    gross_earnings = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    total_deductions = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    net_payable = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    components_breakdown = models.JSONField(default=dict, blank=True)

    approval_status = models.CharField(max_length=20, choices=APPROVAL_CHOICES, default='pending')
    approved_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name='approved_payroll_records')
    approved_at = models.DateTimeField(null=True, blank=True)

    payment_status = models.CharField(max_length=30, choices=PAYMENT_CHOICES, default='awaiting_payment')
    paid_amount = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    payment_date = models.DateField(null=True, blank=True)
    payment_reference = models.CharField(max_length=150, blank=True, default='')
    payment_method = models.CharField(max_length=40, blank=True, default='NEFT')
    payment_note = models.TextField(blank=True, default='')

    bank_name = models.CharField(max_length=255, blank=True, default='')
    account_no = models.CharField(max_length=80, blank=True, default='')
    ifsc_code = models.CharField(max_length=50, blank=True, default='')
    uan_no = models.CharField(max_length=80, blank=True, default='')
    esic_no = models.CharField(max_length=80, blank=True, default='')
    mobile_no = models.CharField(max_length=30, blank=True, default='')
    has_bank_issue = models.BooleanField(default=False)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'balaji_payroll_record'
        ordering = ['id']

    def __str__(self):
        return f"{self.employee_code} - {self.employee_name} ({self.batch.payroll_month})"


class CompanyBillingComponent(models.Model):
    CALC_MODE_CHOICES = (
        ('fixed', 'Fixed Amount'),
        ('percentage', 'Percentage'),
        ('formula', 'Typed Formula'),
    )
    UNIT_CHOICES = (
        ('monthly', 'Monthly'),
        ('daily', 'Daily'),
        ('hourly', 'Hourly'),
        ('per_employee', 'Per Employee'),
    )
    ROUNDING_CHOICES = (
        ('none', 'No Rounding'),
        ('nearest_rupee', 'Nearest Rupee'),
        ('ceil', 'Round Up'),
        ('floor', 'Round Down'),
        ('two_decimals', '2 Decimals'),
    )

    company = models.ForeignKey(Company, on_delete=models.CASCADE, related_name='billing_components')
    name = models.CharField(max_length=150)
    code = models.CharField(max_length=80)
    calculation_mode = models.CharField(max_length=20, choices=CALC_MODE_CHOICES, default='percentage')
    calculation_base = models.CharField(max_length=80, default='earned_gross')
    rate_or_amount = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    unit = models.CharField(max_length=30, choices=UNIT_CHOICES, default='monthly')
    rounding_mode = models.CharField(max_length=30, choices=ROUNDING_CHOICES, default='two_decimals')
    formula_expression = models.TextField(blank=True, default='')
    effective_from = models.DateField(default=datetime.date.today)
    is_active = models.BooleanField(default=True)
    is_custom = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'balaji_company_billing_component'
        unique_together = ('company', 'code')
        ordering = ['id']

    def __str__(self):
        return f"{self.company.name} - {self.name} ({self.code})"


class CompanyBillingVersion(models.Model):
    company = models.ForeignKey(Company, on_delete=models.CASCADE, related_name='billing_versions')
    version_number = models.PositiveIntegerField(default=1)
    effective_from = models.DateField(default=datetime.date.today)
    previous_values = models.JSONField(default=list, blank=True)
    updated_values = models.JSONField(default=list, blank=True)
    changed_fields = models.JSONField(default=list, blank=True)
    reason = models.TextField(blank=True, default='')
    is_restored_from = models.PositiveIntegerField(null=True, blank=True)
    updated_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True)
    updated_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'balaji_company_billing_version'
        ordering = ['-version_number', '-updated_at']

    def __str__(self):
        return f"{self.company.name} Billing v{self.version_number}"
