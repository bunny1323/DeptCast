import prisma from '../db.js';
import { listBlueprintsForDepartment, WorkflowCatalogError } from '../services/workflow-selection.service.js';

export const getDepartments = async (req, res) => {
    try {
        const departments = await prisma.department.findMany({
            orderBy: { name: 'asc' }
        });
        res.json(departments);
    } catch (err) {
        console.error('List departments failed:', err.code || err.name);
        const unavailable = /^P10\d{2}$/.test(err.code || '') || err.code === 'P2024';
        res.status(unavailable ? 503 : 500).json({
            error: unavailable ? 'The database is temporarily unavailable.' : 'Could not load departments.',
            code: unavailable ? 'DATABASE_UNAVAILABLE' : 'DEPARTMENT_LIST_FAILED'
        });
    }
};

export const getTemplatesByDepartment = async (req, res) => {
    try {
        const { deptId } = req.params;
        res.json(await listBlueprintsForDepartment(prisma, deptId));
    } catch (err) {
        if (err instanceof WorkflowCatalogError) {
            return res.status(err.statusCode).json({ error: err.message, code: err.code });
        }
        console.error('List blueprints by department failed:', err.code || err.name);
        const unavailable = /^P10\d{2}$/.test(err.code || '') || err.code === 'P2024';
        res.status(unavailable ? 503 : 500).json({
            error: unavailable ? 'The database is temporarily unavailable.' : 'Could not load blueprints for this department.',
            code: unavailable ? 'DATABASE_UNAVAILABLE' : 'BLUEPRINT_LIST_FAILED'
        });
    }
};
