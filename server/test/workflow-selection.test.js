import test from 'node:test';
import assert from 'node:assert/strict';
import {
    listBlueprintsForDepartment,
    listDepartmentsForIndustry,
    resolveWorkflowSelection,
    WorkflowCatalogError,
    WorkflowSelectionError
} from '../services/workflow-selection.service.js';

const industryId = '11111111-1111-4111-8111-111111111111';
const departmentId = '22222222-2222-4222-8222-222222222222';
const blueprintId = '33333333-3333-4333-8333-333333333333';

const createPrismaMock = ({ linked = true, templateDepartmentId = departmentId } = {}) => ({
    sector: {
        findUnique: async ({ where }) => where.id === industryId ? { id: industryId, name: 'Industry 1' } : null
    },
    department: {
        findUnique: async ({ where }) => where.id === departmentId ? { id: departmentId, name: 'Department 1' } : null
    },
    template: {
        findUnique: async ({ where }) => where.id === blueprintId
            ? { id: blueprintId, departmentId: templateDepartmentId, title: 'Blueprint 1' }
            : null,
        findMany: async ({ where }) => where.departmentId === departmentId
            ? [{ id: blueprintId, title: 'Blueprint 1' }]
            : []
    },
    sectorDepartment: {
        findUnique: async ({ where }) => {
            const relation = where.sectorId_departmentId;
            return linked && relation.sectorId === industryId && relation.departmentId === departmentId
                ? { sectorId: relation.sectorId, departmentId: relation.departmentId }
                : null;
        },
        findMany: async ({ where }) => where.sectorId === industryId
            ? [{ department: { id: departmentId, name: 'Department 1' } }]
            : []
    }
});

test('resolves a blueprint only when all selected IDs match the hierarchy', async () => {
    const selection = await resolveWorkflowSelection(createPrismaMock(), {
        industryId,
        departmentId,
        templateId: blueprintId
    });

    assert.equal(selection.industry.id, industryId);
    assert.equal(selection.department.id, departmentId);
    assert.equal(selection.template.id, blueprintId);
});

test('rejects a department that is not associated with the selected industry', async () => {
    await assert.rejects(
        resolveWorkflowSelection(createPrismaMock({ linked: false }), {
            industryId,
            departmentId,
            templateId: blueprintId
        }),
        (error) => error instanceof WorkflowSelectionError && error.code === 'DEPARTMENT_NOT_IN_INDUSTRY'
    );
});

test('rejects a blueprint owned by a different department', async () => {
    await assert.rejects(
        resolveWorkflowSelection(createPrismaMock({ templateDepartmentId: '44444444-4444-4444-8444-444444444444' }), {
            industryId,
            departmentId,
            templateId: blueprintId
        }),
        (error) => error instanceof WorkflowSelectionError && error.code === 'BLUEPRINT_NOT_IN_DEPARTMENT'
    );
});

test('requires all hierarchy IDs before generation', async () => {
    await assert.rejects(
        resolveWorkflowSelection(createPrismaMock(), {
            industryId,
            departmentId: '',
            templateId: blueprintId
        }),
        (error) => error instanceof WorkflowSelectionError && error.code === 'WORKFLOW_SELECTION_REQUIRED'
    );
});

test('rejects malformed selection IDs as client input errors', async () => {
    await assert.rejects(
        resolveWorkflowSelection(createPrismaMock(), {
            industryId: 'not-an-uuid',
            departmentId,
            templateId: blueprintId
        }),
        (error) => error instanceof WorkflowSelectionError && error.statusCode === 400
    );
});

test('rejects an ID that does not resolve to a catalog record', async () => {
    await assert.rejects(
        resolveWorkflowSelection(createPrismaMock(), {
            industryId,
            departmentId,
            templateId: '55555555-5555-4555-8555-555555555555'
        }),
        (error) => error instanceof WorkflowSelectionError && error.statusCode === 404
    );
});

test('rejects malformed catalog IDs before querying Prisma', async () => {
    await assert.rejects(
        listDepartmentsForIndustry(createPrismaMock(), 'not-an-id'),
        (error) => error instanceof WorkflowCatalogError && error.statusCode === 400
    );
});

test('returns not found for an industry that does not exist', async () => {
    await assert.rejects(
        listDepartmentsForIndustry(createPrismaMock(), '55555555-5555-4555-8555-555555555555'),
        (error) => error instanceof WorkflowCatalogError && error.code === 'INDUSTRY_NOT_FOUND'
    );
});

test('returns not found for a department that does not exist', async () => {
    await assert.rejects(
        listBlueprintsForDepartment(createPrismaMock(), '55555555-5555-4555-8555-555555555555'),
        (error) => error instanceof WorkflowCatalogError && error.code === 'DEPARTMENT_NOT_FOUND'
    );
});

test('lists blueprints filtered by the selected department', async () => {
    const blueprints = await listBlueprintsForDepartment(createPrismaMock(), departmentId);
    assert.deepEqual(blueprints, [{ id: blueprintId, title: 'Blueprint 1' }]);
});

test('lists only departments related to the selected industry', async () => {
    const departments = await listDepartmentsForIndustry(createPrismaMock(), industryId);
    assert.deepEqual(departments, [{ id: departmentId, name: 'Department 1' }]);
});
