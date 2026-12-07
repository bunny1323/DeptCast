import React, { useState, useEffect, useRef } from 'react';
import { useLocation } from 'wouter';
import { motion, AnimatePresence } from 'framer-motion';
import { 
    X, Sparkles, Video, CheckCircle2, ArrowRight, Loader2,
    Building2, Monitor, Tablet, Smartphone, UserCheck, Layout, Clock, FileText,
    Eye, Edit3
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { cn } from '../../lib/utils';
import { Button } from '../ui/Button';
import {
    createProject,
    generateBlueprint,
    generateReferenceImage,
    generateVideo,
    checkBlueprintStatus,
    getDepartmentsBySector,
    getMediaUrl,
    getSectors,
    getTemplatesByDepartment
} from '../../services/api';
import { DimensionSelector } from './DimensionSelector';

const getBlueprintDescription = (keyPoints) => {
    try {
        const points = JSON.parse(keyPoints);
        return Array.isArray(points) ? points.slice(0, 2).join(' · ') : '';
    } catch {
        return '';
    }
};

export const ProductionModal = ({ isOpen, onClose, selectedDepartment }) => {
    const [step, setStep] = useState(1);
    const [loading, setLoading] = useState(false);
    const [, setLocation] = useLocation();
    const [industries, setIndustries] = useState([]);
    const [industryId, setIndustryId] = useState('');
    const [departments, setDepartments] = useState([]);
    const [departmentId, setDepartmentId] = useState('');
    const [templates, setTemplates] = useState([]);
    const [loadingIndustries, setLoadingIndustries] = useState(false);
    const [loadingDepartments, setLoadingDepartments] = useState(false);
    const [loadingTemplates, setLoadingTemplates] = useState(false);
    const [workflowError, setWorkflowError] = useState('');
    const [imageGenerationFailed, setImageGenerationFailed] = useState(false);
    const initialDepartmentId = useRef(null);

    // Store configuration
    const [config, setConfig] = useState({
        template: null, // This is the Blueprint in UI
        dimension: '16:9',
        style: 'Hyper Realistic',
        duration: 8,
        customPrompt: ''
    });
    
    const [aiResult, setAiResult] = useState('');
    const [isEditingTemplate, setIsEditingTemplate] = useState(false);

    // Load the industry catalog whenever the generator opens.
    useEffect(() => {
        if (isOpen) {
            setStep(1);
            setLoading(false);
            setIndustries([]);
            setIndustryId('');
            setDepartments([]);
            setDepartmentId('');
            setTemplates([]);
            setWorkflowError('');
            setImageGenerationFailed(false);
            setDraftProjectId(null);
            setDraftImageUrl(null);
            initialDepartmentId.current = selectedDepartment?.id || null;
            setConfig({
                template: null,
                customPrompt: '',
                dimension: '16:9',
                style: 'Hyper Realistic',
                duration: 8
            });
            setAiResult('');
            setIsEditingTemplate(false);
            setLoadingIndustries(true);

            let active = true;
            getSectors()
                .then((data) => {
                    if (!active) return;
                    const availableIndustries = Array.isArray(data) ? data : [];
                    setIndustries(availableIndustries);
                    if (availableIndustries.length === 0) {
                        setWorkflowError('No industries are available yet. Please contact your workspace administrator.');
                        return;
                    }
                    const initialIndustry = availableIndustries.find(item => item.id === selectedDepartment?.industryId)
                        || availableIndustries[0];
                    setIndustryId(initialIndustry.id);
                })
                .catch((error) => {
                    if (active) {
                        setWorkflowError(error.response?.data?.error || 'Could not load industries. Please try again.');
                    }
                })
                .finally(() => {
                    if (active) setLoadingIndustries(false);
                });

            return () => {
                active = false;
            };
        }
    }, [isOpen, selectedDepartment?.industryId]);

    useEffect(() => {
        if (!isOpen || !industryId) return undefined;

        let active = true;
        setDepartments([]);
        setDepartmentId('');
        setTemplates([]);
        setConfig(prev => ({ ...prev, template: null }));
        setLoadingDepartments(true);
        setWorkflowError('');

        getDepartmentsBySector(industryId)
            .then((data) => {
                if (!active) return;
                const availableDepartments = Array.isArray(data) ? data : [];
                setDepartments(availableDepartments);
                const initialDepartment = initialDepartmentId.current
                    ? availableDepartments.find(item => item.id === initialDepartmentId.current)
                    : null;
                initialDepartmentId.current = null;
                if (initialDepartment) {
                    setDepartmentId(initialDepartment.id);
                } else {
                    setDepartmentId('');
                    setTemplates([]);
                    setConfig(prev => ({ ...prev, template: null }));
                    setAiResult('');
                    setStep(1);
                    if (availableDepartments.length === 0) {
                        setWorkflowError('No departments are configured for this industry.');
                    }
                }
            })
            .catch((error) => {
                if (active) {
                    setWorkflowError(error.response?.data?.error || 'Could not load departments for this industry.');
                }
            })
            .finally(() => {
                if (active) setLoadingDepartments(false);
            });

        return () => {
            active = false;
        };
    }, [isOpen, industryId, selectedDepartment?.id]);

    useEffect(() => {
        if (!isOpen || !departmentId) return undefined;

        let active = true;
        setTemplates([]);
        setConfig(prev => ({ ...prev, template: null }));
        setLoadingTemplates(true);
        setWorkflowError('');

        getTemplatesByDepartment(departmentId)
            .then((data) => {
                if (!active) return;
                const availableTemplates = Array.isArray(data) ? data : [];
                setTemplates(availableTemplates);
                setConfig(prev => ({ ...prev, template: availableTemplates[0] || null }));
                if (availableTemplates.length === 0) {
                    setWorkflowError('No blueprints are available for this department.');
                }
            })
            .catch((error) => {
                if (active) {
                    setWorkflowError(error.response?.data?.error || 'Could not load blueprints for this department.');
                }
            })
            .finally(() => {
                if (active) setLoadingTemplates(false);
            });

        return () => {
            active = false;
        };
    }, [isOpen, departmentId]);

    const department = departments.find(item => item.id === departmentId) || null;

    const handleMagic = async () => {
        if (!industryId || !departmentId || !config.template?.id) {
            setWorkflowError('Select an industry, department, and blueprint before generating.');
            return;
        }
        setLoading(true);
        setWorkflowError('');
        try {
            const result = await generateBlueprint({
                industryId,
                departmentId,
                templateId: config.template?.id,
                style: config.style,
                dimension: config.dimension,
                additionalPrompt: config.customPrompt
            });
            
            if (!result.jobId) throw new Error("Failed to initialize AI Job.");
            
            setStep(2); // Move to loading screen immediately
            
            // Start polling the backend for completion
            let attempts = 0;
            const maxAttempts = 40; // 40 * 3 seconds = 120 seconds total
            let blueprintText = "";

            while (attempts < maxAttempts) {
                const statusResult = await checkBlueprintStatus(result.jobId);
                
                if (statusResult.status === 'completed') {
                    blueprintText = statusResult.result;
                    break;
                } else if (statusResult.status === 'failed') {
                    throw new Error("AI Agent execution failed: " + (statusResult.error || "Internal Error"));
                }

                // Wait 3 seconds before next poll
                await new Promise(resolve => setTimeout(resolve, 3000));
                attempts++;
            }

            if (!blueprintText) throw new Error("Drafting timed out. The agents are still thinking, please try again.");
            
            setAiResult(blueprintText);
        } catch (error) {
            console.error("AI execution failed:", error.response?.status || error.code || error.name);
            setWorkflowError(error.response?.data?.error || error.message || 'Blueprint generation failed. Please try again.');
            setStep(1); // Revert step on error
        } finally {
            setLoading(false);
        }
    };

    const [draftProjectId, setDraftProjectId] = useState(null);
    const [draftImageUrl, setDraftImageUrl] = useState(null);

    const handleFinalize = async () => {
        if (!industryId || !departmentId || !config.template?.id || !aiResult.trim()) {
            setWorkflowError('Generate or review a blueprint before creating the video project.');
            return;
        }
        setLoading(true);
        setWorkflowError('');
        try {
            const finalPrompt = `[Style: ${config.style}, Ratio: ${config.dimension}, Target Length: ${config.duration}s]\n\n${aiResult}`;
            const projectResult = await createProject({
                industryId,
                departmentId,
                templateId: config.template?.id,
                style: config.style,
                dimension: config.dimension,
                targetDuration: Number(config.duration),
                additionalPrompt: finalPrompt
            });
            const projectId = projectResult.project?._id || projectResult.project?.id;

            if (!projectId) throw new Error('Project creation returned no project ID.');
            setDraftProjectId(projectId);
            setStep(3);
            setImageGenerationFailed(false);

            try {
                const imageResult = await generateReferenceImage(projectId);
                if (!imageResult?.imageUrl) {
                    throw new Error('Image service returned no reference image.');
                }
                setDraftImageUrl(imageResult.imageUrl);
            } catch (imgErr) {
                console.error("Reference image generation failed:", imgErr.response?.status || imgErr.code || imgErr.name);
                setImageGenerationFailed(true);
                setWorkflowError(
                    imgErr.response?.data?.error ||
                    imgErr.message ||
                    'Reference image generation failed. You can continue without it or retry later.'
                );
            }
        } catch (error) {
            console.error("Project generation failed", error.response?.status || error.code || error.name);
            setWorkflowError(error.response?.data?.error || error.message || 'Failed to create video project.');
        } finally {
            setLoading(false);
        }
    };

    const handleGenerateVideo = async (pid) => {
        const idToUse = pid || draftProjectId;
        if (!idToUse) {
            setWorkflowError('The project ID is missing. Create the video project again.');
            return;
        }
        setLoading(true);
        setWorkflowError('');
        try {
            await generateVideo(idToUse);
            onClose();
            setLocation(`/videos/${idToUse}`);
        } catch (err) {
            console.error("Video generation request failed", err.response?.status || err.code || err.name);
            setWorkflowError(err.response?.data?.error || err.message || 'Failed to start video generation.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <AnimatePresence>
            {isOpen && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6 md:p-8 overflow-hidden font-sans">
                    {/* Backdrop */}
                    <motion.div 
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="absolute inset-0 bg-slate-900/60 backdrop-blur-xl" 
                        onClick={!loading ? onClose : undefined} 
                    />
                    
                    {/* Modal Container */}
                    <motion.div 
                        initial={{ opacity: 0, scale: 0.95, y: 10 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.95, y: 10 }}
                        transition={{ type: "spring", stiffness: 300, damping: 30 }}
                        className="relative w-full max-w-[1400px] h-full max-h-[900px] bg-white border border-slate-200 rounded-[2rem] shadow-2xl overflow-hidden flex flex-col md:flex-row"
                    >
                        
                        {/* Left Pane: Blueprint Selection */}
                        <div className="w-full md:w-80 border-r border-slate-200 bg-[#4F46E5] flex flex-col h-full flex-shrink-0 text-white">
                            <div className="p-6 border-b border-white/10 space-y-4">
                                <div className="space-y-1">
                                     <div className="flex items-center gap-2 text-indigo-200 text-[11px] font-bold uppercase tracking-widest mb-2">
                                         <span>Industry</span> <span className="opacity-50">/</span> <span className="text-white">{industries.find(item => item.id === industryId)?.name || 'Select an industry'}</span>
                                     </div>
                                </div>
                                <div className="space-y-3">
                                    <label className="block text-[10px] font-bold uppercase tracking-widest text-indigo-100" htmlFor="production-industry">
                                        Industry
                                    </label>
                                    <select
                                        id="production-industry"
                                        value={industryId}
                                        onChange={(event) => {
                                            initialDepartmentId.current = null;
                                            setIndustryId(event.target.value);
                                            setDepartmentId('');
                                            setDepartments([]);
                                            setTemplates([]);
                                            setConfig(prev => ({ ...prev, template: null }));
                                            setWorkflowError('');
                                            setAiResult('');
                                            setStep(1);
                                        }}
                                        disabled={loadingIndustries || industries.length === 0 || loading}
                                        className="w-full rounded-lg border border-white/20 bg-white/10 px-3 py-2 text-sm font-medium text-white outline-none focus:ring-2 focus:ring-white/60 disabled:cursor-not-allowed disabled:opacity-60"
                                    >
                                        {loadingIndustries && <option value="">Loading industries...</option>}
                                        {!loadingIndustries && industries.length === 0 && <option value="">No industries available</option>}
                                        {!loadingIndustries && industries.length > 0 && <option value="">Select an industry</option>}
                                        {industries.map(industry => (
                                            <option key={industry.id} value={industry.id} className="text-slate-900">
                                                {industry.name}
                                            </option>
                                        ))}
                                    </select>

                                    <label className="block text-[10px] font-bold uppercase tracking-widest text-indigo-100" htmlFor="production-department">
                                        Department
                                    </label>
                                    <select
                                        id="production-department"
                                        value={departmentId}
                                        onChange={(event) => {
                                            setDepartmentId(event.target.value);
                                            setTemplates([]);
                                            setConfig(prev => ({ ...prev, template: null }));
                                            setWorkflowError('');
                                            setAiResult('');
                                            setStep(1);
                                        }}
                                        disabled={!industryId || loadingDepartments || departments.length === 0 || loading}
                                        className="w-full rounded-lg border border-white/20 bg-white/10 px-3 py-2 text-sm font-medium text-white outline-none focus:ring-2 focus:ring-white/60 disabled:cursor-not-allowed disabled:opacity-60"
                                    >
                                        {loadingDepartments && <option value="">Loading departments...</option>}
                                        {!loadingDepartments && departments.length === 0 && <option value="">No departments available</option>}
                                        {!loadingDepartments && departments.length > 0 && <option value="">Select a department</option>}
                                        {departments.map(item => (
                                            <option key={item.id} value={item.id} className="text-slate-900">
                                                {item.name}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <div className="flex items-center gap-4">
                                    <div className="w-12 h-12 rounded-xl bg-white/10 flex items-center justify-center border border-white/20">
                                        <Building2 className="h-6 w-6 text-white" />
                                    </div>
                                    <div className="flex flex-col">
                                        <h2 className="text-xl font-heading font-bold leading-tight">{department?.name || 'Select a department'}</h2>
                                        <p className="text-[10px] text-indigo-200 font-medium mt-1 pr-2 line-clamp-2">
                                            {department?.description || 'Choose a department to load its blueprints.'}
                                        </p>
                                    </div>
                                </div>
                                
                                <div className="flex items-center gap-2 pt-2">
                                     <div className="flex items-center gap-1.5 px-3 py-1.5 bg-white/10 rounded-lg border border-white/10 text-[10px] font-bold tracking-widest">
                                         <Layout size={12} /> {templates.length} Blueprints
                                     </div>
                                     <div className="flex items-center gap-1.5 px-3 py-1.5 bg-white/10 rounded-lg border border-white/10 text-[10px] font-bold tracking-widest">
                                         <Sparkles size={12} /> {templates.length} AI Ready
                                     </div>
                                </div>
                            </div>

                            <div className="flex-1 bg-slate-50 flex flex-col overflow-hidden">
                                <div className="px-5 py-3 tracking-widest text-[10px] font-bold text-content-secondary uppercase border-b border-slate-100 bg-white">
                                    Select Blueprint
                                </div>
                                <div className="flex-1 overflow-y-auto stealth-scrollbar p-3 space-y-1">
                                    {loadingTemplates && (
                                        <p className="px-3 py-4 text-sm text-content-secondary" role="status">Loading blueprints...</p>
                                    )}
                                    {!loadingTemplates && departmentId && templates.length === 0 && (
                                        <p className="px-3 py-4 text-sm text-content-secondary">No blueprints are configured for this department.</p>
                                    )}
                                    {templates.map((tpl, i) => (
                                        <button
                                            key={tpl.id}
                                            type="button"
                                            disabled={loading}
                                            onClick={() => {
                                                setConfig(prev => ({ ...prev, template: tpl }));
                                                setAiResult('');
                                                setStep(1);
                                                setWorkflowError('');
                                            }}
                                            className={cn(
                                                "w-full px-4 py-3 rounded-xl transition-all text-left flex items-start flex-col gap-1 relative disabled:cursor-not-allowed disabled:opacity-60",
                                                config.template?.id === tpl.id 
                                                    ? "bg-white text-brand shadow-sm border border-slate-200 ring-1 ring-brand/10" 
                                                    : "hover:bg-slate-100 hover:text-slate-900 text-slate-600 border border-transparent"
                                            )}
                                        >
                                            {config.template?.id === tpl.id && (
                                                <div className="absolute left-0 top-3 bottom-3 w-1 bg-brand rounded-r-full" />
                                            )}
                                            <div className="flex items-center gap-2 w-full">
                                                <span className="text-[10px] font-black opacity-40 w-4">{String(i + 1).padStart(2, '0')}</span>
                                                <span className="text-sm font-bold flex-1">{tpl.title}</span>
                                            </div>
                                            <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-widest opacity-60 font-semibold pl-6">
                                                <Sparkles size={10} /> {getBlueprintDescription(tpl.keyPoints) || tpl.key}
                                            </div>
                                        </button>
                                    ))}
                                </div>
                            </div>
                        </div>

                        {/* Right Pane: Configuration Flow */}
                        <div className="flex-1 flex flex-col bg-white h-full relative">
                            {/* Header with Stepper & Close */}
                            <div className="px-8 py-5 flex items-center justify-between border-b border-slate-100 sticky top-0 bg-white z-10">
                                <div className="flex items-center gap-3">
                                     <div className="w-10 h-10 rounded-xl bg-brand text-white flex items-center justify-center">
                                         <Video size={20} />
                                     </div>
                                     <h1 className="text-2xl font-heading font-black text-slate-900 tracking-tight">Produce Your Corporate Video</h1>
                                </div>
                                <button onClick={onClose} className="p-2 rounded-full hover:bg-slate-100 text-slate-600 hover:text-slate-900 transition-all">
                                    <X size={20} />
                                </button>
                            </div>
                            
                            {/* Stepper Visual */}
                            <div className="px-10 py-6 border-b border-slate-50 flex items-center gap-8 justify-center max-w-2xl mx-auto w-full">
                                 {[
                                     { s: 1, label: 'Details' },
                                     { s: 2, label: 'AI Magic' },
                                     { s: 3, label: 'Visual Draft' },
                                     { s: 4, label: 'Review & Save' }
                                 ].map((item, idx) => (
                                     <React.Fragment key={item.s}>
                                         <div className="flex flex-col items-center gap-2">
                                             <div className={cn(
                                                 "w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all",
                                                 step === item.s ? "bg-brand text-white shadow-md shadow-brand/20" : 
                                                 step > item.s ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600"
                                             )}>
                                                 {step > item.s ? <CheckCircle2 size={14} /> : item.s}
                                             </div>
                                             <span className={cn("text-[10px] font-bold uppercase tracking-widest", step === item.s ? "text-slate-900" : "text-content-secondary")}>{item.label}</span>
                                         </div>
                                         {idx < 3 && <div className={cn("flex-1 h-px", step > idx + 1 ? "bg-slate-900" : "bg-slate-100")} />}
                                     </React.Fragment>
                                 ))}
                            </div>

                            {/* Content Scroll Area */}
                            <div className="flex-1 overflow-y-auto stealth-scrollbar p-6 lg:p-10">
                                <div className="max-w-3xl mx-auto">
                                    {workflowError && (
                                        <div role="alert" className="mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
                                            {workflowError}
                                        </div>
                                    )}
                                    {!config.template ? (
                                        <div className="h-64 flex flex-col items-center justify-center text-center space-y-4">
                                            <div className="w-16 h-16 bg-blue-50 text-indigo-400 rounded-2xl flex items-center justify-center mb-2">
                                                <Video size={32} />
                                            </div>
                                            <h2 className="text-xl font-bold text-slate-900 tracking-tight">Select an Industry, Department, and Blueprint</h2>
                                            <p className="text-sm text-slate-500 max-w-sm leading-relaxed">
                                                Choose an industry and department to load the blueprints available for video production.
                                            </p>
                                        </div>
                                    ) : step === 1 ? (
                                        <AnimatePresence mode="wait">
                                            <motion.div 
                                                key="step1"
                                                initial={{ opacity: 0, y: 10 }}
                                                animate={{ opacity: 1, y: 0 }}
                                                exit={{ opacity: 0, y: -10 }}
                                                className="space-y-10 pb-20"
                                            >
                                                <div className="space-y-4">
                                                    <label className="text-xs font-bold text-slate-900 uppercase tracking-widest">Blueprint Type</label>
                                                    <div className="w-full bg-slate-50 border border-slate-200 rounded-xl px-5 py-4 text-slate-700 font-semibold shadow-inner">
                                                        {config.template.title}
                                                    </div>
                                                </div>

                                                <div className="space-y-4">
                                                    <label className="text-xs font-bold text-slate-900 uppercase tracking-widest flex items-center gap-2">
                                                        <FileText size={16} className="text-brand"/> Additional Data / Prompt (Optional)
                                                    </label>
                                                    <p className="text-[11px] text-slate-500 mb-2">Provide specific data, policies, or context to be injected into this template.</p>
                                                    <textarea 
                                                        value={config.customPrompt}
                                                        onChange={(e) => setConfig({...config, customPrompt: e.target.value})}
                                                        placeholder="e.g. 'Emphasize the new Q3 travel policy updates...'"
                                                        className="w-full bg-slate-50 border border-slate-200 rounded-xl px-5 py-4 text-sm text-slate-700 shadow-inner focus:ring-brand focus:border-brand min-h-[100px] resize-y"
                                                    />
                                                </div>

                                                <div className="space-y-4">
                                                    <label className="text-xs font-bold text-slate-900 uppercase tracking-widest flex items-center gap-2">
                                                        <Clock size={16} className="text-brand"/> Target Duration
                                                    </label>
                                                    <div className="flex gap-4">
                                                        {[4, 8, 16].map(secs => (
                                                            <button
                                                                key={secs}
                                                                onClick={() => setConfig({...config, duration: secs})}
                                                                className={cn(
                                                                    "px-5 py-2.5 rounded-xl border font-bold text-sm transition-all",
                                                                    config.duration === secs 
                                                                        ? "bg-brand/10 border-brand text-brand ring-1 ring-brand/20 shadow-sm"
                                                                        : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                                                                )}
                                                            >
                                                                {secs}s
                                                            </button>
                                                        ))}
                                                    </div>
                                                </div>

                                                <div className="space-y-4">
                                                    <label className="text-xs font-bold text-slate-900 uppercase tracking-widest flex items-center gap-2">
                                                        <Monitor size={16} className="text-brand"/> Video Dimensions
                                                    </label>
                                                    <DimensionSelector 
                                                        selectedId={config.dimension} 
                                                        onSelect={(id) => setConfig({...config, dimension: id})} 
                                                    />
                                                </div>

                                                <div className="space-y-4">
                                                    <label className="text-xs font-bold text-slate-900 uppercase tracking-widest">Choose Character / Engine</label>
                                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                                        {[
                                                            { id: 'Hyper Realistic', name: 'Hyper Realistic', badge: 'Cinematic', desc: 'A lifelike AI avatar with natural movements, skin texture, and photorealistic rendering.' },
                                                            { id: 'Infographics', name: 'Infographics', badge: 'Data-driven', desc: 'Bold animated graphics, data visuals, and motion charts to present information clearly.' }
                                                        ].map((style) => (
                                                            <div 
                                                                key={style.id}
                                                                onClick={() => setConfig({...config, style: style.id})}
                                                                className={cn(
                                                                    "p-5 rounded-2xl border cursor-pointer transition-all flex flex-col gap-2 relative overflow-hidden",
                                                                    config.style === style.id ? "border-brand bg-white shadow-lg shadow-brand/10 ring-1 ring-brand/10" : "border-slate-200 bg-slate-50 hover:bg-white"
                                                                )}
                                                            >
                                                                {config.style === style.id && <div className="absolute top-0 right-0 w-24 h-24 bg-brand/5 rounded-bl-[100px] -mr-4 -mt-4" />}
                                                                <div className="flex items-center gap-3 relative z-10">
                                                                    <div className={cn("w-10 h-10 rounded-xl flex items-center justify-center", config.style === style.id ? "bg-brand/10 text-brand" : "bg-white text-slate-600 border border-slate-200")}>
                                                                        {style.id === 'Infographics' ? <Layout size={20} /> : <UserCheck size={20} />}
                                                                    </div>
                                                                    <div>
                                                                        <div className="flex items-center gap-2">
                                                                            <h4 className="font-bold text-sm text-slate-900">{style.name}</h4>
                                                                            <span className={cn("text-[9px] font-bold uppercase py-0.5 px-2 rounded-md", config.style === style.id ? "bg-brand/10 text-brand" : "bg-slate-200 text-slate-500")}>{style.badge}</span>
                                                                        </div>
                                                                    </div>
                                                                </div>
                                                                <p className="text-[11px] text-slate-500 mt-2 leading-relaxed font-medium relative z-10">{style.desc}</p>
                                                            </div>
                                                        ))}
                                                    </div>
                                                </div>

                                            </motion.div>
                                        </AnimatePresence>
                                    ) : step === 2 ? (
                                        <AnimatePresence mode="wait">
                                            <motion.div 
                                                key="step2"
                                                initial={{ opacity: 0, scale: 0.95 }}
                                                animate={{ opacity: 1, scale: 1 }}
                                                className="space-y-6"
                                            >
                                                <div className="p-6 rounded-2xl bg-slate-50 border border-slate-200">
                                                    <div className="flex items-center justify-between mb-4">
                                                        <div className="flex items-center gap-2">
                                                            <h3 className="font-bold text-slate-900 text-sm italic">Strategic Template Definition</h3>
                                                            <span className="px-3 py-1 bg-brand/10 text-brand text-[10px] font-bold uppercase tracking-widest rounded-full flex items-center gap-1">
                                                                <Sparkles size={12} /> Synthesizing
                                                            </span>
                                                        </div>
                                                        <button 
                                                            onClick={() => setIsEditingTemplate(!isEditingTemplate)}
                                                            className={cn(
                                                                "flex items-center gap-2 px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-widest transition-all",
                                                                isEditingTemplate 
                                                                    ? "bg-slate-900 text-white shadow-sm" 
                                                                    : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
                                                            )}
                                                        >
                                                            {isEditingTemplate ? <><Eye size={12} /> Preview</> : <><Edit3 size={12} /> Edit</>}
                                                        </button>
                                                    </div>

                                                    {isEditingTemplate ? (
                                                        <textarea
                                                            value={aiResult}
                                                            onChange={(e) => setAiResult(e.target.value)}
                                                            className="w-full h-80 bg-white border border-slate-200 rounded-xl p-5 text-slate-700 focus:outline-none focus:border-brand font-medium leading-relaxed resize-none shadow-inner text-sm"
                                                            placeholder="Waiting for AI synthesis..."
                                                        />
                                                    ) : (
                                                        <div className="w-full h-80 bg-white border border-slate-200 rounded-xl p-6 text-slate-700 overflow-y-auto shadow-inner prose prose-slate max-w-none prose-sm prose-headings:font-bold prose-headings:text-slate-900 prose-p:leading-relaxed prose-li:my-1">
                                                            {aiResult ? (
                                                                <ReactMarkdown>
                                                                    {aiResult}
                                                                </ReactMarkdown>
                                                            ) : (
                                                                <div className="h-full flex items-center justify-center text-content-secondary italic">
                                                                    Waiting for AI synthesis...
                                                                </div>
                                                            )}
                                                        </div>
                                                    )}
                                                </div>
                                            </motion.div>
                                        </AnimatePresence>
                                    ) : step === 3 ? (
                                        <AnimatePresence mode="wait">
                                            <motion.div 
                                                key="step3"
                                                initial={{ opacity: 0, scale: 0.95 }}
                                                animate={{ opacity: 1, scale: 1 }}
                                                className="space-y-6 flex flex-col h-full items-center justify-center pt-8"
                                            >
                                                {!draftImageUrl && imageGenerationFailed ? (
                                                    <div className="flex flex-col items-center justify-center p-12 text-center">
                                                        <h3 className="text-2xl font-heading font-bold mb-2 text-slate-900">Reference Image Unavailable</h3>
                                                        <p className="text-slate-600 font-medium max-w-lg">
                                                            The project and reviewed blueprint are saved. Continue without a reference image, or close this window and try again later.
                                                        </p>
                                                    </div>
                                                ) : !draftImageUrl ? (
                                                    <div className="flex flex-col items-center justify-center p-12 text-center">
                                                        <Loader2 className="h-12 w-12 text-brand animate-spin mb-6" />
                                                        <h3 className="text-2xl font-heading font-bold mb-2 text-slate-900">Generating Visual Draft...</h3>
                                                        <p className="text-slate-500 font-medium">Creating a reference frame using Imagen 3 to ensure visual consistency.</p>
                                                    </div>
                                                ) : (
                                                    <div className="flex flex-col items-center justify-center p-6 w-full max-w-2xl">
                                                        <h3 className="text-2xl font-heading font-bold mb-4 text-slate-900">Review Visual Draft</h3>
                                                        <div className="relative w-full aspect-video bg-slate-100 rounded-xl overflow-hidden shadow-lg mb-6 border border-slate-200">
                                                            <img 
                                                                src={getMediaUrl(draftImageUrl)}
                                                                alt="Reference" 
                                                                className="w-full h-full object-cover" 
                                                            />
                                                        </div>
                                                        <p className="text-slate-500 text-sm mb-6 text-center max-w-lg font-medium">
                                                            This image will be used as a strict visual anchor for your entire video to ensure characters and environments remain perfectly consistent. (0.5 Credits Deducted)
                                                        </p>
                                                    </div>
                                                )}
                                            </motion.div>
                                        </AnimatePresence>
                                    ) : null}
                                </div>
                            </div>

                            {/* Footer Actions */}
                            {config.template && (
                                <div className="px-10 py-5 border-t border-slate-100 flex items-center justify-between bg-white z-10">
                                    <div className="text-[11px] font-bold text-content-secondary uppercase tracking-widest flex items-center gap-2">
                                        <span className="w-2 h-2 rounded-full bg-emerald-500"></span> DeptCast Engine Ready
                                    </div>
                                    <div className="flex items-center gap-4">
                                        {step === 2 && (
                                            <Button variant="outline" onClick={() => setStep(1)} disabled={loading} className="px-6 rounded-xl font-bold">
                                                Back
                                            </Button>
                                        )}
                                        <Button 
                                            onClick={step === 1 ? handleMagic : step === 2 ? handleFinalize : () => handleGenerateVideo()}
                                            disabled={loading || (step === 3 && !draftImageUrl && !imageGenerationFailed)}
                                            className="bg-brand hover:bg-brand-600 text-white shadow-md shadow-brand/20 px-8 py-2.5 rounded-xl font-bold h-11 active:scale-95 transition-all text-sm btn-primary"
                                        >
                                            {loading ? <Loader2 className="animate-spin mr-2" size={18} /> : 
                                             step === 1 ? <Sparkles className="mr-2" size={18} /> : <CheckCircle2 className="mr-2" size={18} />}
                                            {loading ? 'Processing...' : step === 1 ? 'Execute AI Magic' : step === 2 ? 'Generate Visual Draft' : imageGenerationFailed ? 'Continue Without Image' : 'Confirm & Produce Video'}
                                        </Button>
                                    </div>
                                </div>
                            )}
                        </div>
                    </motion.div>
                </div>
            )}
        </AnimatePresence>
    );
};
