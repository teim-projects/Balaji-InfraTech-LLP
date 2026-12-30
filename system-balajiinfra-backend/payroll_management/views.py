from django.shortcuts import render
from django.db.models import Q
from rest_framework.permissions import IsAuthenticated, IsAuthenticatedOrReadOnly
from rest_framework_simplejwt.authentication import JWTAuthentication
from rest_framework.response import Response
from rest_framework import status, filters
from django_filters.rest_framework import DjangoFilterBackend
from rest_framework import viewsets
from rest_framework.decorators import action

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
from .serializers import (
    EmployeeDetailSerializer,
    CompanySerializer,
    WageSheetSerializer,
    AttendanceRecordSerializer,
    CompanySalaryCategorySerializer,
    CompanySalaryComponentSerializer,
    CompanyStatutoryRuleSerializer,
    CompanyStatutoryConfigVersionSerializer,
    EmployeeSalaryStructureSerializer,
    AttendanceBatchSerializer,
    AttendanceTemplateVersionSerializer,
    ComplianceTemplateVersionSerializer,
    ComplianceRecordSerializer,
    ComplianceBatchSerializer,
    PayrollRecordSerializer,
    PayrollBatchSerializer,
    CompanyBillingComponentSerializer,
    CompanyBillingVersionSerializer,
)
from .payroll_engine import (
    build_bank_export_xlsx,
    build_payroll_export_xlsx,
    compute_company_payroll_for_month,
    merge_payroll_config,
    recompute_batch_summary,
    sync_company_payroll_for_month,
)
from .compliance_engine import (
    build_compliance_xlsx,
    build_epfo_ecr_txt,
    compute_company_compliance_for_month,
    merge_with_default_compliance_template,
    sync_company_compliance_for_month,
    validate_compliance_template,
)
from .attendance_engine import (
    ANANTAPUR_REFERENCE_COLUMNS,
    evaluate_attendance_row,
    normalize_field_code,
    validate_attendance_template_columns,
)
from .attendance_excel import (
    build_attendance_sheet_xlsx,
    build_attendance_template_xlsx,
    parse_attendance_excel_import,
)
from .wagesheet_engine import (
    ANANTAPUR_DUTY_WAGESHEET_COLUMNS,
    STATIC_FIELD_CATALOG,
    auto_map_wagesheet_columns,
    evaluate_wagesheet_row,
    validate_wagesheet_template_columns,
)
from .wagesheet_excel import (
    build_wagesheet_populated_xlsx,
    build_wagesheet_template_xlsx,
)
from .statutory_engine import (
    FormulaValidationError,
    OBSERVED_SALARY_CATEGORIES,
    calculate_nominal_salary_structure,
    get_default_salary_components_payload,
    get_default_statutory_rules_payload,
    topological_sort_components,
    validate_formula_expression,
)


class EmployeeDetailViewSet(viewsets.ModelViewSet):
    queryset = Employee_detail.objects.filter(is_deleted=False).order_by("id")
    serializer_class = EmployeeDetailSerializer
    authentication_classes = [JWTAuthentication]
    permission_classes = [IsAuthenticatedOrReadOnly]
    filter_backends = [DjangoFilterBackend, filters.SearchFilter]
    search_fields = [
        "balaji_emp_code", "name", "father_or_husband_name", "mobile_no",
        "adhar_no", "account_no", "uan_no", "esic_no", "department", "designation"
    ]
    filterset_fields = ["company", "sex", "department", "designation", "category"]
    pagination_class = None

    def get_queryset(self):
        include_deleted = str(self.request.query_params.get("include_deleted", "")).lower() == "true"
        if include_deleted:
            return Employee_detail.objects.all().order_by("is_deleted", "id")
        return Employee_detail.objects.filter(is_deleted=False).order_by("id")

    def perform_destroy(self, instance):
        instance.is_deleted = True
        instance.save(update_fields=["is_deleted", "updated_at"])

    def _record_employee_salary_structure(self, instance, request):
        if not instance.company_id:
            return
        latest_ver = (
            CompanyStatutoryConfigVersion.objects.filter(company_id=instance.company_id)
            .order_by("-version_number")
            .values_list("version_number", flat=True)
            .first()
            or 1
        )
        prev_qs = EmployeeSalaryStructure.objects.filter(employee=instance, is_current=True)
        prev_rev = (
            EmployeeSalaryStructure.objects.filter(employee=instance)
            .order_by("-revision_number")
            .values_list("revision_number", flat=True)
            .first()
            or 0
        )
        prev_qs.update(is_current=False)

        components_snapshot = {
            "basic": float(instance.basic or 0),
            "hra": float(instance.hra or 0),
            "cca_site_allowance": float(instance.cca_site_allowance or 0),
            "attendance_bonus": float(instance.attendance_bonus or 0),
            "bonus": float(instance.bonus or 0),
            "leave_encashment": float(instance.leave_encashment or 0),
            "transport": float(instance.transport or 0),
            "uniform_shoes": float(instance.uniform_shoes or 0),
            "gross_salary": float(instance.gross_salary or 0),
            "ctc": float(instance.ctc or 0),
            "per_day_ctc": float(instance.per_day_ctc or 0),
            "custom": instance.custom_salary_components or {},
        }
        statutory_snapshot = {
            "pf_13": float(instance.pf_13 or 0),
            "esic_3_25": float(instance.esic_3_25 or 0),
            "services_7": float(instance.services_7 or 0),
        }
        raw_overrides = request.data.get("salary_overrides")
        if isinstance(raw_overrides, str):
            import json as _json
            try:
                raw_overrides = _json.loads(raw_overrides)
            except Exception:
                raw_overrides = {}
        if not isinstance(raw_overrides, dict):
            raw_overrides = {}

        EmployeeSalaryStructure.objects.create(
            employee=instance,
            company_id=instance.company_id,
            category=instance.salary_category,
            category_name=instance.category or (instance.salary_category.name if instance.salary_category else ""),
            config_version=latest_ver,
            revision_number=prev_rev + 1,
            calculation_days=int(instance.calculation_days or 27),
            components_snapshot=components_snapshot,
            statutory_snapshot=statutory_snapshot,
            overrides=raw_overrides,
            override_reason=instance.salary_override_reason or "",
            gross_salary=instance.gross_salary or 0,
            ctc=instance.ctc or 0,
            is_current=True,
            created_by=request.user if request.user.is_authenticated else None,
        )

    def perform_create(self, serializer):
        instance = serializer.save()
        self._record_employee_salary_structure(instance, self.request)

    def perform_update(self, serializer):
        instance = serializer.save()
        self._record_employee_salary_structure(instance, self.request)

    @action(detail=False, methods=['post'], url_path='bulk-import')
    def bulk_import(self, request):
        employees_data = request.data.get('employees', [])
        if not employees_data or not isinstance(employees_data, list):
            return Response({"detail": "No employees data provided"}, status=status.HTTP_400_BAD_REQUEST)

        companies_map = {c.name.strip().lower(): c for c in Company.objects.all()}

        created_count = 0
        updated_count = 0
        skipped_count = 0

        # Helper to parse dates with multiple formats and excel serials
        def parse_date(val):
            if not val:
                return None
            from datetime import datetime, date, timedelta
            if isinstance(val, (datetime, date)):
                return val if isinstance(val, date) else val.date()
            if isinstance(val, (int, float)):
                try:
                    return (date(1899, 12, 30) + timedelta(days=int(val)))
                except Exception:
                    pass
            s = str(val).strip()
            if not s:
                return None
            for fmt in ('%Y-%m-%d', '%d-%m-%Y', '%d/%m/%Y', '%Y/%m/%d', '%m/%d/%Y', '%d.%m.%Y', '%Y.%m.%d'):
                try:
                    return datetime.strptime(s, fmt).date()
                except ValueError:
                    pass
            import re
            m = re.match(r'^(\d{1,2})[\.\/\-]?(\d{2})(\d{4})$', s)
            if m:
                try:
                    return date(int(m.group(3)), int(m.group(2)), int(m.group(1)))
                except ValueError:
                    pass
            return None

        for item in employees_data:
            name = str(item.get('name', '')).strip()
            if not name:
                continue

            emp_code = str(item.get('balaji_emp_code', '')).strip() or None

            # Resolve Company
            company_obj = None
            comp_val = item.get('company')
            if comp_val:
                if isinstance(comp_val, int):
                    company_obj = Company.objects.filter(id=comp_val).first()
                elif str(comp_val).isdigit():
                    company_obj = Company.objects.filter(id=int(comp_val)).first()
                else:
                    comp_name = str(comp_val).strip()
                    company_obj = companies_map.get(comp_name.lower())
                    if not company_obj:
                        company_obj = Company.objects.create(name=comp_name)
                        companies_map[comp_name.lower()] = company_obj

            # Prepare fields
            emp_dict = {
                'name': name,
                'balaji_emp_code': emp_code,
                'company': company_obj,
                'sex': item.get('sex', 'Male'),
                'salutation': item.get('salutation', 'Mr.'),
                'marital_status': item.get('marital_status', 'Not Married'),
                'dob': parse_date(item.get('dob')),
                'doj': parse_date(item.get('doj')),
                'adhar_no': item.get('adhar_no') or None,
                'pan_number': str(item.get('pan_number', '')).strip().upper() or None,
                'uan_no': item.get('uan_no') or None,
                'esic_no': item.get('esic_no') or None,
                'mobile_no': item.get('mobile_no') or None,
                'emergency_contact_no': item.get('emergency_contact_no') or None,
                'nominee_name': item.get('nominee_name') or None,
                'email': item.get('email') or None,
                'bank_name': item.get('bank_name') or None,
                'bank_holder_name': item.get('bank_holder_name') or None,
                'account_no': item.get('account_no') or None,
                'ifsc_code': item.get('ifsc_code') or None,
                'department': item.get('department') or None,
                'designation': item.get('designation') or None,
                'category': item.get('category') or None,
                'father_or_husband_name': item.get('father_or_husband_name') or None,
                'qualification': item.get('qualification') or None,
                'remark': item.get('remark') or None,
                'is_permanent_same_as_current': bool(item.get('is_permanent_same_as_current', False)),
                'current_address_line1': item.get('current_address_line1') or None,
                'current_address_line2': item.get('current_address_line2') or None,
                'current_address_city': item.get('current_address_city') or None,
                'current_address_state': item.get('current_address_state') or None,
                'current_address_pincode': item.get('current_address_pincode') or None,
                'permanent_address_line1': item.get('permanent_address_line1') or None,
                'permanent_address_line2': item.get('permanent_address_line2') or None,
                'permanent_address_city': item.get('permanent_address_city') or None,
                'permanent_address_state': item.get('permanent_address_state') or None,
                'permanent_address_pincode': item.get('permanent_address_pincode') or None,
                'calculation_days': item.get('calculation_days', 27) or 27,
                'basic': item.get('basic', 15525.00) or 15525.00,
                'hra': item.get('hra', 776.25) or 776.25,
                'cca_site_allowance': item.get('cca_site_allowance', 0.00) or 0.00,
                'attendance_bonus': item.get('attendance_bonus', 0.00) or 0.00,
                'bonus': item.get('bonus', 1293.00) or 1293.00,
                'leave_encashment': item.get('leave_encashment', 776.00) or 776.00,
                'gross_salary': item.get('gross_salary', 18371.00) or 18371.00,
                'transport': item.get('transport', 1500.00) or 1500.00,
                'pf_13': item.get('pf_13', 1950.00) or 1950.00,
                'esic_3_25': item.get('esic_3_25', 555.00) or 555.00,
                'uniform_shoes': item.get('uniform_shoes', 300.00) or 300.00,
                'services_7': item.get('services_7', 1482.00) or 1482.00,
                'ctc': item.get('ctc', 24158.00) or 24158.00,
                'per_day_ctc': item.get('per_day_ctc', 894.74) or 894.74,
                'site_allowance_paid_rate': item.get('site_allowance_paid_rate', 75.47) or 75.47,
                'site_allowance_billing_rate': item.get('site_allowance_billing_rate', 83.38) or 83.38,
            }

            try:
                existing_emp = None
                if emp_code:
                    existing_emp = Employee_detail.objects.filter(
                        balaji_emp_code__iexact=emp_code,
                        is_deleted=False,
                    ).first()

                if existing_emp:
                    for field, val in emp_dict.items():
                        if val is not None and val != "":
                            setattr(existing_emp, field, val)
                    existing_emp.save()
                    updated_count += 1
                else:
                    Employee_detail.objects.create(**emp_dict)
                    created_count += 1
            except Exception as e:
                # Log and skip individual errors
                skipped_count += 1

        total_processed = created_count + updated_count
        return Response({
            "message": f"Successfully processed {total_processed} employees ({created_count} new, {updated_count} updated).",
            "created": created_count,
            "updated": updated_count,
            "skipped": skipped_count,
            "total": total_processed,
        }, status=status.HTTP_201_CREATED if total_processed > 0 else status.HTTP_200_OK)

    @action(detail=False, methods=['post', 'delete'], url_path='delete-all')
    def delete_all(self, request):
        company_id = request.data.get('company') or request.query_params.get('company')
        if company_id:
            qs = Employee_detail.objects.filter(company_id=company_id, is_deleted=False)
        else:
            qs = Employee_detail.objects.filter(is_deleted=False)

        deleted_count = qs.update(is_deleted=True)
        return Response({
            "detail": f"Successfully deleted all {deleted_count} employee records. Attendance, wage sheet, payroll, and compliance history remain preserved.",
            "deleted": deleted_count
        }, status=status.HTTP_200_OK)


class CompanyViewSet(viewsets.ModelViewSet):
    queryset = Company.objects.all().order_by('-id')
    serializer_class = CompanySerializer
    authentication_classes = [JWTAuthentication]
    permission_classes = [IsAuthenticatedOrReadOnly]
    filter_backends = [filters.SearchFilter]
    search_fields = ["name"]

    def _format_month_name(self, date_str):
        if not date_str:
            return "August-Sept"
        try:
            import datetime
            parts = str(date_str).strip().split('-')
            if len(parts) >= 2:
                year = int(parts[0])
                month = int(parts[1])
                cur_date = datetime.date(year, month, 15)
                prev_month = month - 1 if month > 1 else 12
                prev_year = year if month > 1 else year - 1
                prev_date = datetime.date(prev_year, prev_month, 15)

                m1 = prev_date.strftime('%B')
                m2_short = "Sept" if cur_date.month == 9 else cur_date.strftime('%b')
                return f"{m1}-{m2_short}"
        except Exception:
            pass
        return str(date_str)

    def _get_company_workers_data(self, company, month=None):
        from django.db.models import Q

        # 1. Fetch attendance records for this company (optionally filtered by month)
        att_qs = AttendanceRecord.objects.filter(company=company)
        if month:
            att_qs = att_qs.filter(attendance_date=month)
        att_qs = att_qs.order_by('attendance_date', 'sr_no')

        att_map = {}
        for att in att_qs:
            code = (att.emp_code or "").strip()
            name = (att.emp_name or "").strip()
            key = code.upper() if code else name.upper()
            if not key:
                continue
            if key not in att_map:
                att_map[key] = {
                    'code': code,
                    'name': name,
                    'mandays': 0.0,
                    'ot': 0.0,
                    'dates': set(),
                }
            att_map[key]['mandays'] += float(att.mandays or 0)
            att_map[key]['ot'] += float(att.ot or 0)
            if att.attendance_date:
                att_map[key]['dates'].add(str(att.attendance_date))

        # 2. Fetch matching Employee_detail records
        att_codes = [v['code'] for v in att_map.values() if v['code']]
        att_names = [v['name'] for v in att_map.values() if v['name']]

        q_filter = Q(company=company)
        if att_codes:
            q_filter |= Q(balaji_emp_code__in=att_codes)
        if att_names:
            q_filter |= Q(name__in=att_names)

        emp_details_qs = Employee_detail.objects.filter(q_filter).distinct().order_by("is_deleted", "id")

        processed_keys = set()
        workers = []

        for emp in emp_details_qs:
            c_code = (emp.balaji_emp_code or "").strip().upper()
            c_name = (emp.name or "").strip().upper()
            att_info = att_map.get(c_code) or att_map.get(c_name) or {}

            # Soft-deleted employees are only included if they have attendance in the requested set
            if emp.is_deleted and not att_info:
                continue

            if c_code:
                processed_keys.add(c_code)
            if c_name:
                processed_keys.add(c_name)

            # If month is specified and worker has 0 attendance in that month and not directly in company, skip
            if month and not att_info and emp.company_id != company.id:
                continue

            name_parts = (emp.name or "").strip().split()
            first_name = name_parts[0] if len(name_parts) > 0 else ""
            middle_name = name_parts[1] if len(name_parts) > 2 else (emp.father_or_husband_name or "")
            last_name = name_parts[-1] if len(name_parts) > 1 else ""

            workers.append({
                'id': emp.id,
                'emp_code': emp.balaji_emp_code or "",
                'salutation': emp.salutation or "Mr.",
                'name': emp.name,
                'first_name': first_name,
                'middle_name': middle_name,
                'last_name': last_name,
                'gender': f"1 {emp.sex}" if emp.sex in ['Male', 'Female'] else (emp.sex or "1 Male"),
                'dob': emp.dob.strftime('%d.%m.%Y') if emp.dob else "",
                'doj': emp.doj.strftime('%d.%m.%Y') if emp.doj else "",
                'job_location': "5 RBU Dhule" if "dhule" in (company.name or "").lower() else (company.name or "Nandurbar"),
                'department': emp.department or "Production",
                'designation': emp.designation or "Worker",
                'grade': "1 L1",
                'category': (emp.category or "SKILLED").upper(),
                'employee_type': "9 Contactor Workers",
                'working_hr': "12HR",
                'holiday_group': "4 Dhule",
                'week_off': "4 Sunday",
                'shift': "11 G Shift (Dhule)",
                'pf_number': emp.uan_no or "",
                'uan_no': emp.uan_no or "",
                'esic_no': emp.esic_no or "",
                'pan_number': emp.pan_number or "",
                'adhar_no': (emp.adhar_no or "").replace("-", "").replace(" ", ""),
                'mobile_no': emp.mobile_no or emp.whatsapp_no or "",
                'marital_status': (emp.marital_status or "MARRIED").upper(),
                'emergency_contact_person': emp.father_or_husband_name or emp.nominee_name or "",
                'emergency_contact_no': emp.emergency_contact_no or emp.mobile_no or "",
                'current_address_line1': emp.current_address_line1 or "",
                'current_address_line2': emp.current_address_line2 or "",
                'current_address_state': emp.current_address_state or "MH",
                'current_address_city': emp.current_address_city or company.name or "Nandurbar",
                'current_address_pincode': emp.current_address_pincode or "",
                'permanent_address_line1': emp.permanent_address_line1 or emp.current_address_line1 or "",
                'permanent_address_line2': emp.permanent_address_line2 or emp.current_address_line2 or "",
                'permanent_address_state': emp.permanent_address_state or emp.current_address_state or "MH",
                'permanent_address_city': emp.permanent_address_city or emp.current_address_city or company.name or "Nandurbar",
                'permanent_address_pincode': emp.permanent_address_pincode or emp.current_address_pincode or "",
                'bank_name': emp.bank_name or "",
                'account_no': emp.account_no or "",
                'ifsc_code': emp.ifsc_code or "",
                'bank_holder_name': emp.bank_holder_name or emp.name or "",
                'total_mandays': att_info.get('mandays', 0.0),
                'total_ot': att_info.get('ot', 0.0),
                'attendance_dates': sorted(list(att_info.get('dates', []))),
            })

        # Add workers from attendance not yet in employee details
        for key, att_info in att_map.items():
            if key in processed_keys:
                continue
            name_parts = (att_info['name'] or "").strip().split()
            first_name = name_parts[0] if len(name_parts) > 0 else ""
            middle_name = name_parts[1] if len(name_parts) > 2 else ""
            last_name = name_parts[-1] if len(name_parts) > 1 else ""

            workers.append({
                'id': None,
                'emp_code': att_info['code'] or "",
                'salutation': "Mr.",
                'name': att_info['name'],
                'first_name': first_name,
                'middle_name': middle_name,
                'last_name': last_name,
                'gender': "1 Male",
                'dob': "",
                'doj': "",
                'job_location': company.name or "Nandurbar",
                'department': "Production",
                'designation': "Worker",
                'grade': "1 L1",
                'category': "SKILLED",
                'employee_type': "9 Contactor Workers",
                'working_hr': "12HR",
                'holiday_group': "4 Dhule",
                'week_off': "4 Sunday",
                'shift': "11 G Shift (Dhule)",
                'pf_number': "",
                'uan_no': "",
                'esic_no': "",
                'pan_number': "",
                'adhar_no': "",
                'mobile_no': "",
                'marital_status': "MARRIED",
                'emergency_contact_person': "",
                'emergency_contact_no': "",
                'current_address_line1': "",
                'current_address_line2': "",
                'current_address_state': "MH",
                'current_address_city': company.name or "Nandurbar",
                'current_address_pincode': "",
                'permanent_address_line1': "",
                'permanent_address_line2': "",
                'permanent_address_state': "MH",
                'permanent_address_city': company.name or "Nandurbar",
                'permanent_address_pincode': "",
                'bank_name': "",
                'account_no': "",
                'ifsc_code': "",
                'bank_holder_name': att_info['name'] or "",
                'total_mandays': att_info.get('mandays', 0.0),
                'total_ot': att_info.get('ot', 0.0),
                'attendance_dates': sorted(list(att_info.get('dates', []))),
            })

        return workers

    @action(detail=True, methods=['get', 'delete'], url_path='monthly-history')
    def get_company_monthly_history(self, request, pk=None):
        company = self.get_object()

        if request.method == 'DELETE':
            period = (
                request.query_params.get('month') or
                request.query_params.get('period') or
                (request.data.get('month') if hasattr(request, 'data') and isinstance(request.data, dict) else None) or
                (request.data.get('period') if hasattr(request, 'data') and isinstance(request.data, dict) else None)
            )
            if not period:
                return Response({"detail": "Month/period parameter is required"}, status=status.HTTP_400_BAD_REQUEST)

            qs = AttendanceRecord.objects.filter(company=company)
            qs = qs.filter(Q(attendance_date=period) | Q(attendance_date__startswith=period))
            deleted_count, _ = qs.delete()

            return Response({
                "success": True,
                "detail": f"Successfully deleted {deleted_count} attendance records for {period}",
                "deleted": deleted_count
            }, status=status.HTTP_200_OK)

        dates = list(AttendanceRecord.objects.filter(company=company)
                     .values_list('attendance_date', flat=True)
                     .distinct()
                     .order_by('-attendance_date'))

        history_items = []
        for d in dates:
            month_name = self._format_month_name(d)
            worker_count = AttendanceRecord.objects.filter(company=company, attendance_date=d).values('emp_code', 'emp_name').distinct().count()
            if worker_count == 0:
                worker_count = Employee_detail.objects.filter(company=company, is_deleted=False).count()

            history_items.append({
                "period": d,
                "name": month_name,
                "display_name": month_name,
                "company_name": company.name,
                "worker_count": worker_count,
                "status": "Ready",
            })

        return Response({
            "company": CompanySerializer(company).data,
            "history": history_items
        }, status=status.HTTP_200_OK)

    @action(detail=True, methods=['get'], url_path='workers')
    def get_company_workers(self, request, pk=None):
        company = self.get_object()
        month = request.query_params.get('month')
        workers = self._get_company_workers_data(company, month=month)
        month_name = self._format_month_name(month) if month else "All"
        return Response({
            "company": CompanySerializer(company).data,
            "month": month,
            "month_name": month_name,
            "total_workers": len(workers),
            "workers": workers
        }, status=status.HTTP_200_OK)

    @action(detail=True, methods=['get'], url_path='export-master-rbu')
    def export_master_rbu(self, request, pk=None):
        import openpyxl, io, os
        from django.http import HttpResponse
        from django.conf import settings

        company = self.get_object()
        month = request.query_params.get('month')
        workers = self._get_company_workers_data(company, month=month)
        month_name = self._format_month_name(month) if month else "Master"

        # Candidates for Master RBU template
        candidates = [
            os.path.join(settings.BASE_DIR, '..', '11JUN 2026 NEW MASTER RBU (1) (1).xlsm'),
            os.path.join(settings.BASE_DIR, '..', 'system-balajiinfra-frontend', 'public', 'templates', 'MASTER_RBU_Template.xlsm'),
            os.path.join(os.path.dirname(settings.BASE_DIR), '11JUN 2026 NEW MASTER RBU (1) (1).xlsm'),
            r'd:\chronoanalytics\Balaji-InfraTech-LLP\11JUN 2026 NEW MASTER RBU (1) (1).xlsm',
        ]
        template_path = None
        for p in candidates:
            if os.path.exists(p):
                template_path = os.path.abspath(p)
                break

        if not template_path:
            return Response({"error": "Master RBU Template file not found on server"}, status=status.HTTP_404_NOT_FOUND)

        wb = openpyxl.load_workbook(template_path, keep_vba=True)
        sheet = wb['Details']

        # Clear existing rows 6+
        max_r = sheet.max_row
        if max_r >= 6:
            sheet.delete_rows(6, max_r - 5)

        for idx, w in enumerate(workers, start=1):
            row_idx = 5 + idx
            row_vals = [
                idx,
                w.get('emp_code') or f"EMP{idx:03d}",
                w.get('salutation') or "Mr.",
                w.get('first_name') or w.get('name') or "",
                w.get('middle_name') or "",
                w.get('last_name') or "",
                w.get('gender') or "1 Male",
                "",
                w.get('dob') or "",
                w.get('doj') or "",
                w.get('job_location') or (company.name or "Nandurbar"),
                w.get('department') or "Production",
                w.get('designation') or "Worker",
                w.get('grade') or "1 L1",
                w.get('category') or "SKILLED",
                w.get('employee_type') or "9 Contactor Workers",
                w.get('working_hr') or "12HR",
                w.get('holiday_group') or "4 Dhule",
                w.get('week_off') or "4 Sunday",
                w.get('shift') or "11 G Shift (Dhule)",
                w.get('pf_number') or "",
                w.get('uan_no') or "",
                w.get('esic_no') or "",
                w.get('pan_number') or "",
                "",
                w.get('adhar_no') or "",
                w.get('mobile_no') or "",
                w.get('marital_status') or "MARRIED",
                "",
                w.get('emergency_contact_person') or "",
                w.get('emergency_contact_no') or "",
                "",
                w.get('current_address_line1') or "",
                w.get('current_address_line2') or "",
                w.get('current_address_state') or "MH",
                w.get('current_address_city') or company.name or "Nandurbar",
                w.get('current_address_pincode') or "",
                w.get('permanent_address_line1') or "",
                w.get('permanent_address_line2') or "",
                w.get('permanent_address_state') or "MH",
                w.get('permanent_address_city') or company.name or "Nandurbar",
                w.get('permanent_address_pincode') or "",
                w.get('bank_name') or "",
                w.get('account_no') or "",
                w.get('ifsc_code') or "",
                w.get('bank_holder_name') or w.get('name') or "",
            ]
            for col_idx, val in enumerate(row_vals, start=1):
                sheet.cell(row=row_idx, column=col_idx, value=val)

        buf = io.BytesIO()
        wb.save(buf)
        buf.seek(0)

        clean_cname = (company.name or "Company").strip().replace(" ", "_")
        filename = f"{clean_cname}_{month_name}_MASTER_RBU.xlsm"

        response = HttpResponse(
            buf.getvalue(),
            content_type="application/vnd.ms-excel.sheet.macroEnabled.12"
        )
        response['Content-Disposition'] = f'attachment; filename="{filename}"'
        response['Access-Control-Expose-Headers'] = 'Content-Disposition'
        return response

    @action(detail=False, methods=["get"], url_path="directory")
    def directory(self, request):
        from .compliance_engine import validate_compliance_template
        companies = list(Company.objects.all().order_by("name"))
        emp_counts = {}
        for eid_row in Employee_detail.objects.filter(is_deleted=False, company__isnull=False).values("company_id"):
            cid = eid_row["company_id"]
            emp_counts[cid] = emp_counts.get(cid, 0) + 1

        cat_cids = set(CompanySalaryCategory.objects.filter(is_active=True).values_list("company_id", flat=True))
        comp_cids = set(CompanySalaryComponent.objects.filter(is_enabled=True).values_list("company_id", flat=True))
        stat_cids = set(CompanyStatutoryRule.objects.filter(is_enabled=True).values_list("company_id", flat=True))
        bill_cids = set(CompanyBillingComponent.objects.filter(is_active=True).values_list("company_id", flat=True))
        att_cids = set(AttendanceRecord.objects.values_list("company_id", flat=True))
        comp_batch_cids = set(ComplianceBatch.objects.values_list("company_id", flat=True))

        items = []
        pending_count = 0
        total_assigned = 0

        for c in companies:
            emp_count = emp_counts.get(c.id, 0)
            total_assigned += emp_count

            sal_ok = (c.id in cat_cids) and (c.id in comp_cids) and (c.id in stat_cids)
            salary_status = "ready" if sal_ok else "pending"

            att_tpl = c.attendance_template
            if not att_tpl or not isinstance(att_tpl, list) or len(att_tpl) == 0:
                att_status = "pending"
            else:
                try:
                    validate_attendance_template_columns(att_tpl)
                    att_status = "ready"
                except Exception:
                    att_status = "invalid"

            ws_tpl = c.wagesheet_template
            if not ws_tpl or not isinstance(ws_tpl, list) or len(ws_tpl) == 0:
                ws_status = "pending"
            else:
                try:
                    validate_wagesheet_template_columns(auto_map_wagesheet_columns(ws_tpl))
                    ws_status = "ready"
                except Exception:
                    ws_status = "invalid"

            comp_tpl = c.compliance_template
            if not comp_tpl or not isinstance(comp_tpl, dict) or not comp_tpl.get("sections"):
                comp_status = "pending"
            else:
                try:
                    validate_compliance_template(comp_tpl)
                    comp_status = "ready"
                except Exception:
                    comp_status = "invalid"

            slip_tpl = (c.formulas or {}).get("salary_slip_template") if isinstance(c.formulas, dict) else None
            slip_status = "ready" if (isinstance(slip_tpl, dict) and len(slip_tpl) > 0) else "not_applicable"
            bill_status = "ready" if c.id in bill_cids else "pending"

            core_statuses = [salary_status, att_status, ws_status, comp_status]
            core_statuses = [salary_status, att_status, ws_status, comp_status, bill_status]
            if "invalid" in core_statuses:
                overall = "invalid"
            elif "pending" in core_statuses:
                overall = "pending"
            else:
                overall = "ready"

            if overall in ("pending", "invalid"):
                pending_count += 1

            has_deps = (emp_count > 0) or (c.id in att_cids) or (c.id in comp_batch_cids)
            items.append({
                "id": c.id,
                "name": c.name,
                "address": c.address or "",
                "vendor": c.vendor or "",
                "gst": c.gst or "",
                "is_active": c.is_active,
                "total_employees": emp_count,
                "has_dependent_records": has_deps,
                "readiness": {
                    "salary_structure": salary_status,
                    "attendance_template": att_status,
                    "wagesheet_template": ws_status,
                    "compliance_template": comp_status,
                    "billing_config": bill_status,
                    "salary_slip_template": slip_status,
                    "overall": overall,
                },
            })

        return Response({
            "kpis": {
                "total_companies": len(companies),
                "active_companies": sum(1 for c in companies if c.is_active),
                "assigned_employees": total_assigned,
                "companies_with_pending_configs": pending_count,
            },
            "companies": items,
        })

    def destroy(self, request, *args, **kwargs):
        company = self.get_object()
        has_emps = Employee_detail.objects.filter(company=company, is_deleted=False).exists()
        has_att = AttendanceRecord.objects.filter(company=company).exists()
        has_comp = ComplianceBatch.objects.filter(company=company).exists()
        if has_emps or has_att or has_comp:
            return Response(
                {
                    "detail": (
                        f"Cannot permanently delete '{company.name}' because it has assigned employees "
                        "or historical attendance/compliance records. Please deactivate the company instead."
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        return super().destroy(request, *args, **kwargs)

    @action(detail=True, methods=["get", "post"], url_path="compliance-template")
    def compliance_template(self, request, pk=None):
        company = self.get_object()
        if request.method == "GET":
            merged = merge_with_default_compliance_template(company.compliance_template)
            versions = ComplianceTemplateVersion.objects.filter(company=company)[:15]
            return Response({
                "template": merged,
                "versions": ComplianceTemplateVersionSerializer(versions, many=True).data,
            })

        raw_tpl = request.data.get("template") or request.data
        try:
            validated = validate_compliance_template(raw_tpl)
        except FormulaValidationError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        import json
        latest = ComplianceTemplateVersion.objects.filter(company=company).first()
        if latest:
            prev_cmp = dict(latest.template_snapshot or {})
            curr_cmp = dict(validated)
            prev_cmp.pop("version", None)
            curr_cmp.pop("version", None)
            if json.dumps(prev_cmp, sort_keys=True) == json.dumps(curr_cmp, sort_keys=True):
                validated["version"] = latest.version_number
                versions = ComplianceTemplateVersion.objects.filter(company=company)[:15]
                return Response({
                    "template": validated,
                    "versions": ComplianceTemplateVersionSerializer(versions, many=True).data,
                    "unchanged": True,
                })

        next_ver = (latest.version_number + 1) if latest else 1
        validated["version"] = next_ver
        eff_from = validated.get("effective_from") or None

        company.compliance_template = validated
        company.save(update_fields=["compliance_template"])

        ver_kwargs = {
            "company": company,
            "version_number": next_ver,
            "template_snapshot": validated,
            "created_by": request.user if request.user.is_authenticated else None,
        }
        if eff_from:
            ver_kwargs["effective_from"] = eff_from
        ComplianceTemplateVersion.objects.create(**ver_kwargs)

        versions = ComplianceTemplateVersion.objects.filter(company=company)[:15]
        return Response({
            "template": validated,
            "versions": ComplianceTemplateVersionSerializer(versions, many=True).data,
        })

    @action(detail=True, methods=["get", "post"], url_path="payroll-config")
    def payroll_config(self, request, pk=None):
        company = self.get_object()
        if request.method == "GET":
            return Response({"config": merge_payroll_config(company.payroll_config)})
        raw_cfg = request.data.get("config") or request.data
        merged = merge_payroll_config(raw_cfg)
        company.payroll_config = merged
        company.save(update_fields=["payroll_config"])
        return Response({"config": merged})

    def _sync_company_legacy_billing(self, company, components):
        by_code = {c.code: c for c in components if c.is_active}
        if "pf_billing" in by_code:
            company.pf = by_code["pf_billing"].rate_or_amount
        if "esic_billing" in by_code:
            company.esic = by_code["esic_billing"].rate_or_amount
        if "lwf_charges" in by_code:
            company.lwf = by_code["lwf_charges"].rate_or_amount
        if "uniform_charges" in by_code:
            company.uniform_charge = by_code["uniform_charges"].rate_or_amount
        if "admin_service_charges" in by_code:
            company.admin_charge = by_code["admin_service_charges"].rate_or_amount
        company.save(update_fields=["pf", "esic", "lwf", "uniform_charge", "admin_charge"])

    @action(detail=True, methods=["get", "post"], url_path="billing-config")
    def billing_config(self, request, pk=None):
        import datetime as dt
        from decimal import Decimal
        from .statutory_engine import extract_expression_variables, safe_eval_expression

        company = self.get_object()
        if request.method == "GET":
            comps = CompanyBillingComponent.objects.filter(company=company).order_by("id")
            vers = CompanyBillingVersion.objects.filter(company=company)[:25]
            return Response({
                "is_configured": comps.exists(),
                "components": CompanyBillingComponentSerializer(comps, many=True).data,
                "versions": CompanyBillingVersionSerializer(vers, many=True).data,
            })

        items = request.data.get("components") or []
        effective_from_str = request.data.get("effective_from") or dt.date.today().isoformat()
        reason = str(request.data.get("reason") or "Updated billing configuration").strip()
        try:
            eff_date = dt.date.fromisoformat(effective_from_str)
        except ValueError:
            return Response({"detail": "Invalid effective_from date format (YYYY-MM-DD)."}, status=status.HTTP_400_BAD_REQUEST)

        latest_ver = CompanyBillingVersion.objects.filter(company=company).first()
        if latest_ver and eff_date < latest_ver.effective_from:
            return Response(
                {"detail": f"Effective date ({eff_date}) cannot be earlier than current active version ({latest_ver.effective_from})."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        sample_ctx = {"basic_plus_da": 15000.0, "earned_gross": 18000.0, "gross_pay": 18000.0, "ctc": 21000.0, "paid_days": 27.0}
        seen_codes = set()
        for idx, item in enumerate(items):
            code = str(item.get("code") or "").strip().lower()
            if not code:
                return Response({"detail": f"Component #{idx + 1} is missing a unique code."}, status=status.HTTP_400_BAD_REQUEST)
            if code in seen_codes:
                return Response({"detail": f"Duplicate billing component code '{code}'."}, status=status.HTTP_400_BAD_REQUEST)
            seen_codes.add(code)
            if item.get("calculation_mode") == "formula":
                expr = str(item.get("formula_expression") or "").strip()
                if not expr:
                    return Response({"detail": f"Formula expression required for '{item.get('name', code)}'."}, status=status.HTTP_400_BAD_REQUEST)
                try:
                    extract_expression_variables(expr)
                    safe_eval_expression(expr, sample_ctx)
                except FormulaValidationError as exc:
                    return Response({"detail": f"Formula error in '{code}': {exc}"}, status=status.HTTP_400_BAD_REQUEST)

        prev_comps = list(CompanyBillingComponent.objects.filter(company=company).order_by("id"))
        prev_snapshot = CompanyBillingComponentSerializer(prev_comps, many=True).data

        CompanyBillingComponent.objects.filter(company=company).exclude(code__in=seen_codes).delete()
        saved_comps = []
        for item in items:
            code = str(item["code"]).strip().lower()
            obj, _ = CompanyBillingComponent.objects.update_or_create(
                company=company,
                code=code,
                defaults={
                    "name": str(item.get("name") or code).strip(),
                    "calculation_mode": item.get("calculation_mode") or "percentage",
                    "calculation_base": item.get("calculation_base") or "earned_gross",
                    "rate_or_amount": Decimal(str(item.get("rate_or_amount") or 0)),
                    "unit": item.get("unit") or "monthly",
                    "rounding_mode": item.get("rounding_mode") or "two_decimals",
                    "formula_expression": str(item.get("formula_expression") or "").strip(),
                    "effective_from": eff_date,
                    "is_active": bool(item.get("is_active", True)),
                    "is_custom": bool(item.get("is_custom", False)),
                },
            )
            saved_comps.append(obj)

        new_snapshot = CompanyBillingComponentSerializer(saved_comps, many=True).data
        prev_by_code = {c["code"]: c for c in prev_snapshot}
        changed_fields = []
        for nc in new_snapshot:
            pc = prev_by_code.get(nc["code"])
            if not pc:
                changed_fields.append(f"+{nc['code']}")
            elif str(pc.get("rate_or_amount")) != str(nc.get("rate_or_amount")) or pc.get("calculation_mode") != nc.get("calculation_mode") or pc.get("is_active") != nc.get("is_active"):
                changed_fields.append(nc["code"])

        next_ver_num = (latest_ver.version_number + 1) if latest_ver else 1
        CompanyBillingVersion.objects.create(
            company=company,
            version_number=next_ver_num,
            effective_from=eff_date,
            previous_values=prev_snapshot,
            updated_values=new_snapshot,
            changed_fields=changed_fields or ["configuration_saved"],
            reason=reason,
            updated_by=request.user if request.user.is_authenticated else None,
        )
        self._sync_company_legacy_billing(company, saved_comps)

        vers = CompanyBillingVersion.objects.filter(company=company)[:25]
        return Response({
            "is_configured": len(saved_comps) > 0,
            "components": new_snapshot,
            "versions": CompanyBillingVersionSerializer(vers, many=True).data,
        })

    @action(detail=True, methods=["post"], url_path="billing-restore")
    def billing_restore(self, request, pk=None):
        import datetime as dt
        from decimal import Decimal

        company = self.get_object()
        version_id = request.data.get("version_id")
        reason = str(request.data.get("reason") or "").strip()
        target = CompanyBillingVersion.objects.filter(company=company, id=version_id).first()
        if not target:
            return Response({"detail": "Target billing version not found."}, status=status.HTTP_404_NOT_FOUND)

        prev_snapshot = CompanyBillingComponentSerializer(
            CompanyBillingComponent.objects.filter(company=company).order_by("id"), many=True
        ).data

        eff_date = dt.date.today()
        restore_items = target.updated_values or []
        codes = [str(i.get("code")).strip().lower() for i in restore_items if i.get("code")]
        CompanyBillingComponent.objects.filter(company=company).exclude(code__in=codes).delete()

        saved_comps = []
        for item in restore_items:
            code = str(item.get("code") or "").strip().lower()
            if not code:
                continue
            obj, _ = CompanyBillingComponent.objects.update_or_create(
                company=company,
                code=code,
                defaults={
                    "name": item.get("name") or code,
                    "calculation_mode": item.get("calculation_mode") or "percentage",
                    "calculation_base": item.get("calculation_base") or "earned_gross",
                    "rate_or_amount": Decimal(str(item.get("rate_or_amount") or 0)),
                    "unit": item.get("unit") or "monthly",
                    "rounding_mode": item.get("rounding_mode") or "two_decimals",
                    "formula_expression": item.get("formula_expression") or "",
                    "effective_from": eff_date,
                    "is_active": bool(item.get("is_active", True)),
                    "is_custom": bool(item.get("is_custom", False)),
                },
            )
            saved_comps.append(obj)

        latest_ver = CompanyBillingVersion.objects.filter(company=company).first()
        next_ver_num = (latest_ver.version_number + 1) if latest_ver else 1
        new_snapshot = CompanyBillingComponentSerializer(saved_comps, many=True).data

        CompanyBillingVersion.objects.create(
            company=company,
            version_number=next_ver_num,
            effective_from=eff_date,
            previous_values=prev_snapshot,
            updated_values=new_snapshot,
            changed_fields=[f"restored_from_v{target.version_number}"],
            reason=reason or f"Restored from version v{target.version_number}",
            is_restored_from=target.version_number,
            updated_by=request.user if request.user.is_authenticated else None,
        )
        self._sync_company_legacy_billing(company, saved_comps)

        vers = CompanyBillingVersion.objects.filter(company=company)[:25]
        return Response({
            "is_configured": len(saved_comps) > 0,
            "components": new_snapshot,
            "versions": CompanyBillingVersionSerializer(vers, many=True).data,
        })

    @action(detail=True, methods=["get"], url_path="billing-effective")
    def billing_effective(self, request, pk=None):
        import datetime as dt
        company = self.get_object()
        period = request.query_params.get("period") or dt.date.today().strftime("%Y-%m")
        try:
            y, m = map(int, period[:7].split("-"))
            period_end = dt.date(y, m, 28)
        except Exception:
            period_end = dt.date.today()

        ver = (
            CompanyBillingVersion.objects.filter(company=company, effective_from__lte=period_end)
            .order_by("-version_number")
            .first()
        )
        if not ver:
            return Response({"is_configured": False, "status": "Configuration Pending", "version": None, "components": []})
        return Response({
            "is_configured": True,
            "status": "Configured",
            "version": CompanyBillingVersionSerializer(ver).data,
            "components": ver.updated_values or [],
        })


class WageSheetViewSet(viewsets.ModelViewSet):
    queryset = WageSheet.objects.all().order_by('-id')
    serializer_class = WageSheetSerializer
    authentication_classes = [JWTAuthentication]
    permission_classes = [IsAuthenticatedOrReadOnly]
    filter_backends = [DjangoFilterBackend, filters.SearchFilter]
    filterset_fields = ["company"]
    search_fields = ["name"]

    @action(detail=False, methods=["get"], url_path="field-catalog")
    def field_catalog(self, request):
        company_id = request.query_params.get("company")
        catalog = {k: list(v) for k, v in STATIC_FIELD_CATALOG.items()}
        if company_id:
            # Dynamically include custom salary components for this company
            custom_sal = CompanySalaryComponent.objects.filter(
                company_id=company_id, is_custom=True, is_enabled=True
            ).values("code", "name").distinct()
            existing_sal_codes = {i["code"] for i in catalog["salary_structure"]}
            for sc in custom_sal:
                if sc["code"] not in existing_sal_codes:
                    catalog["salary_structure"].append({"code": sc["code"], "label": f"{sc['name']} (Custom)"})

            # Dynamically include custom attendance/deduction columns from this company's attendance template
            comp = Company.objects.filter(id=company_id).first()
            if comp and isinstance(comp.attendance_template, list):
                existing_att_codes = {i["code"] for i in catalog["attendance"]}
                existing_ded_codes = {i["code"] for i in catalog["deduction"]}
                for ac in comp.attendance_template:
                    fc = (ac.get("field_code") or "").strip()
                    if not fc:
                        continue
                    grp = str(ac.get("group") or "").lower()
                    if "ded" in grp:
                        if fc not in existing_ded_codes:
                            catalog["deduction"].append({"code": fc, "label": f"{ac.get('label', fc)} (Custom)"})
                            existing_ded_codes.add(fc)
                    elif ac.get("column_type") in ("manual_input", "calculated"):
                        if fc not in existing_att_codes:
                            catalog["attendance"].append({"code": fc, "label": f"{ac.get('label', fc)} (Custom)"})
                            existing_att_codes.add(fc)
        return Response(catalog)

    @action(detail=False, methods=["get"], url_path="anantapur-reference")
    def anantapur_reference(self, request):
        return Response({"columns": ANANTAPUR_DUTY_WAGESHEET_COLUMNS})

    @action(detail=False, methods=["post"], url_path="validate-and-save-template")
    def validate_and_save_template(self, request):
        company_id = request.data.get("company")
        columns = request.data.get("columns") or []
        if not company_id:
            return Response({"detail": "company is required"}, status=status.HTTP_400_BAD_REQUEST)
        company = Company.objects.filter(id=company_id).first()
        if not company:
            return Response({"detail": "Company not found"}, status=status.HTTP_404_NOT_FOUND)

        mapped_cols = auto_map_wagesheet_columns(columns)
        try:
            validated = validate_wagesheet_template_columns(mapped_cols)
        except FormulaValidationError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        company.wagesheet_template = validated
        company.save(update_fields=["wagesheet_template"])
        unmapped_count = sum(1 for c in validated if c.get("mapping_status") == "unmapped")
        return Response({"columns": validated, "unmapped_count": unmapped_count})

    @action(detail=False, methods=["post"], url_path="generate")
    def generate(self, request):
        company_id = request.data.get("company")
        payroll_month = str(request.data.get("payroll_month") or "").strip()
        if not company_id or not payroll_month:
            return Response({"detail": "company and payroll_month are required"}, status=status.HTTP_400_BAD_REQUEST)
        company = Company.objects.filter(id=company_id).first()
        if not company:
            return Response({"detail": "Company not found"}, status=status.HTTP_404_NOT_FOUND)

        columns = auto_map_wagesheet_columns(company.wagesheet_template or [])
        policy = _get_company_policy_dict(company)
        formulas = company.formulas if isinstance(company.formulas, dict) else {}
        ws_f = formulas.get("wage_sheet") if isinstance(formulas.get("wage_sheet"), dict) else {}
        att_f = formulas.get("attendance") if isinstance(formulas.get("attendance"), dict) else {}

        company_cfg = {
            "pf_employer_pct": float(company.pf if company.pf is not None else (ws_f.get("pf_employer_pct") or 13.0)),
            "esic_employer_pct": float(company.esic if company.esic is not None else (ws_f.get("esic_employer_pct") or 3.25)),
            "lwf_employer_amt": float(company.lwf if company.lwf is not None else 75.0),
            "uniform_charge": float(company.uniform_charge if company.uniform_charge is not None else 300.0),
            "admin_charge_pct": float(company.admin_charge if company.admin_charge is not None else (ws_f.get("service_charge_pct") or 7.0)),
            "ot_day_divisor": float(att_f.get("ot_day_divisor") or 26.0),
            "standard_hours": float(policy.get("standard_hours") or 8.0),
            "canteen_rate": float(policy.get("canteen_rate") or 15.0),
        }

        # Fetch statutory rules for this company
        stat_rules = {
            r.code: r
            for r in CompanyStatutoryRule.objects.filter(company=company, category__isnull=True, is_enabled=True)
        }
        statutory_cfg = {
            "employee_pf_pct": float(stat_rules["employee_pf"].percentage) if "employee_pf" in stat_rules else float(ws_f.get("pf_employee_pct") or 12.0),
            "employer_pf_pct": float(stat_rules["employer_pf"].percentage) if "employer_pf" in stat_rules else company_cfg["pf_employer_pct"],
            "employee_esic_pct": float(stat_rules["employee_esic"].percentage) if "employee_esic" in stat_rules else float(ws_f.get("esic_employee_pct") or 0.75),
            "employer_esic_pct": float(stat_rules["employer_esic"].percentage) if "employer_esic" in stat_rules else company_cfg["esic_employer_pct"],
            "pf_wage_ceiling": float(stat_rules["employee_pf"].wage_ceiling or 15000.0) if "employee_pf" in stat_rules else 15000.0,
            "esic_wage_ceiling": float(stat_rules["employee_esic"].wage_ceiling or 21000.0) if "employee_esic" in stat_rules else 21000.0,
            "employee_lwf_amt": float(stat_rules["employee_lwf"].fixed_amount or 25.0) if "employee_lwf" in stat_rules else 0.0,
            "employer_lwf_amt": float(stat_rules["employer_lwf"].fixed_amount or 75.0) if "employer_lwf" in stat_rules else company_cfg["lwf_employer_amt"],
            "professional_tax_amt": float(stat_rules["professional_tax"].fixed_amount or 200.0) if "professional_tax" in stat_rules else 0.0,
        }

        att_qs = AttendanceRecord.objects.filter(
            company=company, attendance_date__startswith=payroll_month
        ).select_related("employee").order_by("sr_no", "id")

        batch = AttendanceBatch.objects.filter(company=company, payroll_month=payroll_month).first()
        emps_by_code = {
            (e.balaji_emp_code or "").strip().upper(): e
            for e in Employee_detail.objects.filter(company=company)
            if e.balaji_emp_code
        }

        generated_rows = []
        warnings = []
        for idx, att in enumerate(att_qs, start=1):
            emp = att.employee or emps_by_code.get((att.emp_code or "").strip().upper())
            emp_data = {
                "employee_code": (emp.balaji_emp_code if emp else att.emp_code) or "",
                "hrms_id": (emp.hrms_id if emp else att.hrms_id) or "",
                "employee_name": (emp.name if emp else att.emp_name) or "",
                "father_name": (emp.father_or_husband_name if emp else "") or "",
                "gender": (emp.sex if emp else "") or "",
                "address": (emp.current_address_line1 if emp else "") or "",
                "dob": str(emp.dob) if (emp and emp.dob) else "",
                "joining_date": str(emp.doj) if (emp and emp.doj) else "",
                "adhar_no": (emp.adhar_no if emp else "") or "",
                "bank_name": (emp.bank_name if emp else "") or "",
                "account_no": (emp.account_no if emp else "") or "",
                "ifsc_code": (emp.ifsc_code if emp else "") or "",
                "uan_number": (emp.uan_no if emp else "") or "",
                "esic_number": (emp.esic_no if emp else "") or "",
                "mobile_no": (emp.mobile_no if emp else "") or "",
                "nominee_name": (emp.nominee_name if emp else "") or "",
                "department": (emp.department if emp else "") or "",
                "designation": (emp.designation if emp else "") or "",
                "qualification": (emp.qualification if emp else "") or "",
                "category": (emp.category if emp else "") or "",
            }

            # Fetch effective EmployeeSalaryStructure snapshot if available, else Employee_detail
            sal_struct = (
                EmployeeSalaryStructure.objects.filter(employee=emp, is_current=True).first()
                if emp else None
            )
            if sal_struct and isinstance(sal_struct.components_snapshot, dict) and sal_struct.components_snapshot:
                snap = sal_struct.components_snapshot
                salary_data = {
                    "calculation_days": sal_struct.calculation_days or 27,
                    "basic": float(snap.get("basic") or (emp.basic if emp else 0)),
                    "da": float(snap.get("da") or 0),
                    "cca_site_allowance": float(snap.get("cca_site_allowance") or (emp.cca_site_allowance if emp else 0)),
                    "hra": float(snap.get("hra") or (emp.hra if emp else 0)),
                    "attendance_bonus": float(snap.get("attendance_bonus") or (emp.attendance_bonus if emp else 0)),
                    "bonus": float(snap.get("bonus") or (emp.bonus if emp else 0)),
                    "leave_encashment": float(snap.get("leave_encashment") or (emp.leave_encashment if emp else 0)),
                    "transport": float(snap.get("transport") or (emp.transport if emp else 0)),
                    "uniform_shoes": float(snap.get("uniform_shoes") or (emp.uniform_shoes if emp else 0)),
                    "gross_salary": float(snap.get("gross_salary") or sal_struct.gross_salary or 0),
                    "ctc": float(snap.get("ctc") or sal_struct.ctc or 0),
                    "per_day_ctc": float(snap.get("per_day_ctc") or 0),
                    **(snap.get("custom") if isinstance(snap.get("custom"), dict) else {}),
                }
            elif emp:
                salary_data = {
                    "calculation_days": emp.calculation_days or 27,
                    "basic": float(emp.basic or 0),
                    "da": 0.0,
                    "cca_site_allowance": float(emp.cca_site_allowance or 0),
                    "hra": float(emp.hra or 0),
                    "attendance_bonus": float(emp.attendance_bonus or 0),
                    "bonus": float(emp.bonus or 0),
                    "leave_encashment": float(emp.leave_encashment or 0),
                    "transport": float(emp.transport or 0),
                    "uniform_shoes": float(emp.uniform_shoes or 0),
                    "gross_salary": float(emp.gross_salary or 0),
                    "ctc": float(emp.ctc or 0),
                    "per_day_ctc": float(emp.per_day_ctc or 0),
                    **(emp.custom_salary_components if isinstance(emp.custom_salary_components, dict) else {}),
                }
            else:
                salary_data = {"calculation_days": 27, "basic": 0.0, "da": 0.0, "cca_site_allowance": 0.0}
                warnings.append(f"Row {idx}: Employee '{att.emp_name}' not found in Employee Master.")

            att_vals = att.values if isinstance(att.values, dict) else {}
            paid_days_val = float(att_vals.get("paid_days") or att.mandays or 0)
            actual_days_val = float(att_vals.get("actual_days") or salary_data.get("calculation_days") or 27)
            ot_hours_val = float(att_vals.get("ot_hours") or att.ot or 0)
            att_data = {
                **att_vals,
                "actual_days": actual_days_val,
                "paid_days": paid_days_val,
                "regular_paid_hours": float(att_vals.get("regular_paid_hours") or (paid_days_val * company_cfg["standard_hours"])),
                "ot_hours": ot_hours_val,
                "work_days": float(att_vals.get("work_days") or paid_days_val),
                "c_off": float(att_vals.get("c_off") or 0),
                "ph": float(att_vals.get("ph") or 0),
                "payable_mandays": float(att.payable_mandays or paid_days_val),
                "payable_ot": float(att.payable_ot or ot_hours_val),
                "other_deduction": float(att_vals.get("other_deduction") or att.deduction_other or 0),
                "shoes_deduction": float(att_vals.get("shoes_deduction") or att.deduction_shows_tshirt or 0),
                "rashan": float(att_vals.get("rashan") or att.deduction_rashan or 0),
                "room_rent": float(att_vals.get("room_rent") or att.deduction_room_rent or 0),
                "light_bill": float(att_vals.get("light_bill") or att.deduction_light_bill or 0),
                "lpg": float(att_vals.get("lpg") or att.deduction_lpg or 0),
                "total_additional_deductions": float(att_vals.get("total_deduction") or att.total_deduction or 0),
                "remark": att.remark or "",
            }

            row_vals, row_warns = evaluate_wagesheet_row(
                columns=columns,
                emp_data=emp_data,
                salary_data=salary_data,
                att_data=att_data,
                company_cfg=company_cfg,
                statutory_cfg=statutory_cfg,
            )
            if row_warns:
                warnings.extend(row_warns)

            generated_rows.append({
                "employee_id": emp.id if emp else None,
                "attendance_id": att.id,
                "values": row_vals,
            })

        return Response({
            "company_id": company.id,
            "payroll_month": payroll_month,
            "batch_status": batch.status if batch else "draft",
            "columns": columns,
            "rows": generated_rows,
            "warnings": warnings[:25],
        })

    @action(detail=False, methods=["get"], url_path="export-template")
    def export_template(self, request):
        from django.http import HttpResponse
        company_id = request.query_params.get("company")
        if not company_id:
            return Response({"detail": "company is required"}, status=status.HTTP_400_BAD_REQUEST)
        company = Company.objects.filter(id=company_id).first()
        if not company:
            return Response({"detail": "Company not found"}, status=status.HTTP_404_NOT_FOUND)
        columns = auto_map_wagesheet_columns(company.wagesheet_template or [])
        xlsx_buf = build_wagesheet_template_xlsx(company, columns)
        resp = HttpResponse(
            xlsx_buf.getvalue(),
            content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        )
        resp["Content-Disposition"] = f'attachment; filename="{company.name}_WageSheet_Template.xlsx"'
        return resp

    @action(detail=False, methods=["post"], url_path="export-sheet")
    def export_sheet(self, request):
        from django.http import HttpResponse
        company_id = request.data.get("company")
        payroll_month = request.data.get("payroll_month") or ""
        rows = request.data.get("rows") or []
        if not company_id:
            return Response({"detail": "company is required"}, status=status.HTTP_400_BAD_REQUEST)
        company = Company.objects.filter(id=company_id).first()
        if not company:
            return Response({"detail": "Company not found"}, status=status.HTTP_404_NOT_FOUND)
        columns = auto_map_wagesheet_columns(company.wagesheet_template or [])
        xlsx_buf = build_wagesheet_populated_xlsx(
            company, columns, rows, {"payroll_month": payroll_month}
        )
        resp = HttpResponse(
            xlsx_buf.getvalue(),
            content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        )
        resp["Content-Disposition"] = f'attachment; filename="{company.name}_WageSheet_{payroll_month or "Sheet"}.xlsx"'
        return resp


class AttendanceRecordViewSet(viewsets.ModelViewSet):
    queryset = AttendanceRecord.objects.all().order_by('sr_no')
    serializer_class = AttendanceRecordSerializer
    authentication_classes = [JWTAuthentication]
    permission_classes = [IsAuthenticatedOrReadOnly]
    filter_backends = [DjangoFilterBackend, filters.SearchFilter]
    filterset_fields = ["company"]
    search_fields = ["emp_code", "emp_name"]
    pagination_class = None

    def get_queryset(self):
        qs = super().get_queryset()
        att_date = self.request.query_params.get("attendance_date")
        if att_date:
            qs = qs.filter(attendance_date__startswith=att_date)
        return qs

    @action(detail=False, methods=['post'], url_path='bulk-save')
    def bulk_save(self, request):
        company_id = request.data.get('company')
        attendance_date = request.data.get('attendance_date')
        records = request.data.get('records', [])

        if not company_id or not attendance_date:
            return Response({"detail": "company and attendance_date are required"}, status=status.HTTP_400_BAD_REQUEST)

        # Delete existing records for this company and date, then bulk create
        AttendanceRecord.objects.filter(company_id=company_id, attendance_date=attendance_date).delete()

        new_objs = []
        for index, item in enumerate(records, start=1):
            try:
                mandays = float(item.get('mandays', 0) or 0)
            except (ValueError, TypeError):
                mandays = 0.0
            try:
                ot = float(item.get('ot', 0) or 0)
            except (ValueError, TypeError):
                ot = 0.0

            calc_extra_days = round(mandays - 26, 2) if mandays > 26 else 0.0
            calc_extra_ot = round(calc_extra_days * 8, 2)
            calc_payable_mandays = round(max(0.0, mandays - calc_extra_days), 2)
            calc_payable_ot = round(ot + calc_extra_ot, 2)

            raw_extra_days = item.get('extra_days')
            raw_extra_ot = item.get('extra_ot')
            raw_payable_mandays = item.get('payable_mandays')
            raw_payable_ot = item.get('payable_ot')

            try:
                extra_days = float(raw_extra_days) if raw_extra_days is not None and str(raw_extra_days).strip() != "" else calc_extra_days
            except (ValueError, TypeError):
                extra_days = calc_extra_days
            if mandays > 26 and extra_days == 0:
                extra_days = calc_extra_days

            try:
                extra_ot = float(raw_extra_ot) if raw_extra_ot is not None and str(raw_extra_ot).strip() != "" else calc_extra_ot
            except (ValueError, TypeError):
                extra_ot = calc_extra_ot
            if extra_days > 0 and extra_ot == 0:
                extra_ot = round(extra_days * 8, 2)

            try:
                payable_mandays = float(raw_payable_mandays) if raw_payable_mandays is not None and str(raw_payable_mandays).strip() != "" else calc_payable_mandays
            except (ValueError, TypeError):
                payable_mandays = calc_payable_mandays
            if mandays > 26 and payable_mandays > 26:
                payable_mandays = calc_payable_mandays

            try:
                payable_ot = float(raw_payable_ot) if raw_payable_ot is not None and str(raw_payable_ot).strip() != "" else calc_payable_ot
            except (ValueError, TypeError):
                payable_ot = calc_payable_ot
            if payable_ot < ot + extra_ot:
                payable_ot = round(ot + extra_ot, 2)

            new_objs.append(AttendanceRecord(
                company_id=company_id,
                attendance_date=attendance_date,
                sr_no=item.get('sr_no', index),
                emp_code=item.get('emp_code', ''),
                emp_name=item.get('emp_name', ''),
                mandays=mandays,
                ot=ot,
                extra_days=extra_days,
                extra_ot=extra_ot,
                payable_mandays=payable_mandays,
                payable_ot=payable_ot,
                remark=item.get('remark', ''),
                deduction_other=item.get('deduction_other', 0),
                deduction_shows_tshirt=item.get('deduction_shows_tshirt', 0),
                deduction_rashan=item.get('deduction_rashan', 0),
                deduction_room_rent=item.get('deduction_room_rent', 0),
                deduction_light_bill=item.get('deduction_light_bill', 0),
                deduction_lpg=item.get('deduction_lpg', 0),
                total_deduction=item.get('total_deduction', 0),
                extra_deductions=item.get('extra_deductions', 0),
                pf=item.get('pf', 0),
                esic=item.get('esic', 0),
                ptax=item.get('ptax', 0),
                canteen=item.get('canteen', 0),
                lwf=item.get('lwf', 0),
                custom_fields=item.get('custom_fields') or {},
            ))

        AttendanceRecord.objects.bulk_create(new_objs)
        return Response({"detail": f"Successfully saved {len(new_objs)} attendance records"}, status=status.HTTP_200_OK)

    @action(detail=False, methods=['post', 'delete'], url_path='delete-all')
    def delete_all(self, request):
        company_id = (request.data.get('company') if hasattr(request, 'data') and isinstance(request.data, dict) else None) or request.query_params.get('company')
        attendance_date = (request.data.get('attendance_date') if hasattr(request, 'data') and isinstance(request.data, dict) else None) or request.query_params.get('attendance_date')

        qs = AttendanceRecord.objects.all()
        if company_id:
            qs = qs.filter(company_id=company_id)
        if attendance_date:
            qs = qs.filter(Q(attendance_date=attendance_date) | Q(attendance_date__startswith=attendance_date))

        deleted_count, _ = qs.delete()
        return Response({"detail": f"Successfully deleted {deleted_count} attendance records", "deleted": deleted_count}, status=status.HTTP_200_OK)


def _record_statutory_version(company, change_type, summary, user=None):
    """Capture a versioned snapshot of a company's salary & statutory configuration."""
    latest = (
        CompanyStatutoryConfigVersion.objects.filter(company=company)
        .order_by("-version_number")
        .values_list("version_number", flat=True)
        .first()
        or 0
    )
    categories = list(
        CompanySalaryCategory.objects.filter(company=company).values(
            "id", "name", "code", "basic_salary", "da", "cca_site_allowance",
            "attendance_bonus_default", "transport_allowance", "other_fixed_allowances",
            "default_calculation_days", "effective_from", "is_active"
        )
    )
    components = list(
        CompanySalaryComponent.objects.filter(company=company).values(
            "id", "category_id", "code", "name", "component_type", "calculation_mode",
            "fixed_amount", "percentage", "calculation_base", "formula_expression",
            "condition_expression", "true_expression", "false_expression",
            "rounding_mode", "include_in_gross", "include_in_ctc", "is_enabled", "is_custom"
        )
    )
    rules = list(
        CompanyStatutoryRule.objects.filter(company=company).values(
            "id", "category_id", "code", "name", "contribution_side", "calculation_mode",
            "calculation_base", "percentage", "fixed_amount", "wage_ceiling",
            "max_contribution_limit", "min_wage_threshold", "eligibility_condition",
            "formula_expression", "rounding_mode", "include_in_ctc", "is_enabled", "is_custom"
        )
    )
    import json as _json
    snapshot = _json.loads(_json.dumps(
        {"categories": categories, "components": components, "statutory_rules": rules},
        default=str,
    ))
    return CompanyStatutoryConfigVersion.objects.create(
        company=company,
        version_number=latest + 1,
        change_type=change_type,
        summary=summary,
        snapshot=snapshot,
        created_by=user if (user and user.is_authenticated) else None,
    )


def _merge_company_and_category_items(company_items, category_items):
    """Merge company-level default definitions with category-level overrides by code."""
    merged = {}
    for item in company_items:
        d = dict(item)
        d["_is_override"] = False
        merged[d["code"]] = d
    for ov in category_items:
        d = dict(ov)
        d["_is_override"] = True
        merged[d["code"]] = d
    return list(merged.values())


def _ensure_company_defaults_if_requested(company_id):
    """Return existing company components & statutory rules (or empty lists if not configured)."""
    comp_qs = CompanySalaryComponent.objects.filter(company_id=company_id, category__isnull=True)
    rule_qs = CompanyStatutoryRule.objects.filter(company_id=company_id, category__isnull=True)
    return comp_qs, rule_qs


class CompanySalaryCategoryViewSet(viewsets.ModelViewSet):
    queryset = CompanySalaryCategory.objects.all().order_by("id")
    serializer_class = CompanySalaryCategorySerializer
    authentication_classes = [JWTAuthentication]
    permission_classes = [IsAuthenticatedOrReadOnly]
    filter_backends = [DjangoFilterBackend, filters.SearchFilter]
    filterset_fields = ["company", "is_active"]
    search_fields = ["name", "code"]
    pagination_class = None

    def get_queryset(self):
        qs = super().get_queryset()
        company_id = self.request.query_params.get("company")
        if company_id:
            qs = qs.filter(company_id=company_id)
        return qs

    def perform_create(self, serializer):
        instance = serializer.save()
        _record_statutory_version(
            instance.company,
            "category_create",
            f"Added salary category '{instance.name}' ({instance.code})",
            self.request.user,
        )

    def perform_update(self, serializer):
        req_company = self.request.data.get("company")
        if req_company and int(req_company) != serializer.instance.company_id:
            from rest_framework.exceptions import PermissionDenied
            raise PermissionDenied("Cannot move a salary category to another company.")
        instance = serializer.save()
        _record_statutory_version(
            instance.company,
            "category_update",
            f"Updated salary category '{instance.name}' ({instance.code})",
            self.request.user,
        )

    @action(detail=True, methods=["post"], url_path="duplicate")
    def duplicate(self, request, pk=None):
        src = self.get_object()
        suffix = 1
        base_code = f"{src.code}_COPY"
        new_code = base_code
        while CompanySalaryCategory.objects.filter(company=src.company, code__iexact=new_code).exists():
            suffix += 1
            new_code = f"{base_code}_{suffix}"

        base_name = f"{src.name} (Copy)"
        new_name = base_name
        name_suffix = 1
        while CompanySalaryCategory.objects.filter(company=src.company, name__iexact=new_name).exists():
            name_suffix += 1
            new_name = f"{src.name} (Copy {name_suffix})"

        dup = CompanySalaryCategory.objects.create(
            company=src.company,
            name=new_name,
            code=new_code,
            basic_salary=src.basic_salary,
            da=src.da,
            cca_site_allowance=src.cca_site_allowance,
            attendance_bonus_default=src.attendance_bonus_default,
            transport_allowance=src.transport_allowance,
            other_fixed_allowances=dict(src.other_fixed_allowances or {}),
            default_calculation_days=src.default_calculation_days,
            effective_from=src.effective_from,
            is_active=src.is_active,
        )
        _record_statutory_version(
            src.company,
            "category_duplicate",
            f"Duplicated category '{src.name}' to '{dup.name}'",
            request.user,
        )
        return Response(CompanySalaryCategorySerializer(dup).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"], url_path="toggle-active")
    def toggle_active(self, request, pk=None):
        cat = self.get_object()
        cat.is_active = not cat.is_active
        cat.save(update_fields=["is_active", "updated_at"])
        _record_statutory_version(
            cat.company,
            "category_status",
            f"{'Activated' if cat.is_active else 'Deactivated'} category '{cat.name}'",
            request.user,
        )
        return Response(CompanySalaryCategorySerializer(cat).data)

    @action(detail=False, methods=["post"], url_path="seed-observed-defaults")
    def seed_observed_defaults(self, request):
        company_id = request.data.get("company")
        if not company_id:
            return Response({"detail": "company is required"}, status=status.HTTP_400_BAD_REQUEST)
        company = Company.objects.filter(id=company_id).first()
        if not company:
            return Response({"detail": "Company not found"}, status=status.HTTP_404_NOT_FOUND)

        created_cats = []
        for item in OBSERVED_SALARY_CATEGORIES:
            obj, created = CompanySalaryCategory.objects.get_or_create(
                company=company,
                code=item["code"],
                defaults={
                    "name": item["name"],
                    "basic_salary": item["basic_salary"],
                    "da": 0.00,
                    "cca_site_allowance": item["cca_site_allowance"],
                    "attendance_bonus_default": 0.00,
                    "transport_allowance": 1500.00,
                    "other_fixed_allowances": {
                        "uniform_shoes": 300.00,
                        "leave_encashment_ref": item["leave_encashment_ref"],
                    },
                    "default_calculation_days": 27,
                    "is_active": True,
                },
            )
            if created:
                created_cats.append(obj.name)

        _record_statutory_version(
            company,
            "seed_categories",
            f"Initialized {len(created_cats)} observed categories",
            request.user,
        )
        all_cats = CompanySalaryCategory.objects.filter(company=company).order_by("id")
        return Response({
            "created": created_cats,
            "categories": CompanySalaryCategorySerializer(all_cats, many=True).data,
        })


class CompanySalaryComponentViewSet(viewsets.ModelViewSet):
    queryset = CompanySalaryComponent.objects.all().order_by("sort_order", "id")
    serializer_class = CompanySalaryComponentSerializer
    authentication_classes = [JWTAuthentication]
    permission_classes = [IsAuthenticatedOrReadOnly]
    filter_backends = [DjangoFilterBackend]
    filterset_fields = ["company", "category", "is_enabled", "is_custom"]
    pagination_class = None

    def get_queryset(self):
        qs = super().get_queryset()
        company_id = self.request.query_params.get("company")
        if company_id:
            qs = qs.filter(company_id=company_id)
        scope = self.request.query_params.get("scope")
        if scope == "company_default":
            qs = qs.filter(category__isnull=True)
        return qs

    def perform_create(self, serializer):
        instance = serializer.save()
        _record_statutory_version(
            instance.company,
            "salary_formula_create",
            f"Added salary component '{instance.name}' ({instance.code})",
            self.request.user,
        )

    def perform_update(self, serializer):
        req_company = self.request.data.get("company")
        if req_company and int(req_company) != serializer.instance.company_id:
            from rest_framework.exceptions import PermissionDenied
            raise PermissionDenied("Cannot move a salary component to another company.")
        instance = serializer.save()
        _record_statutory_version(
            instance.company,
            "salary_formula_update",
            f"Updated salary component '{instance.name}' ({instance.code})",
            self.request.user,
        )

    def perform_destroy(self, instance):
        company = instance.company
        name = instance.name
        super().perform_destroy(instance)
        _record_statutory_version(
            company,
            "salary_formula_delete",
            f"Deleted salary component '{name}'",
            self.request.user,
        )

    @action(detail=False, methods=["post"], url_path="initialize-defaults")
    def initialize_defaults(self, request):
        company_id = request.data.get("company")
        if not company_id:
            return Response({"detail": "company is required"}, status=status.HTTP_400_BAD_REQUEST)
        company = Company.objects.filter(id=company_id).first()
        if not company:
            return Response({"detail": "Company not found"}, status=status.HTTP_404_NOT_FOUND)

        created_count = 0
        for item in get_default_salary_components_payload():
            _, created = CompanySalaryComponent.objects.get_or_create(
                company=company,
                category=None,
                code=item["code"],
                defaults=item,
            )
            if created:
                created_count += 1

        if created_count > 0:
            _record_statutory_version(
                company,
                "salary_formula_init",
                f"Initialized {created_count} default salary components",
                request.user,
            )
        qs = CompanySalaryComponent.objects.filter(company=company).order_by("sort_order", "id")
        return Response(CompanySalaryComponentSerializer(qs, many=True).data)

    @action(detail=False, methods=["post"], url_path="validate-formula")
    def validate_formula(self, request):
        company_id = request.data.get("company")
        category_id = request.data.get("category")
        code = (request.data.get("code") or "").strip().lower()
        expression = request.data.get("formula_expression") or ""
        sample_context = request.data.get("sample_context") or {}

        known_vars = {
            "basic", "da", "cca_site_allowance", "attendance_bonus",
            "transport", "uniform_shoes", "leave_encashment_ref",
            "calculation_days", "standard_working_hours",
            "gross_salary", "ctc", "bonus", "hra", "leave_encashment",
            "employee_pf", "employer_pf", "employee_esic", "employer_esic",
            "professional_tax", "employee_lwf", "employer_lwf", "base",
        }
        if company_id:
            comp_codes = CompanySalaryComponent.objects.filter(company_id=company_id).values_list("code", flat=True)
            rule_codes = CompanyStatutoryRule.objects.filter(company_id=company_id).values_list("code", flat=True)
            known_vars.update(comp_codes)
            known_vars.update(rule_codes)

        try:
            res = validate_formula_expression(
                expression,
                known_variables=known_vars,
                self_code=code or None,
                sample_context=sample_context,
            )
            if company_id and code:
                qs = CompanySalaryComponent.objects.filter(
                    company_id=company_id,
                    category_id=category_id if category_id else None,
                ).exclude(code=code)
                candidate = [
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
                    for c in qs
                ]
                candidate.append({
                    "code": code,
                    "calculation_mode": "formula",
                    "formula_expression": expression,
                    "sort_order": 50,
                })
                topological_sort_components(candidate)
            return Response(res)
        except FormulaValidationError as exc:
            return Response({"valid": False, "detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)


class CompanyStatutoryRuleViewSet(viewsets.ModelViewSet):
    queryset = CompanyStatutoryRule.objects.all().order_by("id")
    serializer_class = CompanyStatutoryRuleSerializer
    authentication_classes = [JWTAuthentication]
    permission_classes = [IsAuthenticatedOrReadOnly]
    filter_backends = [DjangoFilterBackend]
    filterset_fields = ["company", "category", "contribution_side", "is_enabled"]
    pagination_class = None

    def get_queryset(self):
        qs = super().get_queryset()
        company_id = self.request.query_params.get("company")
        if company_id:
            qs = qs.filter(company_id=company_id)
        return qs

    def perform_create(self, serializer):
        instance = serializer.save()
        _record_statutory_version(
            instance.company,
            "statutory_rule_create",
            f"Added statutory rule '{instance.name}' ({instance.code})",
            self.request.user,
        )

    def perform_update(self, serializer):
        req_company = self.request.data.get("company")
        if req_company and int(req_company) != serializer.instance.company_id:
            from rest_framework.exceptions import PermissionDenied
            raise PermissionDenied("Cannot move a statutory rule to another company.")
        instance = serializer.save()
        _record_statutory_version(
            instance.company,
            "statutory_rule_update",
            f"Updated statutory rule '{instance.name}' ({instance.code})",
            self.request.user,
        )

    def perform_destroy(self, instance):
        company = instance.company
        name = instance.name
        super().perform_destroy(instance)
        _record_statutory_version(
            company,
            "statutory_rule_delete",
            f"Deleted statutory rule '{name}'",
            self.request.user,
        )

    @action(detail=False, methods=["post"], url_path="initialize-defaults")
    def initialize_defaults(self, request):
        company_id = request.data.get("company")
        if not company_id:
            return Response({"detail": "company is required"}, status=status.HTTP_400_BAD_REQUEST)
        company = Company.objects.filter(id=company_id).first()
        if not company:
            return Response({"detail": "Company not found"}, status=status.HTTP_404_NOT_FOUND)

        created_count = 0
        for item in get_default_statutory_rules_payload():
            _, created = CompanyStatutoryRule.objects.get_or_create(
                company=company,
                category=None,
                code=item["code"],
                defaults=item,
            )
            if created:
                created_count += 1

        if created_count > 0:
            _record_statutory_version(
                company,
                "statutory_rule_init",
                f"Initialized {created_count} default statutory rules",
                request.user,
            )
        qs = CompanyStatutoryRule.objects.filter(company=company).order_by("id")
        return Response(CompanyStatutoryRuleSerializer(qs, many=True).data)


class CompanyStatutoryConfigVersionViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = CompanyStatutoryConfigVersion.objects.all().order_by("-version_number", "-created_at")
    serializer_class = CompanyStatutoryConfigVersionSerializer
    authentication_classes = [JWTAuthentication]
    permission_classes = [IsAuthenticatedOrReadOnly]
    filter_backends = [DjangoFilterBackend]
    filterset_fields = ["company"]
    pagination_class = None


class EmployeeSalaryStructureViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = EmployeeSalaryStructure.objects.all().order_by("-revision_number", "-created_at")
    serializer_class = EmployeeSalaryStructureSerializer
    authentication_classes = [JWTAuthentication]
    permission_classes = [IsAuthenticatedOrReadOnly]
    filter_backends = [DjangoFilterBackend]
    filterset_fields = ["employee", "company", "is_current"]
    pagination_class = None

    @action(detail=False, methods=["post"], url_path="calculate-preview")
    def calculate_preview(self, request):
        company_id = request.data.get("company")
        category_id = request.data.get("category_id")
        category_name = request.data.get("category_name")
        manual_inputs = request.data.get("manual_inputs") or {}
        overrides = request.data.get("overrides") or {}

        if not company_id:
            return Response({"detail": "company is required"}, status=status.HTTP_400_BAD_REQUEST)

        company = Company.objects.filter(id=company_id).first()
        if not company:
            return Response({"detail": "Company not found"}, status=status.HTTP_404_NOT_FOUND)

        category_obj = None
        if category_id:
            category_obj = CompanySalaryCategory.objects.filter(id=category_id, company=company).first()
        elif category_name:
            category_obj = CompanySalaryCategory.objects.filter(
                company=company, name__iexact=str(category_name).strip()
            ).first()

        if not category_obj:
            return Response({
                "configured": False,
                "warning": "No salary category configuration found for this selection in the current company.",
            }, status=status.HTTP_200_OK)

        as_of_raw = request.data.get("as_of_date")
        import datetime as _dt
        try:
            as_of_date = _dt.date.fromisoformat(str(as_of_raw)) if as_of_raw else _dt.date.today()
        except ValueError:
            as_of_date = _dt.date.today()

        company_comps = list(
            CompanySalaryComponent.objects.filter(
                company=company, category__isnull=True, effective_from__lte=as_of_date
            ).values()
        )
        cat_comps = list(
            CompanySalaryComponent.objects.filter(
                company=company, category=category_obj, effective_from__lte=as_of_date
            ).values()
        )
        if not company_comps:
            company_comps = get_default_salary_components_payload()
        merged_comps = _merge_company_and_category_items(company_comps, cat_comps)

        company_rules = list(
            CompanyStatutoryRule.objects.filter(
                company=company, category__isnull=True, effective_from__lte=as_of_date
            ).filter(Q(effective_to__isnull=True) | Q(effective_to__gte=as_of_date)).values()
        )
        cat_rules = list(
            CompanyStatutoryRule.objects.filter(
                company=company, category=category_obj, effective_from__lte=as_of_date
            ).filter(Q(effective_to__isnull=True) | Q(effective_to__gte=as_of_date)).values()
        )
        if not company_rules:
            company_rules = get_default_statutory_rules_payload()
        merged_rules = _merge_company_and_category_items(company_rules, cat_rules)

        cat_data = {
            "id": category_obj.id,
            "name": category_obj.name,
            "code": category_obj.code,
            "pay_frequency": category_obj.pay_frequency,
            "basic_salary": float(category_obj.basic_salary or 0),
            "da": float(category_obj.da or 0),
            "cca_site_allowance": float(category_obj.cca_site_allowance or 0),
            "attendance_bonus_default": float(category_obj.attendance_bonus_default or 0),
            "transport_allowance": float(category_obj.transport_allowance or 0),
            "other_fixed_allowances": category_obj.other_fixed_allowances or {},
            "default_calculation_days": category_obj.default_calculation_days or 27,
            "standard_working_hours": float(category_obj.standard_working_hours or 8.0),
        }

        try:
            calc = calculate_nominal_salary_structure(
                category_data=cat_data,
                salary_components=merged_comps,
                statutory_rules=merged_rules,
                manual_inputs=manual_inputs,
                overrides=overrides,
            )
        except FormulaValidationError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        latest_ver = (
            CompanyStatutoryConfigVersion.objects.filter(company=company)
            .order_by("-version_number")
            .values_list("version_number", flat=True)
            .first()
            or 1
        )
        return Response({
            "configured": True,
            "company_id": company.id,
            "category": CompanySalaryCategorySerializer(category_obj).data,
            "config_version": latest_ver,
            "has_custom_components": CompanySalaryComponent.objects.filter(company=company, category__isnull=True).exists(),
            "has_custom_statutory": CompanyStatutoryRule.objects.filter(company=company, category__isnull=True).exists(),
            **calc,
        })


def _get_company_policy_dict(company):
    formulas = company.formulas if isinstance(company.formulas, dict) else {}
    att = formulas.get("attendance") if isinstance(formulas.get("attendance"), dict) else {}
    ws = formulas.get("wage_sheet") if isinstance(formulas.get("wage_sheet"), dict) else {}
    return {
        "standard_hours": float(att.get("standard_hours") or 8.0),
        "canteen_rate": float(ws.get("canteen_deduction_day") or 15.0),
        "monthly_threshold": float(att.get("standard_days_threshold") or 26.0),
        "extra_day_ot_factor": float(att.get("extra_day_ot_factor") or 8.0),
    }


def _safe_employee_dict(emp):
    full_name = str(emp.name or "").strip()
    if not full_name:
        parts = [getattr(emp, "first_name", ""), getattr(emp, "middle_name", ""), getattr(emp, "last_name", "")]
        full_name = " ".join(str(p).strip() for p in parts if p and str(p).strip())

    st = EmployeeSalaryStructure.objects.filter(employee=emp, is_current=True).order_by("-revision_number").first()
    snap = (st.components_snapshot or {}) if st else {}
    basic_val = float(snap.get("basic") if snap.get("basic") is not None else (emp.basic or 0))
    hra_val = float(snap.get("hra") if snap.get("hra") is not None else (emp.hra or 0))
    da_val = float(snap.get("da") if snap.get("da") is not None else (getattr(emp, "da", 0) or 0))
    cca_val = float(snap.get("cca_site_allowance") if snap.get("cca_site_allowance") is not None else (emp.cca_site_allowance or 0))
    att_bonus_val = float(snap.get("attendance_bonus") if snap.get("attendance_bonus") is not None else (emp.attendance_bonus or 0))
    bonus_val = float(snap.get("bonus") if snap.get("bonus") is not None else (emp.bonus or 0))
    leave_val = float(snap.get("leave_encashment") if snap.get("leave_encashment") is not None else (emp.leave_encashment or 0))
    transport_val = float(snap.get("transport") if snap.get("transport") is not None else (snap.get("transport_allowance") if snap.get("transport_allowance") is not None else (getattr(emp, "transport_allowance", 0) or 0)))
    gross_val = float(st.gross_salary if (st and st.gross_salary is not None) else (snap.get("gross_salary") or emp.gross_salary or 0))
    ctc_val = float(st.ctc if (st and st.ctc is not None) else (snap.get("ctc") or getattr(emp, "ctc", 0) or 0))

    return {
        "id": emp.id,
        "balaji_emp_code": str(emp.balaji_emp_code or ""),
        "hrms_id": str(emp.hrms_id or ""),
        "name": full_name,
        "company": emp.company_id,
        "company_name": str(emp.company.name if emp.company else ""),
        "department": str(emp.department or ""),
        "designation": str(emp.designation or ""),
        "category": str(emp.category or ""),
        "calculation_days": emp.calculation_days or 27,
        "salary_category": emp.salary_category_id,
        "sex": str(emp.sex or ""),
        "doj": str(emp.doj) if emp.doj else "",
        "mobile_no": str(emp.mobile_no or ""),
        "uan_no": str(emp.uan_no or ""),
        "esic_no": str(emp.esic_no or ""),
        "qualification": str(emp.qualification or ""),
        # Salary & Allowance fields
        "basic": basic_val,
        "hra": hra_val,
        "da": da_val,
        "cca_site_allowance": cca_val,
        "attendance_bonus": att_bonus_val,
        "bonus": bonus_val,
        "leave_encashment": leave_val,
        "transport": transport_val,
        "transport_allowance": transport_val,
        "gross_salary": gross_val,
        "ctc": ctc_val,
    }


class AttendanceBatchViewSet(viewsets.ModelViewSet):
    queryset = AttendanceBatch.objects.all().order_by("-payroll_month", "-created_at")
    serializer_class = AttendanceBatchSerializer
    authentication_classes = [JWTAuthentication]
    permission_classes = [IsAuthenticatedOrReadOnly]
    filter_backends = [DjangoFilterBackend]
    filterset_fields = ["company", "payroll_month", "status"]
    pagination_class = None

    @action(detail=False, methods=["post"], url_path="validate-and-save-template")
    def validate_and_save_template(self, request):
        company_id = request.data.get("company")
        columns = request.data.get("columns") or []
        change_summary = request.data.get("change_summary") or "Updated attendance template"
        if not company_id:
            return Response({"detail": "company is required"}, status=status.HTTP_400_BAD_REQUEST)
        company = Company.objects.filter(id=company_id).first()
        if not company:
            return Response({"detail": "Company not found"}, status=status.HTTP_404_NOT_FOUND)

        try:
            validated_cols = validate_attendance_template_columns(columns)
        except FormulaValidationError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        import json
        latest_ver_obj = (
            AttendanceTemplateVersion.objects.filter(company=company)
            .order_by("-version_number")
            .first()
        )
        if latest_ver_obj and json.dumps(latest_ver_obj.columns or [], sort_keys=True) == json.dumps(validated_cols, sort_keys=True):
            if json.dumps(company.attendance_template or [], sort_keys=True) != json.dumps(validated_cols, sort_keys=True):
                company.attendance_template = validated_cols
                company.save(update_fields=["attendance_template"])
            return Response({
                "columns": validated_cols,
                "version": AttendanceTemplateVersionSerializer(latest_ver_obj).data,
                "unchanged": True,
            })

        company.attendance_template = validated_cols
        company.save(update_fields=["attendance_template"])

        latest_ver = latest_ver_obj.version_number if latest_ver_obj else 0
        ver_obj = AttendanceTemplateVersion.objects.create(
            company=company,
            version_number=latest_ver + 1,
            columns=validated_cols,
            change_summary=change_summary,
            created_by=request.user if request.user.is_authenticated else None,
        )
        return Response({
            "columns": validated_cols,
            "version": AttendanceTemplateVersionSerializer(ver_obj).data,
        })

    @action(detail=False, methods=["get"], url_path="anantapur-reference")
    def anantapur_reference(self, request):
        return Response({"columns": ANANTAPUR_REFERENCE_COLUMNS})

    @action(detail=False, methods=["get"], url_path="template-versions")
    def template_versions(self, request):
        company_id = request.query_params.get("company")
        if not company_id:
            return Response([], status=status.HTTP_200_OK)
        qs = AttendanceTemplateVersion.objects.filter(company_id=company_id).order_by("-version_number")
        return Response(AttendanceTemplateVersionSerializer(qs, many=True).data)

    @action(detail=False, methods=["post"], url_path="lookup-employee")
    def lookup_employee(self, request):
        company_id = request.data.get("company")
        identifier = str(request.data.get("identifier") or "").strip()
        if not company_id or not identifier:
            return Response({"detail": "company and identifier are required"}, status=status.HTTP_400_BAD_REQUEST)

        emp = Employee_detail.objects.filter(
            company_id=company_id, is_deleted=False
        ).filter(
            Q(balaji_emp_code__iexact=identifier) | Q(hrms_id__iexact=identifier)
        ).first()

        if not emp:
            return Response(
                {"detail": f"No active employee with code or Gate/HRMS ID '{identifier}' found in this company."},
                status=status.HTTP_404_NOT_FOUND,
            )
        return Response({"employee": _safe_employee_dict(emp)})

    @action(detail=False, methods=["post"], url_path="load-company-employees")
    def load_company_employees(self, request):
        company_id = request.data.get("company")
        if not company_id:
            return Response({"detail": "company is required"}, status=status.HTTP_400_BAD_REQUEST)
        emps = Employee_detail.objects.filter(company_id=company_id, is_deleted=False).order_by("id")
        return Response({"employees": [_safe_employee_dict(e) for e in emps]})

    @action(detail=False, methods=["post"], url_path="calculate-row")
    def calculate_row(self, request):
        company_id = request.data.get("company")
        columns = request.data.get("columns")
        row_values = request.data.get("values") or {}
        employee_data = request.data.get("employee_data") or {}
        overrides = request.data.get("overrides") or {}
        company = Company.objects.filter(id=company_id).first() if company_id else None
        if not columns and company:
            columns = company.attendance_template or []
        policy = _get_company_policy_dict(company) if company else {}
        try:
            evaluated, errs = evaluate_attendance_row(columns or [], row_values, employee_data, policy, overrides)
        except FormulaValidationError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response({"values": evaluated, "errors": errs})

    @action(detail=False, methods=["post"], url_path="save-draft")
    def save_draft(self, request):
        from django.utils import timezone
        company_id = request.data.get("company")
        payroll_month = str(request.data.get("payroll_month") or "").strip()
        period_start = request.data.get("period_start") or None
        period_end = request.data.get("period_end") or None
        rows = request.data.get("records") or []

        if not company_id or not payroll_month:
            return Response({"detail": "company and payroll_month are required"}, status=status.HTTP_400_BAD_REQUEST)
        company = Company.objects.filter(id=company_id).first()
        if not company:
            return Response({"detail": "Company not found"}, status=status.HTTP_404_NOT_FOUND)

        batch = AttendanceBatch.objects.filter(company=company, payroll_month=payroll_month).first()
        if batch and batch.status in ("approved", "locked"):
            return Response(
                {"detail": f"Attendance batch for {payroll_month} is {batch.status}. Create an authorized revision before editing."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        latest_tpl_ver = (
            AttendanceTemplateVersion.objects.filter(company=company)
            .order_by("-version_number")
            .values_list("version_number", flat=True)
            .first()
            or 1
        )
        columns = (batch.template_snapshot if (batch and batch.template_snapshot) else None) or (company.attendance_template or [])
        policy = _get_company_policy_dict(company)

        # Validate uniqueness & evaluate every row
        seen_emp_ids = set()
        seen_codes = set()
        all_errors = []
        prepared_records = []

        for idx, r in enumerate(rows, start=1):
            emp_id = r.get("employee_id") or r.get("employee")
            emp = None
            if emp_id:
                emp = Employee_detail.objects.filter(id=emp_id, company=company, is_deleted=False).first()
                if not emp:
                    all_errors.append(f"Row {idx}: Employee does not belong to {company.name}.")
                    continue
            else:
                ident = str(r.get("emp_code") or r.get("employee_code") or r.get("hrms_id") or "").strip()
                if ident:
                    emp = Employee_detail.objects.filter(
                        company=company, is_deleted=False
                    ).filter(Q(balaji_emp_code__iexact=ident) | Q(hrms_id__iexact=ident)).first()

            if emp:
                if emp.id in seen_emp_ids:
                    all_errors.append(f"Row {idx}: Duplicate entry for employee {emp.balaji_emp_code or emp.name}.")
                    continue
                seen_emp_ids.add(emp.id)
            else:
                code_key = str(r.get("emp_code") or r.get("employee_code") or "").strip().upper()
                if code_key and code_key in seen_codes:
                    all_errors.append(f"Row {idx}: Duplicate employee code '{code_key}'.")
                    continue
                if code_key:
                    seen_codes.add(code_key)

            emp_dict = _safe_employee_dict(emp) if emp else {}
            row_vals = r.get("values") if isinstance(r.get("values"), dict) else r
            evaluated, row_errs = evaluate_attendance_row(
                columns=columns,
                row_values=row_vals,
                employee_data=emp_dict,
                company_policy=policy,
                overrides=r.get("overrides") or {},
            )
            if row_errs:
                all_errors.append(f"Row {idx} ({emp_dict.get('name') or r.get('emp_name') or 'Unknown'}): " + "; ".join(row_errs))

            prepared_records.append((idx, emp, evaluated, r))

        if all_errors:
            return Response({"detail": all_errors[0], "errors": all_errors}, status=status.HTTP_400_BAD_REQUEST)

        user = request.user if request.user.is_authenticated else None
        if not batch:
            batch = AttendanceBatch.objects.create(
                company=company,
                payroll_month=payroll_month,
                period_start=period_start,
                period_end=period_end,
                status="draft",
                template_version=latest_tpl_ver,
                formula_version=1,
                template_snapshot=columns,
                created_by=user,
                updated_by=user,
                audit_log=[{"action": "created_draft", "at": timezone.now().isoformat(), "by": getattr(user, "email", "system")}],
            )
        else:
            batch.period_start = period_start or batch.period_start
            batch.period_end = period_end or batch.period_end
            batch.updated_by = user
            if not batch.template_snapshot:
                batch.template_snapshot = columns
                batch.template_version = latest_tpl_ver
            log = list(batch.audit_log or [])
            log.append({"action": "saved_draft", "at": timezone.now().isoformat(), "by": getattr(user, "email", "system"), "rows": len(prepared_records)})
            batch.audit_log = log[-50:]
            batch.save()

        # Replace records for this batch / company+month
        AttendanceRecord.objects.filter(company=company, attendance_date=payroll_month).delete()
        new_objs = []
        for idx, emp, vals, raw in prepared_records:
            paid_days = float(vals.get("paid_days") or vals.get("mandays") or 0)
            ot_hrs = float(vals.get("ot_hours") or vals.get("ot") or 0)
            new_objs.append(AttendanceRecord(
                company=company,
                batch=batch,
                employee=emp,
                attendance_date=payroll_month,
                sr_no=idx,
                emp_code=emp.balaji_emp_code if emp else (vals.get("employee_code") or raw.get("emp_code") or ""),
                hrms_id=emp.hrms_id if emp else (vals.get("hrms_id") or raw.get("hrms_id") or ""),
                emp_name=emp.name if emp else (vals.get("employee_name") or raw.get("emp_name") or ""),
                mandays=paid_days,
                ot=ot_hrs,
                remark=str(vals.get("remark") or vals.get("remarks") or ""),
                deduction_other=float(vals.get("other_deduction") or vals.get("deduction_other") or 0),
                deduction_shows_tshirt=float(vals.get("shoes_deduction") or vals.get("deduction_shows_tshirt") or 0),
                deduction_rashan=float(vals.get("rashan") or vals.get("deduction_rashan") or 0),
                deduction_room_rent=float(vals.get("room_rent") or vals.get("deduction_room_rent") or 0),
                deduction_light_bill=float(vals.get("light_bill") or vals.get("deduction_light_bill") or 0),
                deduction_lpg=float(vals.get("lpg") or vals.get("deduction_lpg") or 0),
                total_deduction=float(vals.get("total_deduction") or 0),
                template_version=batch.template_version,
                formula_version=batch.formula_version,
                values=vals,
                overrides=raw.get("overrides") or {},
                override_reason=raw.get("override_reason") or "",
            ))
        AttendanceRecord.objects.bulk_create(new_objs)

        return Response({
            "batch": AttendanceBatchSerializer(batch).data,
            "saved_count": len(new_objs),
        })

    @action(detail=True, methods=["post"], url_path="transition")
    def transition(self, request, pk=None):
        from django.utils import timezone
        batch = self.get_object()
        target = request.data.get("status")
        reason = request.data.get("reason") or ""
        user = request.user if request.user.is_authenticated else None

        allowed = {
            "draft": ["submitted"],
            "submitted": ["approved", "draft"],
            "approved": ["locked", "draft"],
            "locked": ["draft"],
        }
        if target not in allowed.get(batch.status, []):
            return Response(
                {"detail": f"Cannot transition batch from '{batch.status}' to '{target}'."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if batch.status in ("approved", "locked") and target == "draft" and not reason.strip():
            return Response(
                {"detail": "An authorization reason is required to reopen an approved/locked batch for revision."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        now = timezone.now()
        if target == "submitted":
            batch.submitted_by = user
            batch.submitted_at = now
        elif target == "approved":
            batch.approved_by = user
            batch.approved_at = now
        elif target == "locked":
            batch.locked_by = user
            batch.locked_at = now

        batch.status = target
        batch.updated_by = user
        log = list(batch.audit_log or [])
        log.append({"action": f"status_{target}", "reason": reason, "at": now.isoformat(), "by": getattr(user, "email", "system")})
        batch.audit_log = log[-50:]
        batch.save()
        if target == "draft":
            ComplianceBatch.objects.filter(
                company=batch.company,
                payroll_month=batch.payroll_month,
            ).exclude(status__in=["filed", "paid"]).update(needs_sync=True)
            PayrollBatch.objects.filter(
                company=batch.company,
                payroll_month=batch.payroll_month,
            ).update(needs_sync=True)
        return Response(AttendanceBatchSerializer(batch).data)

    @action(detail=False, methods=["post"], url_path="import-preview")
    def import_preview(self, request):
        company_id = request.data.get("company")
        payroll_month = request.data.get("payroll_month")
        upload_file = request.FILES.get("file")
        if not company_id or not upload_file:
            return Response({"detail": "company and file are required"}, status=status.HTTP_400_BAD_REQUEST)
        company = Company.objects.filter(id=company_id).first()
        if not company:
            return Response({"detail": "Company not found"}, status=status.HTTP_404_NOT_FOUND)

        columns = company.attendance_template or []
        emps_qs = Employee_detail.objects.filter(company=company, is_deleted=False)
        existing_emp_ids = set()
        if payroll_month:
            existing_emp_ids = set(
                AttendanceRecord.objects.filter(
                    company=company, attendance_date=payroll_month, employee__isnull=False
                ).values_list("employee_id", flat=True)
            )
        try:
            preview = parse_attendance_excel_import(
                file_obj=upload_file,
                company=company,
                columns=columns,
                employees_qs=emps_qs,
                existing_emp_ids=existing_emp_ids,
                company_policy=_get_company_policy_dict(company),
            )
        except Exception as exc:
            return Response({"detail": f"Failed to parse Excel workbook: {exc}"}, status=status.HTTP_400_BAD_REQUEST)
        return Response(preview)

    @action(detail=False, methods=["get"], url_path="export-template")
    def export_template(self, request):
        from django.http import HttpResponse
        company_id = request.query_params.get("company")
        if not company_id:
            return Response({"detail": "company is required"}, status=status.HTTP_400_BAD_REQUEST)
        company = Company.objects.filter(id=company_id).first()
        if not company:
            return Response({"detail": "Company not found"}, status=status.HTTP_404_NOT_FOUND)

        latest_ver = (
            AttendanceTemplateVersion.objects.filter(company=company)
            .order_by("-version_number")
            .values_list("version_number", flat=True)
            .first()
            or 1
        )
        columns = company.attendance_template or []
        xlsx_buf = build_attendance_template_xlsx(company, columns, {"template_version": latest_ver})
        resp = HttpResponse(
            xlsx_buf.getvalue(),
            content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        )
        resp["Content-Disposition"] = f'attachment; filename="{company.name}_Attendance_Template_v{latest_ver}.xlsx"'
        return resp

    @action(detail=False, methods=["post"], url_path="export-sheet")
    def export_sheet(self, request):
        from django.http import HttpResponse
        company_id = request.data.get("company")
        payroll_month = request.data.get("payroll_month")
        records = request.data.get("records")
        if not company_id:
            return Response({"detail": "company is required"}, status=status.HTTP_400_BAD_REQUEST)
        company = Company.objects.filter(id=company_id).first()
        if not company:
            return Response({"detail": "Company not found"}, status=status.HTTP_404_NOT_FOUND)

        batch = AttendanceBatch.objects.filter(company=company, payroll_month=payroll_month).first() if payroll_month else None
        columns = (batch.template_snapshot if (batch and batch.template_snapshot) else None) or (company.attendance_template or [])
        if records is None and payroll_month:
            db_recs = AttendanceRecord.objects.filter(company=company, attendance_date=payroll_month).order_by("sr_no", "id")
            records = [{"values": r.values or {}} for r in db_recs]

        meta = {
            "payroll_month": payroll_month,
            "period_start": str(batch.period_start) if (batch and batch.period_start) else "",
            "period_end": str(batch.period_end) if (batch and batch.period_end) else "",
            "status": batch.status if batch else "draft",
            "template_version": batch.template_version if batch else 1,
        }
        xlsx_buf = build_attendance_sheet_xlsx(company, columns, records or [], meta)
        resp = HttpResponse(
            xlsx_buf.getvalue(),
            content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        )
        resp["Content-Disposition"] = f'attachment; filename="{company.name}_Attendance_{payroll_month or "Sheet"}.xlsx"'
        return resp


class ComplianceViewSet(viewsets.ViewSet):
    authentication_classes = [JWTAuthentication]
    permission_classes = [IsAuthenticated]

    @action(detail=False, methods=["get"], url_path="overview")
    def overview(self, request):
        import datetime as dt
        payroll_month = request.query_params.get("payroll_month") or dt.date.today().strftime("%Y-%m")
        companies = Company.objects.filter(is_active=True).order_by("name")

        company_rows = []
        total_liability_all = 0.0
        completed_returns = 0
        pending_returns = 0

        for comp in companies:
            tpl = merge_with_default_compliance_template(comp.compliance_template)
            batch = ComplianceBatch.objects.filter(company=comp, payroll_month=payroll_month, compliance_type="all").first()
            if batch and batch.summary_totals:
                totals = batch.summary_totals
                batch_status = batch.status
                needs_sync = batch.needs_sync
            else:
                computed = compute_company_compliance_for_month(comp, payroll_month)
                totals = computed.get("totals") or {}
                if not computed.get("records"):
                    batch_status = "not_generated"
                elif computed.get("validation_errors"):
                    batch_status = "validation_required"
                else:
                    batch_status = "draft"
                needs_sync = False

            pf_liab = float(totals.get("total_pf") or 0)
            esic_liab = float(totals.get("total_esic") or 0)
            pt_lwf_liab = float(totals.get("pt") or 0) + float(totals.get("total_lwf") or 0)
            total_liab = float(totals.get("total_statutory_liability") or (pf_liab + esic_liab + pt_lwf_liab))

            total_liability_all += total_liab
            if batch_status in ("filed", "paid", "ready_for_filing"):
                completed_returns += 1
            else:
                pending_returns += 1

            company_rows.append({
                "company_id": comp.id,
                "company_name": comp.name,
                "location": comp.address or comp.vendor or "",
                "pf_liability": round(pf_liab, 2),
                "esic_liability": round(esic_liab, 2),
                "pt_lwf_liability": round(pt_lwf_liab, 2),
                "total_liability": round(total_liab, 2),
                "employees_covered": int(totals.get("employees_covered") or 0),
                "status": batch_status,
                "needs_sync": needs_sync,
                "applicable_types": tpl.get("applicable_types", {}),
                "registration": tpl.get("registration", {}),
            })

        return Response({
            "payroll_month": payroll_month,
            "kpis": {
                "active_companies": companies.count(),
                "total_statutory_liability": round(total_liability_all, 2),
                "completed_returns": completed_returns,
                "pending_returns": pending_returns,
            },
            "companies": company_rows,
        })

    @action(detail=False, methods=["get"], url_path="company-detail")
    def company_detail(self, request):
        import datetime as dt
        company_id = request.query_params.get("company")
        payroll_month = request.query_params.get("payroll_month") or dt.date.today().strftime("%Y-%m")
        if not company_id:
            return Response({"detail": "company parameter is required"}, status=status.HTTP_400_BAD_REQUEST)

        company = Company.objects.filter(id=company_id).first()
        if not company:
            return Response({"detail": "Company not found"}, status=status.HTTP_404_NOT_FOUND)

        tpl = merge_with_default_compliance_template(company.compliance_template)
        batch = ComplianceBatch.objects.filter(company=company, payroll_month=payroll_month, compliance_type="all").first()
        if not batch:
            # Auto-initialize draft/computed view from authoritative wage sheet records
            computed = compute_company_compliance_for_month(company, payroll_month)
            return Response({
                "company": CompanySerializer(company).data,
                "payroll_month": payroll_month,
                "template": tpl,
                "batch": {
                    "id": None,
                    "status": "not_generated" if not computed["records"] else ("validation_required" if computed["validation_errors"] else "draft"),
                    "needs_sync": False,
                    "wagesheet_version_ref": computed["wagesheet_version_ref"],
                    "source_status": computed["source_status"],
                    "summary_totals": computed["totals"],
                    "validation_errors": computed["validation_errors"],
                    "filing_reference": "",
                    "payment_reference": "",
                    "audit_history": [],
                },
                "records": [
                    {k: v for k, v in r.items() if k != "employee"} | {"employee_id": r["employee"].id if r["employee"] else None}
                    for r in computed["records"]
                ],
            })

        att_batch = AttendanceBatch.objects.filter(company=company, payroll_month=payroll_month).first()
        return Response({
            "company": CompanySerializer(company).data,
            "payroll_month": payroll_month,
            "template": tpl,
            "batch": ComplianceBatchSerializer(batch).data | {"source_status": att_batch.status if att_batch else "not_generated"},
            "records": ComplianceRecordSerializer(batch.records.all(), many=True).data,
        })

    @action(detail=False, methods=["post"], url_path="sync")
    def sync(self, request):
        company_id = request.data.get("company")
        payroll_month = request.data.get("payroll_month")
        if not company_id or not payroll_month:
            return Response({"detail": "company and payroll_month are required"}, status=status.HTTP_400_BAD_REQUEST)
        company = Company.objects.filter(id=company_id).first()
        if not company:
            return Response({"detail": "Company not found"}, status=status.HTTP_404_NOT_FOUND)
        try:
            batch = sync_company_compliance_for_month(company, payroll_month, user=request.user)
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(ComplianceBatchSerializer(batch).data)

    @action(detail=False, methods=["post"], url_path="transition")
    def transition(self, request):
        from django.utils import timezone
        company_id = request.data.get("company")
        payroll_month = request.data.get("payroll_month")
        target_status = request.data.get("status")
        reference = str(request.data.get("reference") or "").strip()
        note = str(request.data.get("note") or "").strip()

        if not company_id or not payroll_month or not target_status:
            return Response({"detail": "company, payroll_month, and status are required"}, status=status.HTTP_400_BAD_REQUEST)

        company = Company.objects.filter(id=company_id).first()
        if not company:
            return Response({"detail": "Company not found"}, status=status.HTTP_404_NOT_FOUND)

        batch = ComplianceBatch.objects.filter(company=company, payroll_month=payroll_month, compliance_type="all").first()
        if not batch:
            batch = sync_company_compliance_for_month(company, payroll_month, user=request.user)

        if target_status == "ready_for_filing":
            if batch.needs_sync:
                return Response({"detail": "Compliance records require synchronization with the updated Wage Sheet first."}, status=status.HTTP_400_BAD_REQUEST)
            if batch.validation_errors:
                return Response({"detail": "Resolve all validation errors (missing UAN/ESIC or unapproved Wage Sheet) before marking Ready for Filing."}, status=status.HTTP_400_BAD_REQUEST)
        elif target_status == "filed":
            if not reference:
                return Response({"detail": "A filing reference (TRRN / ECR Ack / Challan No.) is required to mark as Filed."}, status=status.HTTP_400_BAD_REQUEST)
            batch.filing_reference = reference
            batch.filed_at = timezone.now()
        elif target_status == "paid":
            if not reference:
                return Response({"detail": "A payment reference (UTR / Bank Challan No.) is required to mark as Paid."}, status=status.HTTP_400_BAD_REQUEST)
            batch.payment_reference = reference
            batch.paid_at = timezone.now()
        elif target_status == "draft" and batch.status in ("filed", "paid"):
            if not note:
                return Response({"detail": "An authorization reason is required to reopen a filed/paid compliance return."}, status=status.HTTP_400_BAD_REQUEST)

        history = list(batch.audit_history or [])
        history.append({
            "action": f"status_{target_status}",
            "status": target_status,
            "user": getattr(request.user, "username", "system"),
            "timestamp": timezone.now().isoformat(),
            "note": note or reference or f"Transitioned to {target_status}",
        })
        batch.status = target_status
        batch.audit_history = history[-50:]
        batch.updated_by = request.user if request.user.is_authenticated else None
        batch.save()
        return Response(ComplianceBatchSerializer(batch).data)

    @action(detail=False, methods=["get"], url_path="export-ecr")
    def export_ecr(self, request):
        from django.http import HttpResponse
        company_id = request.query_params.get("company")
        payroll_month = request.query_params.get("payroll_month")
        if not company_id or not payroll_month:
            return Response({"detail": "company and payroll_month are required"}, status=status.HTTP_400_BAD_REQUEST)
        company = Company.objects.filter(id=company_id).first()
        if not company:
            return Response({"detail": "Company not found"}, status=status.HTTP_404_NOT_FOUND)

        batch = ComplianceBatch.objects.filter(company=company, payroll_month=payroll_month, compliance_type="all").first()
        if not batch or batch.needs_sync:
            batch = sync_company_compliance_for_month(company, payroll_month, user=request.user)

        ecr_txt = build_epfo_ecr_txt(list(batch.records.all()))
        resp = HttpResponse(ecr_txt, content_type="text/plain; charset=utf-8")
        resp["Content-Disposition"] = f'attachment; filename="{company.name}_EPFO_ECR_{payroll_month}.txt"'
        resp["Access-Control-Expose-Headers"] = "Content-Disposition"
        return resp

    @action(detail=False, methods=["get"], url_path="export-xlsx")
    def export_xlsx(self, request):
        from django.http import HttpResponse
        company_id = request.query_params.get("company")
        payroll_month = request.query_params.get("payroll_month")
        section_type = request.query_params.get("type") or "all"
        if not company_id or not payroll_month:
            return Response({"detail": "company and payroll_month are required"}, status=status.HTTP_400_BAD_REQUEST)
        company = Company.objects.filter(id=company_id).first()
        if not company:
            return Response({"detail": "Company not found"}, status=status.HTTP_404_NOT_FOUND)

        batch = ComplianceBatch.objects.filter(company=company, payroll_month=payroll_month, compliance_type="all").first()
        if not batch or batch.needs_sync:
            batch = sync_company_compliance_for_month(company, payroll_month, user=request.user)

        xlsx_buf = build_compliance_xlsx(company, list(batch.records.all()), section_type, payroll_month)
        resp = HttpResponse(
            xlsx_buf.getvalue(),
            content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        )
        resp["Content-Disposition"] = f'attachment; filename="{company.name}_{section_type.upper()}_Compliance_{payroll_month}.xlsx"'
        resp["Access-Control-Expose-Headers"] = "Content-Disposition"
        return resp


class PayrollViewSet(viewsets.ViewSet):
    authentication_classes = [JWTAuthentication]
    permission_classes = [IsAuthenticated]

    @action(detail=False, methods=["get"], url_path="overview")
    def overview(self, request):
        import datetime as dt
        payroll_month = request.query_params.get("payroll_month") or dt.date.today().strftime("%Y-%m")
        companies = Company.objects.filter(is_active=True).order_by("name")

        rows = []
        generated_count = 0
        total_approved_net = 0.0
        total_outstanding = 0.0

        for comp in companies:
            batch = PayrollBatch.objects.filter(company=comp, payroll_month=payroll_month).first()
            if batch and batch.summary_totals:
                st = batch.summary_totals
                emp_count = int(st.get("total_employees") or 0)
                app_count = int(st.get("approved_employees") or 0)
                paid_count = int(st.get("payment_confirmed") or 0)
                net_pay = float(st.get("approved_net_payable") or 0)
                confirmed = float(st.get("confirmed_paid_amount") or 0)
                outstanding = float(st.get("outstanding_payment") or 0)
                p_status = batch.status
                needs_sync = batch.needs_sync
            else:
                computed = compute_company_payroll_for_month(comp, payroll_month)
                recs = computed.get("records") or []
                emp_count = len(recs)
                app_count = 0
                paid_count = 0
                net_pay = 0.0
                confirmed = 0.0
                outstanding = 0.0
                p_status = "pending_approval" if emp_count > 0 else "not_generated"
                needs_sync = False

            if emp_count > 0:
                generated_count += 1
            total_approved_net += net_pay
            total_outstanding += outstanding

            rows.append({
                "company_id": comp.id,
                "company_name": comp.name,
                "location": comp.address or comp.vendor or "",
                "payroll_employees": emp_count,
                "approved_employees": app_count,
                "confirmed_payments": paid_count,
                "net_payable": round(net_pay, 2),
                "confirmed_paid": round(confirmed, 2),
                "outstanding_amount": round(outstanding, 2),
                "status": p_status,
                "needs_sync": needs_sync,
            })

        return Response({
            "payroll_month": payroll_month,
            "kpis": {
                "active_companies": companies.count(),
                "companies_with_payroll": generated_count,
                "approved_net_payable": round(total_approved_net, 2),
                "outstanding_payments": round(total_outstanding, 2),
            },
            "companies": rows,
        })

    @action(detail=False, methods=["get"], url_path="company-detail")
    def company_detail(self, request):
        import datetime as dt
        company_id = request.query_params.get("company")
        payroll_month = request.query_params.get("payroll_month") or dt.date.today().strftime("%Y-%m")
        if not company_id:
            return Response({"detail": "company parameter is required"}, status=status.HTTP_400_BAD_REQUEST)
        company = Company.objects.filter(id=company_id).first()
        if not company:
            return Response({"detail": "Company not found"}, status=status.HTTP_404_NOT_FOUND)

        batch = PayrollBatch.objects.filter(company=company, payroll_month=payroll_month).first()
        if not batch:
            batch = sync_company_payroll_for_month(company, payroll_month, user=request.user)

        att_batch = AttendanceBatch.objects.filter(company=company, payroll_month=payroll_month).first()
        return Response({
            "company": CompanySerializer(company).data,
            "payroll_config": merge_payroll_config(company.payroll_config),
            "payroll_month": payroll_month,
            "source_status": att_batch.status if att_batch else "not_generated",
            "batch": PayrollBatchSerializer(batch).data,
        })

    @action(detail=False, methods=["post"], url_path="sync")
    def sync(self, request):
        company_id = request.data.get("company")
        payroll_month = request.data.get("payroll_month")
        if not company_id or not payroll_month:
            return Response({"detail": "company and payroll_month are required"}, status=status.HTTP_400_BAD_REQUEST)
        company = Company.objects.filter(id=company_id).first()
        if not company:
            return Response({"detail": "Company not found"}, status=status.HTTP_404_NOT_FOUND)
        batch = sync_company_payroll_for_month(company, payroll_month, user=request.user)
        return Response(PayrollBatchSerializer(batch).data)

    @action(detail=False, methods=["post"], url_path="approve")
    def approve(self, request):
        from django.utils import timezone
        company_id = request.data.get("company")
        payroll_month = request.data.get("payroll_month")
        record_ids = request.data.get("record_ids") or []
        approve_all = bool(request.data.get("approve_all"))
        if not company_id or not payroll_month:
            return Response({"detail": "company and payroll_month are required"}, status=status.HTTP_400_BAD_REQUEST)
        company = Company.objects.filter(id=company_id).first()
        if not company:
            return Response({"detail": "Company not found"}, status=status.HTTP_404_NOT_FOUND)
        batch = PayrollBatch.objects.filter(company=company, payroll_month=payroll_month).first()
        if not batch:
            return Response({"detail": "Payroll batch not found"}, status=status.HTTP_404_NOT_FOUND)

        qs = batch.records.all()
        if not approve_all:
            qs = qs.filter(id__in=record_ids)
        now = timezone.now()
        user = request.user if request.user.is_authenticated else None
        qs.update(approval_status="approved", approved_by=user, approved_at=now)
        batch = recompute_batch_summary(batch)
        return Response(PayrollBatchSerializer(batch).data)

    @action(detail=False, methods=["post"], url_path="confirm-payment")
    def confirm_payment(self, request):
        import datetime as dt
        from decimal import Decimal
        company_id = request.data.get("company")
        payroll_month = request.data.get("payroll_month")
        record_id = request.data.get("record_id")
        record_ids = request.data.get("record_ids") or ([record_id] if record_id else [])
        target_status = request.data.get("status") or "paid"
        payment_ref = str(request.data.get("payment_reference") or "").strip()
        payment_method = str(request.data.get("payment_method") or "NEFT").strip()
        payment_date_str = request.data.get("payment_date") or dt.date.today().isoformat()
        note = str(request.data.get("note") or "").strip()
        custom_amount = request.data.get("amount")

        if not company_id or not payroll_month or not record_ids:
            return Response({"detail": "company, payroll_month, and record_id(s) are required"}, status=status.HTTP_400_BAD_REQUEST)
        if target_status in ("paid", "partially_paid") and not payment_ref:
            return Response({"detail": "Transaction reference is required to confirm payment."}, status=status.HTTP_400_BAD_REQUEST)

        batch = PayrollBatch.objects.filter(company_id=company_id, payroll_month=payroll_month).first()
        if not batch:
            return Response({"detail": "Payroll batch not found"}, status=status.HTTP_404_NOT_FOUND)

        recs = list(batch.records.filter(id__in=record_ids))
        for rec in recs:
            if rec.approval_status != "approved":
                return Response(
                    {"detail": f"Cannot process payment for '{rec.employee_name}' before payroll approval."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if rec.payment_status == "paid" and target_status == "paid":
                return Response(
                    {"detail": f"Duplicate payment blocked: '{rec.employee_name}' is already marked Paid."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        for rec in recs:
            if custom_amount is not None and len(recs) == 1:
                amt = Decimal(str(custom_amount))
                new_paid = min(rec.net_payable, Decimal(str(rec.paid_amount or 0)) + amt) if target_status == "partially_paid" else amt
            else:
                new_paid = rec.net_payable if target_status == "paid" else Decimal(str(rec.paid_amount or 0))

            if target_status == "partially_paid" and new_paid >= rec.net_payable:
                rec.payment_status = "paid"
            else:
                rec.payment_status = target_status
            rec.paid_amount = new_paid
            rec.payment_date = payment_date_str
            rec.payment_reference = payment_ref
            rec.payment_method = payment_method
            rec.payment_note = note
            rec.save()

        batch = recompute_batch_summary(batch)
        return Response(PayrollBatchSerializer(batch).data)

    @action(detail=False, methods=["get"], url_path="export-bank")
    def export_bank(self, request):
        from django.http import HttpResponse
        company_id = request.query_params.get("company")
        payroll_month = request.query_params.get("payroll_month")
        if not company_id or not payroll_month:
            return Response({"detail": "company and payroll_month are required"}, status=status.HTTP_400_BAD_REQUEST)
        company = Company.objects.filter(id=company_id).first()
        if not company:
            return Response({"detail": "Company not found"}, status=status.HTTP_404_NOT_FOUND)
        batch = PayrollBatch.objects.filter(company=company, payroll_month=payroll_month).first()
        if not batch:
            return Response({"detail": "Payroll batch not found"}, status=status.HTTP_404_NOT_FOUND)

        cfg = merge_payroll_config(company.payroll_config)
        recs = list(batch.records.filter(approval_status="approved").exclude(payment_status="paid"))
        if cfg.get("require_approval_before_export") and not recs:
            return Response({"detail": "No approved unpaid payroll records available for bank export."}, status=status.HTTP_400_BAD_REQUEST)

        if cfg.get("require_bank_details"):
            invalid_recs = [r.employee_code or r.employee_name for r in recs if r.has_bank_issue]
            if invalid_recs:
                return Response(
                    {"detail": f"Missing bank details (Bank/Account/IFSC) for: {', '.join(invalid_recs[:5])}"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        xlsx_buf = build_bank_export_xlsx(company, recs, payroll_month)
        resp = HttpResponse(
            xlsx_buf.getvalue(),
            content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        )
        resp["Content-Disposition"] = f'attachment; filename="{company.name}_Bank_NEFT_{payroll_month}.xlsx"'
        resp["Access-Control-Expose-Headers"] = "Content-Disposition"
        return resp

    @action(detail=False, methods=["get"], url_path="export-payroll")
    def export_payroll(self, request):
        from django.http import HttpResponse
        company_id = request.query_params.get("company")
        payroll_month = request.query_params.get("payroll_month")
        if not company_id or not payroll_month:
            return Response({"detail": "company and payroll_month are required"}, status=status.HTTP_400_BAD_REQUEST)
        company = Company.objects.filter(id=company_id).first()
        if not company:
            return Response({"detail": "Company not found"}, status=status.HTTP_404_NOT_FOUND)
        batch = PayrollBatch.objects.filter(company=company, payroll_month=payroll_month).first()
        if not batch:
            return Response({"detail": "Payroll batch not found"}, status=status.HTTP_404_NOT_FOUND)

        xlsx_buf = build_payroll_export_xlsx(company, list(batch.records.all()), payroll_month)
        resp = HttpResponse(
            xlsx_buf.getvalue(),
            content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        )
        resp["Content-Disposition"] = f'attachment; filename="{company.name}_Payroll_{payroll_month}.xlsx"'
        resp["Access-Control-Expose-Headers"] = "Content-Disposition"
        return resp