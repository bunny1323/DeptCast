import React, { useEffect, useState } from 'react';
import { getProjectDetails, getMediaUrl, regenerateScene } from '../services/api';
import { ArrowLeft, Loader2, Download, Video as VideoIcon, RotateCw } from 'lucide-react';

export const VideoPlayer = ({ project, onBack }) => {
    const [currentProject, setCurrentProject] = useState(project);
    const [scenes, setScenes] = useState([]);
    const [loading, setLoading] = useState(true);
    const [regenerating, setRegenerating] = useState(null);

    const fetchDetails = async () => {
        try {
            const data = await getProjectDetails(currentProject._id);
            setCurrentProject(data.project);
            setScenes(data.scenes);
            setLoading(false);
        } catch(err) {
            console.error(err);
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchDetails();
        // Polling if generating
        let interval;
        if (currentProject.status === 'generating') {
            interval = setInterval(fetchDetails, 5000);
        }
        return () => clearInterval(interval);
    }, [currentProject.status, currentProject._id]);

    const handleRegenerateScene = async (sceneId) => {
        setRegenerating(sceneId);
        try {
            await regenerateScene(sceneId, null);
            await fetchDetails();
        } catch(e) {
            console.error(e);
            alert("Failed to regenerate scene");
        } finally {
            setRegenerating(null);
        }
    }

    if (loading) {
        return <div className="flex justify-center py-20"><Loader2 className="animate-spin text-brand" size={40} /></div>;
    }

    const isGenerating = currentProject.status === 'generating' || currentProject.status === 'pending';
    const isFailed = currentProject.status === 'failed';

    return (
        <div className="w-full">
            <button onClick={onBack} className="flex items-center gap-2 text-content-secondary hover:text-content-primary mb-6 transition-colors">
                <ArrowLeft size={20} /> Back to Dashboard
            </button>
            
            <div className="flex justify-between items-start mb-6">
                <div>
                    <h2 className="text-3xl font-bold mb-2">Project Output</h2>
                    <p className="text-content-secondary">Status: <span className={`font-semibold uppercase tracking-wider ${isGenerating ? 'text-purple-700' : isFailed ? 'text-red-700' : 'text-green-700'}`}>{currentProject.status}</span></p>
                </div>
                {currentProject.finalVideoUrl && (
                    <a href={getMediaUrl(currentProject.finalVideoUrl)} download target="_blank" rel="noreferrer"
                       className="flex items-center gap-2 bg-brand hover:bg-brand/90 text-white px-4 py-2 rounded-lg transition-colors border border-brand">
                        <Download size={18} /> Download Master
                    </a>
                )}
            </div>

            {isGenerating ? (
                <div className="bg-white border border-slate-200 rounded-xl p-10 text-center mb-10">
                    <Loader2 className="animate-spin text-brand mx-auto mb-4" size={48} />
                    <h3 className="text-xl font-semibold text-content-heading mb-2">Generating Masterpiece...</h3>
                    <p className="text-content-secondary">This takes a few minutes as we render and stitch the cinematic scenes.</p>
                </div>
            ) : currentProject.finalVideoUrl ? (
                <div className="mb-10 w-full rounded-xl overflow-hidden border-[3px] border-brand/40 shadow-[0_0_30px_rgba(170,59,255,0.15)] bg-black aspect-video relative group">
                    <video 
                        src={getMediaUrl(currentProject.finalVideoUrl)} 
                        controls 
                        className="w-full h-full object-cover"
                    />
                </div>
            ) : isFailed && (
                <div className="bg-red-50 border border-red-200 rounded-xl p-6 mb-10 text-center text-red-700 font-medium">
                    Generation failed. Please try regenerating individual scenes or create a new project.
                </div>
            )}

            <div>
                <h3 className="text-xl font-semibold mb-4 text-content-heading border-b border-slate-200 pb-2">Individual Scenes</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {scenes.map((scene, i) => (
                        <div key={scene._id} className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col hover:border-brand/40 transition-colors shadow-sm">
                            {scene.videoUrl ? (
                                <div className="aspect-video bg-black relative">
                                    <video src={getMediaUrl(scene.videoUrl)} controls className="w-full h-full object-cover" />
                                </div>
                            ) : (
                                <div className="aspect-video bg-slate-50 flex flex-col items-center justify-center text-content-secondary">
                                    {scene.status === 'generating' ? <Loader2 className="animate-spin mb-2" /> : <VideoIcon className="mb-2 opacity-50" size={32} />}
                                    <span className="text-sm uppercase tracking-wider font-semibold">{scene.status}</span>
                                </div>
                            )}
                            <div className="p-4 flex-1 flex flex-col justify-between">
                                <p className="text-sm text-content-body mb-5 leading-relaxed">
                                    <span className="font-bold text-brand mr-2 px-1.5 py-0.5 bg-brand/10 rounded">#{scene.sceneNumber}</span>
                                    {scene.description}
                                </p>
                                <button 
                                    onClick={() => handleRegenerateScene(scene._id)}
                                    disabled={regenerating === scene._id || isGenerating}
                                    className="text-sm font-medium flex items-center justify-center gap-2 bg-slate-100 hover:bg-slate-200 text-content-body border border-slate-200 py-2.5 rounded-lg transition-all disabled:opacity-100 disabled:bg-slate-100 disabled:text-slate-600 hover:shadow-md"
                                >
                                    {regenerating === scene._id ? <Loader2 size={16} className="animate-spin" /> : <RotateCw size={16} />}
                                    Regenerate Scene
                                </button>
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
};
