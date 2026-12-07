export class WorkflowSelectionError extends Error {
    constructor(statusCode, code, message) {
        super(message);
        this.statusCode = statusCode;
        this.code = code;
    }
}

export class WorkflowCatalogError extends Error {
    constructor(statusCode, code, message) {
        super(message);
        this.statusCode = statusCode;
        this.code = code;
    }
}

const isUuid = (value) => (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
);

export async function resolveWorkflowSelection(prisma, { industryId, departmentId, templateId }) {
    if (!industryId || !departmentId || !templateId) {
        throw new WorkflowSelectionError(
            400,
            'WORKFLOW_SELECTION_REQUIRED',
            'Select an industry, department, and blueprint before continuing.'
        );
    }

    if (![industryId, departmentId, templateId].every(isUuid)) {
        throw new WorkflowSelectionError(
            400,
            'INVALID_WORKFLOW_SELECTION_ID',
            'The selected industry, department, or blueprint ID is invalid.'
        );
    }

    const [industry, department, template] = await Promise.all([
        prisma.sector.findUnique({ where: { id: industryId } }),
        prisma.department.findUnique({ where: { id: departmentId } }),
        prisma.template.findUnique({ where: { id: templateId } })
    ]);

    if (!industry || !department || !template) {
        throw new WorkflowSelectionError(
            404,
            'WORKFLOW_SELECTION_NOT_FOUND',
            'The selected industry, department, or blueprint no longer exists.'
        );
    }

    const association = await prisma.sectorDepartment.findUnique({
        where: {
            sectorId_departmentId: { sectorId: industryId, departmentId }
        }
    });

    if (!association) {
        throw new WorkflowSelectionError(
            400,
            'DEPARTMENT_NOT_IN_INDUSTRY',
            'The selected department is not available in that industry.'
        );
    }

    if (template.departmentId !== departmentId) {
        throw new WorkflowSelectionError(
            400,
            'BLUEPRINT_NOT_IN_DEPARTMENT',
            'The selected blueprint does not belong to that department.'
        );
    }

    return { industry, department, template };
}

export async function listDepartmentsForIndustry(prisma, industryId) {
    if (!isUuid(industryId)) {
        throw new WorkflowCatalogError(400, 'INVALID_INDUSTRY_ID', 'The industry ID is invalid.');
    }

    const industry = await prisma.sector.findUnique({ where: { id: industryId } });
    if (!industry) {
        throw new WorkflowCatalogError(404, 'INDUSTRY_NOT_FOUND', 'The selected industry was not found.');
    }

    const associations = await prisma.sectorDepartment.findMany({
        where: { sectorId: industryId },
        include: { department: true }
    });
    return associations
        .map(({ department }) => department)
        .sort((left, right) => left.name.localeCompare(right.name));
}

export async function listBlueprintsForDepartment(prisma, departmentId) {
    if (!isUuid(departmentId)) {
        throw new WorkflowCatalogError(400, 'INVALID_DEPARTMENT_ID', 'The department ID is invalid.');
    }

    const department = await prisma.department.findUnique({ where: { id: departmentId } });
    if (!department) {
        throw new WorkflowCatalogError(404, 'DEPARTMENT_NOT_FOUND', 'The selected department was not found.');
    }

    return prisma.template.findMany({
        where: { departmentId },
        orderBy: { title: 'asc' },
        select: {
            id: true,
            title: true,
            key: true,
            keyPoints: true
        }
    });
}
