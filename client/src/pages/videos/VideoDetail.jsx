import React, { useEffect, useState } from 'react';
import { useParams, useLocation } from 'wouter';
import { getProjectDetails, getMediaUrl, generateVideo, regenerateScene } from '../../services/api';
import { Card, CardContent } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { ArrowLeft, Loader2, Download, Video as VideoIcon, RotateCw, CheckCircle2, Play } from 'lucide-react';
import { cn } from '../../lib/utils';

export const VideoDetail = () => {
    const { projectId } = useParams();
    const [, setLocation] = useLocation();
    const [project, setProject] = useState(null);
    const [scenes, setScenes] = useState([]);
    const [loading, setLoading] = useState(true);
    const [regenerating, setRegenerating] = useState(null);
    const [pageError, setPageError] = useState('');

    const fetchDetails = async () => {
        try {
            const data = await getProjectDetails(projectId);
            setProject(data.project);
            setScenes(data.scenes);
            setPageError('');
        } catch(err) {
            console.error('Video project request failed:', err.response?.status || err.code || err.name);
            setPageError(err.response?.data?.error || err.message || 'Could not load this video project.');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (!projectId) return;
        fetchDetails();
        
        let interval;
        if (project?.status === 'generating') {
            interval = setInterval(fetchDetails, 5000);
        }
        return () => clearInterval(interval);
    }, [projectId, project?.status]);

    const handleRegenerateScene = async (sceneId) => {
        setRegenerating(sceneId);
        try {
            await regenerateScene(sceneId, null);
            await fetchDetails();
        } catch(e) {
            console.error('Scene regeneration request failed:', e.response?.status || e.code || e.name);
            setPageError(e.response?.data?.error || e.message || 'Failed to regenerate this scene.');
        } finally {
            setRegenerating(null);
        }
    }

    if (loading) {
        return (
            <div className="flex justify-center items-center min-h-[50vh]">
                <Loader2 className="animate-spin text-brand h-12 w-12" />
            </div>
        );
    }

    if (!project) {
        return (
            <div className="text-center py-20 bg-dark-glass backdrop-blur-md rounded-2xl max-w-lg mx-auto">
                <h2 className="text-2xl font-bold mb-4">{pageError ? 'Unable to Load Video' : 'Video Not Found'}</h2>
                {pageError && <p role="alert" className="text-red-700 mb-4">{pageError}</p>}
                {pageError && <Button onClick={fetchDetails} variant="outline" className="mr-3">Retry</Button>}
                <Button onClick={() => setLocation('/')} variant="secondary">Back to Dashboard</Button>
            </div>
        );
    }

    const isGenerating = project.status === 'generating' || project.status === 'pending';
    const isFailed = project.status === 'failed';
    const isDraft = project.status === 'draft';

    const handleStartRender = async () => {
        setLoading(true);
        try {
            await generateVideo(projectId);
            await fetchDetails();
        } catch(e) {
            console.error('Video rendering request failed:', e.response?.status || e.code || e.name);
            setPageError(e.response?.data?.error || e.message || 'Failed to start video rendering.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="max-w-6xl mx-auto space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500 pb-20">
            {pageError && (
                <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
                    {pageError}
                </div>
            )}
            
            {/* Header */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div className="flex flex-col gap-2">
                    <button 
                        onClick={() => setLocation('/')}
                        className="flex items-center gap-2 text-sm text-slate-500 hover:text-slate-900 transition-colors w-fit font-medium"
                    >
                        <ArrowLeft className="h-4 w-4" /> Back to Dashboard
                    </button>
                    <h1 className="text-3xl font-heading font-bold text-slate-900 tracking-tight">
                        {project.prompt ? project.prompt.substring(0, 50) + '...' : 'Generated Video'}
                    </h1>
                    <div className="flex items-center gap-3">
                        <span className={cn(
                            "text-xs px-2.5 py-1 rounded-md font-medium uppercase tracking-wider",
                            isGenerating ? "bg-purple-50 text-purple-700 border border-purple-200" :
                            isFailed ? "bg-red-50 text-red-700 border border-red-200" :
                            isDraft ? "bg-orange-50 text-orange-700 border border-orange-200" :
                            "bg-green-50 text-green-700 border border-green-200"
                        )}>
                            {project.status}
                        </span>
                        <span className="text-sm text-slate-500 border-l border-slate-200 pl-3 font-medium">
                            {new Date(project.createdAt).toLocaleDateString()}
                        </span>
                    </div>
                </div>

                {project.finalVideoUrl && (
                    <Button 
                        asChild
                        className="bg-brand text-white hover:bg-brand-600 shadow-md shadow-brand/20 rounded-xl"
                    >
                        <a href={getMediaUrl(project.finalVideoUrl)} download target="_blank" rel="noreferrer">
                            <Download className="mr-2 h-4 w-4" /> Download Master
                        </a>
                    </Button>
                )}
            </div>

            <div className="flex flex-col gap-8 items-center max-w-4xl mx-auto">
                
                {/* Main Player Area */}
                <div className="w-full space-y-6">
                    {isGenerating ? (
                        <Card className="aspect-video flex flex-col items-center justify-center border-dashed border-2 border-slate-200 bg-slate-50 text-center p-8 rounded-2xl shadow-sm">
                            <div className="relative mb-6">
                                <div className="absolute inset-0 bg-brand/10 blur-xl rounded-full scale-150 animate-pulse" />
                                <div className="bg-white p-4 rounded-full border border-slate-100 shadow-sm relative">
                                    <Loader2 className="animate-spin text-brand h-10 w-10" />
                                </div>
                            </div>
                            <h3 className="text-2xl font-bold text-slate-900 mb-2">Rendering Final Video...</h3>
                            <p className="text-slate-500 max-w-sm">We are synthesizing the AI scenes and rendering the master file. This process may take a few minutes.</p>
                        </Card>
                    ) : project.finalVideoUrl ? (
                        <Card className="overflow-hidden border border-slate-200 shadow-lg rounded-2xl bg-white p-2">
                            <div className="aspect-video relative group bg-black flex items-center justify-center rounded-xl overflow-hidden">
                                <video 
                                    src={getMediaUrl(project.finalVideoUrl)} 
                                    controls 
                                    autoPlay
                                    className="w-full h-full object-contain"
                                />
                            </div>
                        </Card>
                    ) : isDraft ? (
                        <Card className="aspect-video flex flex-col items-center justify-center bg-brand/5 border-brand/20 border-dashed border-2 text-center p-8 rounded-2xl">
                            <div className="p-4 rounded-full bg-brand/10 mb-4">
                                <VideoIcon className="h-10 w-10 text-brand" />
                            </div>
                            <h3 className="text-2xl font-bold text-slate-900 mb-2">Script Approved</h3>
                            <p className="text-slate-500 max-w-sm mb-6">The narration and scenes have been generated. Click below to begin the master rendering.</p>
                            <Button onClick={handleStartRender} size="lg" className="bg-brand text-white shadow-md btn-primary">
                                <Play className="mr-2 h-4 w-4" /> Commence Render
                            </Button>
                        </Card>
                    ) : isFailed ? (
                        <Card className="aspect-video flex flex-col items-center justify-center bg-red-50 border-red-100 border-2 text-center p-8 rounded-2xl">
                            <div className="bg-red-100 p-4 rounded-full mb-4">
                                <VideoIcon className="h-10 w-10 text-red-500 block" />
                            </div>
                            <h3 className="text-xl font-bold text-red-600 mb-2">Generation Failed</h3>
                            <p className="text-red-700 max-w-sm">The AI video rendering cluster encountered an error. Please adjust your prompt or try generating again later.</p>
                        </Card>
                    ) : null}

                    {/* Meta Script info */}
                    <Card className="border border-slate-200 shadow-sm rounded-2xl overflow-hidden">
                        <CardContent className="p-6 bg-white">
                            <h3 className="text-lg font-heading font-bold text-slate-900 mb-4">Prompt Configuration</h3>
                            <div className="bg-slate-50 rounded-xl p-5 border border-slate-100 font-mono text-sm text-slate-600 leading-relaxed overflow-x-auto">
                                {project.prompt}
                            </div>
                        </CardContent>
                    </Card>
                </div>

            </div>
        </div>
    );
};
