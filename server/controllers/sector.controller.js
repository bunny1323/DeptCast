import prisma from '../db.js';
import { listDepartmentsForIndustry, WorkflowCatalogError } from '../services/workflow-selection.service.js';

export const getSectors = async (req, res) => {
  try {
    const sectors = await prisma.sector.findMany({
      orderBy: { name: 'asc' }
    });
    res.json(sectors);
  } catch (error) {
    console.error('List industries failed:', error.code || error.name);
    const unavailable = /^P10\d{2}$/.test(error.code || '') || error.code === 'P2024';
    res.status(unavailable ? 503 : 500).json({
      error: unavailable ? 'The database is temporarily unavailable.' : 'Could not load industries.',
      code: unavailable ? 'DATABASE_UNAVAILABLE' : 'INDUSTRY_LIST_FAILED'
    });
  }
};

export const getDepartmentsBySector = async (req, res) => {
  try {
    const { sectorId } = req.params;
    res.json(await listDepartmentsForIndustry(prisma, sectorId));
  } catch (error) {
    if (error instanceof WorkflowCatalogError) {
      return res.status(error.statusCode).json({ error: error.message, code: error.code });
    }
    console.error('List departments by industry failed:', error.code || error.name);
    const unavailable = /^P10\d{2}$/.test(error.code || '') || error.code === 'P2024';
    res.status(unavailable ? 503 : 500).json({
      error: unavailable ? 'The database is temporarily unavailable.' : 'Could not load departments for this industry.',
      code: unavailable ? 'DATABASE_UNAVAILABLE' : 'DEPARTMENT_LIST_FAILED'
    });
  }
};
