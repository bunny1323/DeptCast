import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import prisma from '../db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const knowledgeBasePath = path.join(__dirname, '..', '..', 'video_platform_knowledge_base.json');

const industries = [
    'Technology / Software',
    'Banking & Finance',
    'Healthcare & Pharma',
    'Manufacturing & Engineering',
    'Retail & E-commerce',
    'Education & Training',
    'Media & Entertainment',
    'Logistics & Supply Chain',
    'Real Estate',
    'Consulting & Professional Services',
    'Government & Public Sector'
];

const departmentGroups = [
    { group: 'Corporate & General', departments: ['Human Resources', 'Finance & Accounts', 'Administration', 'Legal & Compliance', 'IT & Technology', 'Marketing', 'Sales', 'Customer Service', 'Procurement', 'Operations'] },
    { group: 'Manufacturing & Engineering', departments: ['Production', 'Quality Control', 'Engineering', 'Supply Chain', 'Maintenance', 'Research & Development', 'Health & Safety', 'Environmental'] },
    { group: 'Healthcare & Pharma', departments: ['Clinical Services', 'Nursing', 'Pharmacy', 'Laboratory', 'Radiology', 'Patient Services', 'Medical Administration', 'Infection Control'] },
    { group: 'Banking & Finance', departments: ['Retail Banking', 'Corporate Banking', 'Risk & Compliance', 'Investment', 'Treasury', 'Audit & Assurance', 'Loans & Credit', 'Insurance'] },
    { group: 'Education & Training', departments: ['Academic', 'Admissions', 'Student Affairs', 'Research', 'Curriculum Development', 'Library', 'Examination', 'Alumni Relations'] },
    { group: 'Retail & E-commerce', departments: ['Merchandising', 'Inventory & Warehouse', 'Store Operations', 'E-commerce', 'Visual Merchandising', 'Customer Experience'] },
    { group: 'Media & Entertainment', departments: ['Content Creation', 'Production', 'Broadcast', 'Digital Media', 'Public Relations', 'Creative Design', 'Distribution'] },
    { group: 'Logistics & Supply Chain', departments: ['Transport', 'Warehousing', 'Fleet Management', 'Last-Mile Delivery', 'Import & Export', 'Customs & Compliance'] },
    { group: 'Government & Public Sector', departments: ['Policy & Planning', 'Public Works', 'Revenue', 'Social Welfare', 'Law Enforcement', 'Public Relations'] },
    { group: 'Real Estate', departments: ['Property Management', 'Sales & Leasing', 'Construction', 'Facilities Management', 'Legal & Documentation'] }
];

const industryGroups = {
    'Technology / Software': ['Corporate & General'],
    'Banking & Finance': ['Banking & Finance', 'Corporate & General'],
    'Healthcare & Pharma': ['Healthcare & Pharma', 'Corporate & General'],
    'Manufacturing & Engineering': ['Manufacturing & Engineering', 'Corporate & General'],
    'Retail & E-commerce': ['Retail & E-commerce', 'Corporate & General'],
    'Education & Training': ['Education & Training', 'Corporate & General'],
    'Media & Entertainment': ['Media & Entertainment', 'Corporate & General'],
    'Logistics & Supply Chain': ['Logistics & Supply Chain', 'Corporate & General'],
    'Real Estate': ['Real Estate', 'Corporate & General'],
    'Consulting & Professional Services': ['Corporate & General'],
    'Government & Public Sector': ['Government & Public Sector', 'Corporate & General']
};

const knowledgeBaseDepartments = {
    hr: 'Human Resources',
    'it-support': 'IT & Technology',
    operations: 'Operations',
    marketing: 'Marketing',
    admin: 'Administration',
    finance: 'Finance & Accounts',
    quality: 'Quality Control',
    generic: 'General Communications'
};

const legacyDepartmentAliases = {
    'Human Resources': { keys: ['hr'], names: [] },
    'IT & Technology': { keys: ['it-support'], names: ['IT Support'] },
    'Finance & Accounts': { keys: ['finance'], names: ['Finance'] },
    Administration: { keys: ['admin'], names: ['Admin'] },
    'Quality Control': { keys: ['quality'], names: ['Quality'] },
    'General Communications': { keys: ['generic'], names: [] }
};

const slugify = (value) => value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

async function seedWorkflowData() {
    const knowledgeBase = JSON.parse(fs.readFileSync(knowledgeBasePath, 'utf8'));
    const catalogTemplates = knowledgeBase.content_templates || {};
    const sourceTemplateCount = Object.values(catalogTemplates)
        .reduce((count, templates) => count + Object.keys(templates).length, 0);
    const beforeCounts = await Promise.all([
        prisma.sector.count(),
        prisma.department.count(),
        prisma.sectorDepartment.count(),
        prisma.template.count()
    ]);

    const sectorsByName = new Map();
    for (const name of industries) {
        const key = slugify(name);
        const sector = await prisma.sector.upsert({
            where: { key },
            update: { name },
            create: { key, name }
        });
        sectorsByName.set(name, sector);
    }

    const allDepartmentNames = new Set(
        departmentGroups.flatMap(({ departments }) => departments)
    );
    allDepartmentNames.add('General Communications');
    const existingDepartments = await prisma.department.findMany();
    const departmentsByName = new Map();

    for (const name of allDepartmentNames) {
        const key = slugify(name);
        const aliases = legacyDepartmentAliases[name] || { keys: [], names: [] };
        const legacyKeys = [...new Set([key, ...aliases.keys])];
        const legacyNames = [name, ...aliases.names];
        const matches = existingDepartments.filter((item) =>
            legacyKeys.includes(item.key) || legacyNames.includes(item.name)
        );
        const uniqueMatches = [...new Map(matches.map((item) => [item.id, item])).values()];
        if (uniqueMatches.length > 1) {
            throw new Error(`Ambiguous existing department records match "${name}". Resolve duplicate department records before seeding.`);
        }

        const data = {
            key,
            name,
            description: `${name} internal communications and training blueprints.`
        };
        const existing = uniqueMatches[0];
        const keyOwner = existingDepartments.find((item) => item.key === key);
        if (keyOwner && (!existing || keyOwner.id !== existing.id)) {
            throw new Error(`Department key "${key}" is already assigned to another record.`);
        }

        const department = existing
            ? await prisma.department.update({ where: { id: existing.id }, data })
            : await prisma.department.create({ data });
        departmentsByName.set(name, department);
    }

    const links = [];
    for (const { group, departments } of departmentGroups) {
        for (const departmentName of departments) {
            for (const [industryName, groups] of Object.entries(industryGroups)) {
                if (!groups.includes(group)) continue;
                links.push({
                    sectorId: sectorsByName.get(industryName).id,
                    departmentId: departmentsByName.get(departmentName).id
                });
            }
        }
    }
    await prisma.sectorDepartment.createMany({ data: links, skipDuplicates: true });

    const existingTemplates = await prisma.template.findMany({
        select: { id: true, departmentId: true, key: true, title: true }
    });
    const templateUpdates = [];
    const templateCreates = [];
    const matchedTemplateIds = new Set();
    let genericTemplateCount = 0;

    for (const [sourceDepartmentKey, sourceTemplates] of Object.entries(catalogTemplates)) {
        const departmentName = knowledgeBaseDepartments[sourceDepartmentKey];
        const department = departmentsByName.get(departmentName);
        if (!department) {
            throw new Error(`No verified department mapping exists for template category "${sourceDepartmentKey}".`);
        }

        const sourceEntries = Object.entries(sourceTemplates);
        const normalizedKeyCounts = new Map();
        for (const [sourceKey] of sourceEntries) {
            const normalizedKey = slugify(sourceKey);
            normalizedKeyCounts.set(normalizedKey, (normalizedKeyCounts.get(normalizedKey) || 0) + 1);
        }
        const usedKeys = new Set();
        for (const [sourceKey, sourceTemplate] of sourceEntries) {
            const normalizedKey = slugify(sourceKey);
            const key = normalizedKeyCounts.get(normalizedKey) > 1 ? sourceKey : normalizedKey;
            if (!key || usedKeys.has(key)) {
                throw new Error(`Template category "${sourceDepartmentKey}" contains an empty or duplicate source key.`);
            }
            usedKeys.add(key);
            if (
                typeof sourceTemplate.prompt !== 'string' || !sourceTemplate.prompt.trim() ||
                !Array.isArray(sourceTemplate.key_points)
            ) {
                throw new Error(`Template "${sourceKey}" in category "${sourceDepartmentKey}" is missing its prompt or key points.`);
            }

            const formattedLegacyTitle = sourceKey
                .split('-')
                .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
                .join(' ');
            let matches = existingTemplates.filter((item) =>
                item.departmentId === department.id && [key, sourceKey].includes(item.key)
            );
            if (!matches.length) {
                matches = existingTemplates.filter((item) =>
                    item.departmentId === department.id &&
                    [sourceKey, formattedLegacyTitle].includes(item.title)
                );
            }
            if (matches.length > 1) {
                throw new Error(`Multiple existing blueprint records match "${sourceKey}" in "${departmentName}". Resolve duplicates before seeding.`);
            }
            if (matches.length && matchedTemplateIds.has(matches[0].id)) {
                throw new Error(`An existing blueprint record ambiguously matches multiple source definitions in "${departmentName}". Resolve the mapping before seeding.`);
            }

            const data = {
                key,
                title: sourceKey,
                systemPrompt: sourceTemplate.prompt,
                keyPoints: JSON.stringify(sourceTemplate.key_points)
            };
            if (matches.length) {
                matchedTemplateIds.add(matches[0].id);
                templateUpdates.push({ id: matches[0].id, data });
            } else {
                templateCreates.push({ ...data, departmentId: department.id });
            }
            if (sourceDepartmentKey === 'generic') genericTemplateCount += 1;
        }
    }

    for (let index = 0; index < templateUpdates.length; index += 25) {
        const chunk = templateUpdates.slice(index, index + 25);
        await Promise.all(chunk.map(({ id, data }) => prisma.template.update({ where: { id }, data })));
    }
    if (templateCreates.length) {
        await prisma.template.createMany({ data: templateCreates });
    }

    const [industryCount, departmentCount, associationCount, blueprintCount] = await Promise.all([
        prisma.sector.count(),
        prisma.department.count(),
        prisma.sectorDepartment.count(),
        prisma.template.count()
    ]);
    const [templateRecords, departmentRecords, industryDepartmentRows] = await Promise.all([
        prisma.template.findMany({ select: { departmentId: true, key: true } }),
        prisma.department.findMany({ select: { id: true, name: true } }),
        prisma.sectorDepartment.findMany({
            include: { department: { select: { id: true, name: true } } }
        })
    ]);
    const duplicateTemplateKeys = new Set();
    const seenTemplateKeys = new Set();
    const blueprintCounts = new Map();
    for (const template of templateRecords) {
        const compoundKey = `${template.departmentId}:${template.key}`;
        if (seenTemplateKeys.has(compoundKey)) duplicateTemplateKeys.add(compoundKey);
        seenTemplateKeys.add(compoundKey);
        blueprintCounts.set(template.departmentId, (blueprintCounts.get(template.departmentId) || 0) + 1);
    }
    if (duplicateTemplateKeys.size) {
        throw new Error(`Found ${duplicateTemplateKeys.size} duplicate department/blueprint keys. Resolve duplicates before seeding.`);
    }

    const linkedDepartmentIds = new Set(industryDepartmentRows.map(({ departmentId }) => departmentId));
    const linkedDepartments = new Map(
        industryDepartmentRows.map(({ department }) => [department.id, department])
    );
    const blueprintsByDepartment = departmentRecords.map((department) => ({
        department: department.name,
        blueprints: blueprintCounts.get(department.id) || 0,
        linkedToIndustry: linkedDepartmentIds.has(department.id)
    }));

    if (templateUpdates.length + templateCreates.length !== sourceTemplateCount) {
        throw new Error(`Processed ${templateUpdates.length + templateCreates.length} blueprints, but the source defines ${sourceTemplateCount}.`);
    }

    console.log(JSON.stringify({
        operation: 'seed.industry-department-blueprint',
        result: 'complete',
        countsBeforeSeed: {
            industries: beforeCounts[0],
            departments: beforeCounts[1],
            industryDepartmentAssociations: beforeCounts[2],
            blueprints: beforeCounts[3]
        },
        sourceTemplateDefinitions: sourceTemplateCount,
        industriesAfterSeed: industryCount,
        departmentsAfterSeed: departmentCount,
        industryDepartmentAssociationsAfterSeed: associationCount,
        blueprintsAfterSeed: blueprintCount,
        genericBlueprintsFromUnmappedIndustryCategory: genericTemplateCount,
        blueprintsByDepartment,
        industryDepartmentsWithoutBlueprints: [...linkedDepartments.values()]
            .filter(({ id }) => !blueprintCounts.has(id))
            .map(({ name }) => name),
        blueprintsWithoutIndustryMapping: departmentRecords
            .filter(({ id }) => !linkedDepartmentIds.has(id) && blueprintCounts.has(id))
            .map(({ id, name }) => ({
                department: name,
                blueprints: blueprintCounts.get(id)
            }))
    }));
}

seedWorkflowData()
    .catch((error) => {
        const message = String(error.message || 'Seed operation failed')
            .replace(/postgres(?:ql)?:\/\/\S+/gi, '[redacted database URL]');
        console.error(JSON.stringify({
            operation: 'seed.industry-department-blueprint',
            result: 'failed',
            errorType: error.name,
            errorCode: error.code || null,
            error: message
        }));
        process.exitCode = 1;
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
