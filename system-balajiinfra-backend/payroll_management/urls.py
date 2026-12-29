from rest_framework.routers import DefaultRouter
from .views import (
    EmployeeDetailViewSet,
    CompanyViewSet,
    WageSheetViewSet,
    AttendanceRecordViewSet,
    CompanySalaryCategoryViewSet,
    CompanySalaryComponentViewSet,
    CompanyStatutoryRuleViewSet,
    CompanyStatutoryConfigVersionViewSet,
    EmployeeSalaryStructureViewSet,
    AttendanceBatchViewSet,
    ComplianceViewSet,
    PayrollViewSet,
)
from .dashboard_views import DashboardAnalyticsViewSet

router = DefaultRouter()
router.register(r'employee-details', EmployeeDetailViewSet, basename='employee-detail')
router.register(r'companies', CompanyViewSet, basename='company')
router.register(r'wage-sheets', WageSheetViewSet, basename='wage-sheet')
router.register(r'attendance-records', AttendanceRecordViewSet, basename='attendance-record')
router.register(r'salary-categories', CompanySalaryCategoryViewSet, basename='salary-category')
router.register(r'salary-components', CompanySalaryComponentViewSet, basename='salary-component')
router.register(r'statutory-rules', CompanyStatutoryRuleViewSet, basename='statutory-rule')
router.register(r'statutory-versions', CompanyStatutoryConfigVersionViewSet, basename='statutory-version')
router.register(r'employee-salary-structures', EmployeeSalaryStructureViewSet, basename='employee-salary-structure')
router.register(r'attendance-batches', AttendanceBatchViewSet, basename='attendance-batch')
router.register(r'compliances', ComplianceViewSet, basename='compliance')
router.register(r'payrolls', PayrollViewSet, basename='payroll')
router.register(r'dashboard', DashboardAnalyticsViewSet, basename='dashboard-analytics')

urlpatterns = [
    
]

urlpatterns += router.urls