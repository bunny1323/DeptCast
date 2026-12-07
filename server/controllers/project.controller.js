import prisma from '../db.js';
import { resolveWorkflowSelection, WorkflowSelectionError } from '../services/workflow-selection.service.js';

const isProduction = () => (
    process.env.NODE_ENV === 'production' || process.env.RENDER === 'true'
);

const getAutoGenUrl = () => {
    const url = process.env.AUTOGEN_URL || (isProduction() ? '' : 'http://localhost:8000');
    return url.replace(/\/$/, '');
};

const isAutoGenSecretMissing = () => (
    isProduction() && !process.env.AUTOGEN_SECRET
);

const isDatabaseUnavailable = (error) => (
    /^P10\d{2}$/.test(error.code || '') || error.code === 'P2024'
);

const selectionErrorResponse = (res, error) => {
    if (!(error instanceof WorkflowSelectionError)) return false;
    res.status(error.statusCode).json({ error: error.message, code: error.code });
    return true;
};

export const generateBlueprint = async (req, res) => {
    try {
        const { industryId, departmentId, templateId, style, dimension, additionalPrompt } = req.body;
        const selection = await resolveWorkflowSelection(prisma, { industryId, departmentId, templateId });
        const autogenUrl = getAutoGenUrl();
        if (!autogenUrl) {
            return res.status(503).json({
                error: 'AI generation is not configured. Please contact your administrator.',
                code: 'AUTOGEN_NOT_CONFIGURED'
            });
        }
        if (isAutoGenSecretMissing()) {
            return res.status(503).json({
                error: 'AI service authentication is not configured. Please contact your administrator.',
                code: 'AUTOGEN_AUTH_NOT_CONFIGURED'
            });
        }

        const template = `Template Title: ${selection.template.title}\nTemplate Rules: ${selection.template.systemPrompt}\nKey Points: ${selection.template.keyPoints}`;
        const response = await fetch(`${autogenUrl}/generate-blueprint-text`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-API-Secret': process.env.AUTOGEN_SECRET || '',
                'X-DeptCast-Job-Owner': req.org.id || req.org._id
            },
            body: JSON.stringify({
                prompt: additionalPrompt || 'Create a communication blueprint based on the selected template.',
                department: selection.department.name,
                style: style || 'Cinematic',
                template,
                dimension: dimension || '16:9'
            }),
            signal: AbortSignal.timeout(60000)
        });

        if (!response.ok) {
            const statusCode = [402, 429, 503].includes(response.status) ? response.status : 502;
            return res.status(statusCode).json({
                error: response.status === 403
                    ? 'AI service authentication failed. Please contact your administrator.'
                    : response.status === 503
                        ? 'AI service is temporarily unavailable. Please try again shortly.'
                        : 'AI blueprint generation could not be started. Please try again.',
                code: response.status === 403
                    ? 'AUTOGEN_AUTH_FAILED'
                    : response.status === 503
                        ? 'AUTOGEN_UNAVAILABLE'
                        : 'AUTOGEN_REQUEST_FAILED'
            });
        }

        const result = await response.json();
        if (typeof result.job_id !== 'string' || !result.job_id) {
            return res.status(502).json({
                error: 'AI service returned an invalid blueprint job.',
                code: 'AUTOGEN_INVALID_RESPONSE'
            });
        }

        res.json({
            status: 'queued',
            jobId: result.job_id,
            industryId: selection.industry.id,
            departmentId: selection.department.id,
            templateId: selection.template.id
        });
    } catch (error) {
        if (selectionErrorResponse(res, error)) return;
        if (isDatabaseUnavailable(error)) {
            console.error('Generate Blueprint database request failed:', error.code);
            return res.status(503).json({
                error: 'The database is temporarily unavailable. Please try again.',
                code: 'DATABASE_UNAVAILABLE'
            });
        }
        const timedOut = error.name === 'TimeoutError' || error.name === 'AbortError';
        console.error('Generate Blueprint Error:', error.name, error.code || '');
        res.status(timedOut ? 504 : 502).json({
            error: timedOut
                ? 'AI blueprint generation timed out. Please try again.'
                : 'AI service is unavailable. Please try again shortly.',
            code: timedOut ? 'AUTOGEN_TIMEOUT' : 'AUTOGEN_UNAVAILABLE'
        });
    }
};

export const checkBlueprintStatus = async (req, res) => {
    try {
        const autogenUrl = getAutoGenUrl();
        if (!autogenUrl) {
            return res.status(503).json({
                error: 'AI generation is not configured. Please contact your administrator.',
                code: 'AUTOGEN_NOT_CONFIGURED'
            });
        }
        if (isAutoGenSecretMissing()) {
            return res.status(503).json({
                error: 'AI service authentication is not configured. Please contact your administrator.',
                code: 'AUTOGEN_AUTH_NOT_CONFIGURED'
            });
        }

        const response = await fetch(`${autogenUrl}/jobs/${encodeURIComponent(req.params.jobId)}`, {
            method: 'GET',
            headers: {
                'X-API-Secret': process.env.AUTOGEN_SECRET || '',
                'X-DeptCast-Job-Owner': req.org.id || req.org._id
            },
            signal: AbortSignal.timeout(30000)
        });
        if (!response.ok) {
            const statusCode = response.status === 404 || response.status === 503 ? response.status : 502;
            return res.status(statusCode).json({
                error: response.status === 404
                    ? 'Blueprint generation job was not found. Please restart generation.'
                    : response.status === 503
                        ? 'AI service is temporarily unavailable. Please try again shortly.'
                        : 'Could not retrieve blueprint generation status.',
                code: response.status === 404 ? 'AUTOGEN_JOB_NOT_FOUND' : 'AUTOGEN_STATUS_FAILED'
            });
        }

        const status = await response.json();
        if (
            !status ||
            !['queued', 'processing', 'completed', 'failed'].includes(status.status) ||
            (status.status === 'completed' && (typeof status.result !== 'string' || !status.result.trim()))
        ) {
            return res.status(502).json({
                error: 'AI service returned an invalid blueprint job status.',
                code: 'AUTOGEN_INVALID_STATUS'
            });
        }
        res.json(status);
    } catch (error) {
        const timedOut = error.name === 'TimeoutError' || error.name === 'AbortError';
        console.error('Check Blueprint Status Error:', error.name, error.code || '');
        res.status(timedOut ? 504 : 502).json({
            error: timedOut ? 'Checking blueprint status timed out.' : 'AI service is unavailable.',
            code: timedOut ? 'AUTOGEN_TIMEOUT' : 'AUTOGEN_UNAVAILABLE'
        });
    }
};

export const createProject = async (req, res) => {
    try {
        const {
            industryId, departmentId, templateId, additionalPrompt,
            style, dimension, targetDuration
        } = req.body;
        const selection = await resolveWorkflowSelection(prisma, { industryId, departmentId, templateId });
        if (typeof additionalPrompt !== 'string' || !additionalPrompt.trim()) {
            return res.status(400).json({
                error: 'A generated blueprint is required before creating a project.',
                code: 'BLUEPRINT_CONTENT_REQUIRED'
            });
        }

        const duration = Number(targetDuration || 8);
        if (!Number.isInteger(duration) || duration <= 0) {
            return res.status(400).json({
                error: 'Video duration must be a positive whole number.',
                code: 'INVALID_VIDEO_DURATION'
            });
        }

        const autogenUrl = getAutoGenUrl();
        if (!autogenUrl) {
            return res.status(503).json({
                error: 'AI generation is not configured. Please contact your administrator.',
                code: 'AUTOGEN_NOT_CONFIGURED'
            });
        }
        if (isAutoGenSecretMissing()) {
            return res.status(503).json({
                error: 'AI service authentication is not configured. Please contact your administrator.',
                code: 'AUTOGEN_AUTH_NOT_CONFIGURED'
            });
        }

        const template = `Template Title: ${selection.template.title}\nTemplate Rules: ${selection.template.systemPrompt}\nKey Points: ${selection.template.keyPoints}`;
        const response = await fetch(`${autogenUrl}/generate-script`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-API-Secret': process.env.AUTOGEN_SECRET || ''
            },
            body: JSON.stringify({
                prompt: additionalPrompt,
                department: selection.department.name,
                style: style || 'Cinematic',
                template,
                dimension: dimension || '16:9',
                targetDuration: duration
            }),
            signal: AbortSignal.timeout(300000)
        });

        if (!response.ok) {
            const statusCode = [402, 429, 503].includes(response.status) ? response.status : 502;
            return res.status(statusCode).json({
                error: response.status === 402 || response.status === 429
                    ? 'AI generation quota is unavailable. Please check the configured AI service.'
                    : response.status === 503
                        ? 'AI service is temporarily unavailable. Please try again shortly.'
                        : 'AI script generation failed. No project was created.',
                code: response.status === 402 || response.status === 429
                    ? 'CREDITS_EXHAUSTED'
                    : response.status === 503
                        ? 'AUTOGEN_UNAVAILABLE'
                        : 'AUTOGEN_SCRIPT_FAILED'
            });
        }

        const result = await response.json();
        if (
            typeof result.storyline !== 'string' || !result.storyline.trim() ||
            typeof result.image_prompt !== 'string' || !result.image_prompt.trim() ||
            !Array.isArray(result.scenes) || result.scenes.length === 0 ||
            result.scenes.some(scene =>
                !scene ||
                typeof scene.description !== 'string' || !scene.description.trim() ||
                typeof scene.prompt !== 'string' || !scene.prompt.trim()
            )
        ) {
            return res.status(502).json({
                error: 'AI service returned an incomplete video plan. No project was created.',
                code: 'AUTOGEN_INVALID_SCRIPT'
            });
        }

        const project = await prisma.project.create({
            data: {
                userId: req.user.id || req.user._id,
                organizationId: req.org.id || req.org._id,
                intent: additionalPrompt,
                domain: selection.department.name,
                style: style || 'Cinematic',
                templateId: selection.template.id,
                dimension: dimension || '16:9',
                targetDuration: duration,
                status: 'draft',
                storyline: result.storyline,
                imagePrompt: result.image_prompt,
                scenes: {
                    create: result.scenes.map((scene, index) => ({
                        sceneNumber: Number.isInteger(scene.sceneNumber) ? scene.sceneNumber : index + 1,
                        description: scene.description,
                        prompt: scene.prompt,
                        status: 'pending'
                    }))
                }
            },
            include: { scenes: true }
        });

        const { scenes, ...projectDetails } = project;
        res.status(201).json({
            project: { ...projectDetails, _id: project.id },
            scenes: scenes.map(scene => ({ ...scene, _id: scene.id }))
        });
    } catch (error) {
        if (selectionErrorResponse(res, error)) return;
        if (isDatabaseUnavailable(error)) {
            console.error('Create Project database request failed:', error.code);
            return res.status(503).json({
                error: 'The database is temporarily unavailable. No project was created.',
                code: 'DATABASE_UNAVAILABLE'
            });
        }
        const timedOut = error.name === 'TimeoutError' || error.name === 'AbortError';
        console.error('Create Project Error:', error.name, error.code || '');
        res.status(timedOut ? 504 : 500).json({
            error: timedOut
                ? 'AI script generation timed out. No project was created.'
                : 'Failed to create a project from the selected blueprint.',
            code: timedOut ? 'AUTOGEN_TIMEOUT' : 'PROJECT_CREATION_FAILED'
        });
    }
};

export const getProjects = async (req, res) => {
    try {
        const projects = await prisma.project.findMany({
            where: { organizationId: req.org.id || req.org._id },
            orderBy: { createdAt: 'desc' }
        });
        res.json(projects.map(project => ({ ...project, _id: project.id })));
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

export const getProjectDetails = async (req, res) => {
    try {
        const project = await prisma.project.findFirst({
            where: {
                id: req.params.id,
                organizationId: req.org.id || req.org._id
            }
        });

        if (!project) return res.status(404).json({ error: 'Project not found in this organization' });

        const scenes = await prisma.scene.findMany({
            where: { projectId: project.id },
            orderBy: { sceneNumber: 'asc' }
        });

        res.json({
            project: { ...project, _id: project.id },
            scenes: scenes.map(scene => ({ ...scene, _id: scene.id }))
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};
