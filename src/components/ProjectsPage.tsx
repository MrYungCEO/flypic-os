'use client';

import { useState, useEffect, useCallback } from 'react';
import {
    FolderOpen,
    Plus,
    Search,
    Grid,
    List,
    Trash2,
    Image as ImageIcon,
    Loader2,
    X,
    Calendar,
    ArrowRight,
    Download,
    ChevronLeft,
    Briefcase,
} from 'lucide-react';

interface Generation {
    id: string;
    imageUrl: string;
    prompt: string;
    createdAt: string;
}

interface Project {
    id: string;
    name: string;
    description?: string;
    color: string;
    coverImage?: string;
    generationCount: number;
    thumbnails?: string[];
    generations?: Generation[];
    createdAt: string;
    updatedAt: string;
}

export default function ProjectsPage() {
    const [projects, setProjects] = useState<Project[]>([]);
    const [loading, setLoading] = useState(true);
    const [searchQuery, setSearchQuery] = useState('');
    const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
    const [selectedProject, setSelectedProject] = useState<Project | null>(null);
    const [showCreateModal, setShowCreateModal] = useState(false);
    const [newProjectName, setNewProjectName] = useState('');
    const [newProjectDescription, setNewProjectDescription] = useState('');
    const [newProjectColor, setNewProjectColor] = useState('#8B5CF6');
    const [creating, setCreating] = useState(false);
    const [expandedImage, setExpandedImage] = useState<string | null>(null);

    // Fetch projects
    const fetchProjects = useCallback(async () => {
        try {
            const res = await fetch('/api/projects');
            const data = await res.json();
            if (data.projects) {
                setProjects(data.projects);
            }
        } catch (error) {
            console.error('Failed to fetch projects:', error);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchProjects();
    }, [fetchProjects]);

    // Create project
    const handleCreateProject = async () => {
        if (!newProjectName.trim()) return;
        
        setCreating(true);
        try {
            const res = await fetch('/api/projects', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    name: newProjectName.trim(),
                    description: newProjectDescription.trim() || undefined,
                    color: newProjectColor,
                }),
            });
            
            if (res.ok) {
                await fetchProjects();
                setShowCreateModal(false);
                setNewProjectName('');
                setNewProjectDescription('');
            }
        } catch (error) {
            console.error('Failed to create project:', error);
        } finally {
            setCreating(false);
        }
    };

    // Delete project
    const handleDeleteProject = async (projectId: string) => {
        if (!confirm('Delete this project? Images will become uncategorized.')) return;
        
        try {
            await fetch(`/api/projects/${projectId}`, {
                method: 'DELETE',
            });
            await fetchProjects();
            setSelectedProject(null);
        } catch (error) {
            console.error('Failed to delete project:', error);
        }
    };

    // View project details
    const handleViewProject = async (project: Project) => {
        try {
            const res = await fetch(`/api/projects/${project.id}?limit=50`);
            const data = await res.json();
            setSelectedProject({
                ...data.project,
                generations: data.generations,
                generationCount: data.totalCount,
            });
        } catch (error) {
            console.error('Failed to fetch project details:', error);
        }
    };

    const filteredProjects = projects.filter(p =>
        p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        p.description?.toLowerCase().includes(searchQuery.toLowerCase())
    );

    const colorOptions = [
        '#8B5CF6', '#EC4899', '#F59E0B', '#10B981', 
        '#3B82F6', '#EF4444', '#6366F1', '#14B8A6',
        '#F97316', '#84CC16', '#06B6D4', '#A855F7',
    ];

    if (loading) {
        return (
            <div className="flex items-center justify-center h-full">
                <div className="flex flex-col items-center gap-4">
                    <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-indigo-500/20 to-blue-500/20 flex items-center justify-center">
                        <Loader2 className="w-6 h-6 text-indigo-400 animate-spin" />
                    </div>
                    <p className="text-neutral-400 text-sm">Loading projects...</p>
                </div>
            </div>
        );
    }

    return (
        <div className="flex-1 overflow-y-auto">
            <div className="max-w-6xl mx-auto p-6 pb-32 space-y-8">
                {/* Header */}
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                    <div>
                        <h1 className="text-3xl font-bold text-current flex items-center gap-3">
                            <Briefcase className="w-8 h-8 text-indigo-400" />
                            Projects
                        </h1>
                        <p className="text-neutral-400 mt-1">
                            Organize and manage your creative work
                        </p>
                    </div>
                    <button
                        onClick={() => setShowCreateModal(true)}
                        className="flex items-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl font-medium transition-colors shadow-lg shadow-indigo-500/20"
                    >
                        <Plus className="w-5 h-5" />
                        New Project
                    </button>
                </div>

                {/* Filters */}
                <div className="flex flex-col sm:flex-row gap-4 items-center justify-between">
                    <div className="flex-1 max-w-lg relative">
                        <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-neutral-500" />
                        <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Search projects..."
                            className="w-full bg-white/[0.03] border border-white/10 rounded-xl pl-12 pr-4 py-3 text-white placeholder-neutral-500 focus:outline-none focus:border-indigo-500/50 focus:ring-2 focus:ring-indigo-500/20 transition-all"
                        />
                    </div>
                    
                    <div className="flex items-center gap-2 bg-white/[0.03] p-1 rounded-lg border border-white/5">
                        <button
                            onClick={() => setViewMode('grid')}
                            className={`p-2.5 rounded-lg transition-all ${viewMode === 'grid' ? 'bg-indigo-600 text-white shadow-lg' : 'text-neutral-400 hover:text-white hover:bg-white/5'}`}
                        >
                            <Grid className="w-5 h-5" />
                        </button>
                        <button
                            onClick={() => setViewMode('list')}
                            className={`p-2.5 rounded-lg transition-all ${viewMode === 'list' ? 'bg-indigo-600 text-white shadow-lg' : 'text-neutral-400 hover:text-white hover:bg-white/5'}`}
                        >
                            <List className="w-5 h-5" />
                        </button>
                    </div>
                </div>

                {/* Projects Grid/List */}
                {filteredProjects.length > 0 ? (
                    viewMode === 'grid' ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                            {filteredProjects.map((project) => (
                                <div
                                    key={project.id}
                                    onClick={() => handleViewProject(project)}
                                    className="group bg-white/[0.02] border border-white/10 rounded-2xl overflow-hidden cursor-pointer hover:border-indigo-500/50 hover:shadow-xl hover:shadow-indigo-500/10 transition-all duration-300"
                                >
                                    {/* Cover Image */}
                                    <div className="aspect-[4/3] relative overflow-hidden">
                                        {project.coverImage ? (
                                            <img
                                                src={project.coverImage}
                                                alt={project.name}
                                                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                                            />
                                        ) : (
                                            <div 
                                                className="w-full h-full flex items-center justify-center"
                                                style={{ background: `linear-gradient(135deg, ${project.color}20, ${project.color}05)` }}
                                            >
                                                <FolderOpen className="w-16 h-16 opacity-30" style={{ color: project.color }} />
                                            </div>
                                        )}
                                        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
                                        
                                        {/* Quick actions on hover */}
                                        <div className="absolute top-3 right-3 opacity-0 group-hover:opacity-100 transition-opacity">
                                            <button
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    handleDeleteProject(project.id);
                                                }}
                                                className="p-2 bg-black/50 hover:bg-red-500/80 text-white rounded-lg backdrop-blur-sm transition-colors"
                                            >
                                                <Trash2 className="w-4 h-4" />
                                            </button>
                                        </div>
                                    </div>
                                    
                                    {/* Info */}
                                    <div className="p-5">
                                        <div className="flex items-center gap-3 mb-2">
                                            <div 
                                                className="w-3 h-3 rounded-full ring-2 ring-white/10"
                                                style={{ backgroundColor: project.color }}
                                            />
                                            <h3 className="font-semibold text-white truncate flex-1">{project.name}</h3>
                                        </div>
                                        {project.description && (
                                            <p className="text-sm text-neutral-500 mb-3 line-clamp-2">{project.description}</p>
                                        )}
                                        <div className="flex items-center justify-between text-sm">
                                            <span className="text-neutral-400 flex items-center gap-2">
                                                <ImageIcon className="w-4 h-4" />
                                                {project.generationCount} images
                                            </span>
                                            <span className="text-neutral-500 flex items-center gap-1">
                                                <Calendar className="w-3 h-3" />
                                                {new Date(project.updatedAt).toLocaleDateString()}
                                            </span>
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    ) : (
                        <div className="space-y-3">
                            {filteredProjects.map((project) => (
                                <div
                                    key={project.id}
                                    onClick={() => handleViewProject(project)}
                                    className="flex items-center gap-5 p-5 bg-white/[0.02] border border-white/10 rounded-xl cursor-pointer hover:border-indigo-500/50 hover:shadow-lg transition-all group"
                                >
                                    <div
                                        className="w-16 h-16 rounded-xl flex items-center justify-center flex-shrink-0 overflow-hidden"
                                        style={{ background: `linear-gradient(135deg, ${project.color}20, ${project.color}05)` }}
                                    >
                                        {project.coverImage ? (
                                            <img src={project.coverImage} alt="" className="w-full h-full object-cover" />
                                        ) : (
                                            <FolderOpen className="w-7 h-7" style={{ color: project.color }} />
                                        )}
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <h3 className="font-semibold text-white truncate">{project.name}</h3>
                                        {project.description && (
                                            <p className="text-sm text-neutral-500 truncate">{project.description}</p>
                                        )}
                                        <p className="text-sm text-neutral-400 mt-1">{project.generationCount} images</p>
                                    </div>
                                    <ArrowRight className="w-5 h-5 text-neutral-600 group-hover:text-indigo-400 group-hover:translate-x-1 transition-all" />
                                </div>
                            ))}
                        </div>
                    )
                ) : (
                    <div className="text-center py-20">
                        <div className="w-20 h-20 mx-auto mb-6 rounded-2xl bg-indigo-500/10 flex items-center justify-center">
                            <FolderOpen className="w-10 h-10 text-indigo-400" />
                        </div>
                        <h3 className="text-xl font-semibold text-current mb-2">No projects yet</h3>
                        <p className="text-neutral-500 mb-8 max-w-md mx-auto">
                            Create your first project to start organizing your generated images and designs.
                        </p>
                        <button
                            onClick={() => setShowCreateModal(true)}
                            className="px-6 py-3 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl font-medium transition-colors shadow-lg shadow-indigo-500/20"
                        >
                            Create Your First Project
                        </button>
                    </div>
                )}
            </div>

            {/* Project Detail Modal */}
            {selectedProject && (
                <div
                    className="fixed inset-0 z-50 bg-black/90 backdrop-blur-sm flex items-center justify-center p-4"
                    onClick={() => setSelectedProject(null)}
                >
                    <div
                        className="bg-neutral-900 border border-neutral-800 rounded-2xl max-w-5xl w-full max-h-[90vh] overflow-hidden shadow-2xl"
                        onClick={(e) => e.stopPropagation()}
                    >
                        {/* Modal Header */}
                        <div className="flex items-center justify-between p-6 border-b border-neutral-800">
                            <div className="flex items-center gap-4">
                                <div
                                    className="w-12 h-12 rounded-xl flex items-center justify-center"
                                    style={{ background: `linear-gradient(135deg, ${selectedProject.color}30, ${selectedProject.color}10)` }}
                                >
                                    <FolderOpen className="w-6 h-6" style={{ color: selectedProject.color }} />
                                </div>
                                <div>
                                    <h2 className="text-xl font-bold text-white">{selectedProject.name}</h2>
                                    <p className="text-sm text-neutral-400">
                                        {selectedProject.generationCount} images • Updated {new Date(selectedProject.updatedAt).toLocaleDateString()}
                                    </p>
                                </div>
                            </div>
                            <div className="flex items-center gap-2">
                                <button
                                    onClick={() => handleDeleteProject(selectedProject.id)}
                                    className="p-2.5 text-neutral-400 hover:text-red-400 hover:bg-red-500/10 rounded-xl transition-colors"
                                >
                                    <Trash2 className="w-5 h-5" />
                                </button>
                                <button
                                    onClick={() => setSelectedProject(null)}
                                    className="p-2.5 text-neutral-400 hover:text-white hover:bg-white/10 rounded-xl transition-colors"
                                >
                                    <X className="w-5 h-5" />
                                </button>
                            </div>
                        </div>

                        {/* Images Grid */}
                        <div className="p-6 overflow-y-auto max-h-[65vh]">
                            {selectedProject.generations && selectedProject.generations.length > 0 ? (
                                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                                    {selectedProject.generations.map((image) => (
                                        <div
                                            key={image.id}
                                            className="group relative aspect-square rounded-xl overflow-hidden cursor-pointer bg-neutral-800"
                                            onClick={() => setExpandedImage(image.imageUrl)}
                                        >
                                            <img
                                                src={image.imageUrl}
                                                alt={image.prompt}
                                                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                                            />
                                            <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300">
                                                <div className="absolute bottom-0 left-0 right-0 p-4">
                                                    <p className="text-sm text-white/90 line-clamp-2">{image.prompt}</p>
                                                    <p className="text-xs text-white/50 mt-1">
                                                        {new Date(image.createdAt).toLocaleDateString()}
                                                    </p>
                                                </div>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <div className="text-center py-16">
                                    <ImageIcon className="w-16 h-16 mx-auto text-neutral-700 mb-4" />
                                    <p className="text-neutral-400 text-lg">No images in this project yet</p>
                                    <p className="text-sm text-neutral-500 mt-2">
                                        Generate images and add them to this project
                                    </p>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* Create Project Modal */}
            {showCreateModal && (
                <div
                    className="fixed inset-0 z-50 bg-black/90 backdrop-blur-sm flex items-center justify-center p-4"
                    onClick={() => setShowCreateModal(false)}
                >
                    <div
                        className="bg-neutral-900 border border-neutral-800 rounded-2xl max-w-md w-full p-6 shadow-2xl"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <h2 className="text-2xl font-bold text-current mb-6">Create New Project</h2>
                        
                        <div className="space-y-5">
                            <div>
                                <label className="block text-sm font-medium text-neutral-300 mb-2">Project Name</label>
                                <input
                                    type="text"
                                    value={newProjectName}
                                    onChange={(e) => setNewProjectName(e.target.value)}
                                    placeholder="e.g., Summer Campaign 2026"
                                    className="w-full bg-neutral-800 border border-neutral-700 rounded-xl px-4 py-3 text-white placeholder-neutral-500 focus:outline-none focus:border-indigo-500/50 focus:ring-2 focus:ring-indigo-500/20 transition-all"
                                    autoFocus
                                />
                            </div>

                            <div>
                                <label className="block text-sm font-medium text-neutral-300 mb-2">Description (optional)</label>
                                <textarea
                                    value={newProjectDescription}
                                    onChange={(e) => setNewProjectDescription(e.target.value)}
                                    placeholder="Brief description of this project..."
                                    rows={3}
                                    className="w-full bg-neutral-800 border border-neutral-700 rounded-xl px-4 py-3 text-white placeholder-neutral-500 focus:outline-none focus:border-indigo-500/50 focus:ring-2 focus:ring-indigo-500/20 transition-all resize-none"
                                />
                            </div>
                            
                            <div>
                                <label className="block text-sm font-medium text-neutral-300 mb-3">Color</label>
                                <div className="flex gap-2 flex-wrap">
                                    {colorOptions.map((color) => (
                                        <button
                                            key={color}
                                            onClick={() => setNewProjectColor(color)}
                                            className={`w-10 h-10 rounded-xl transition-all ${newProjectColor === color ? 'ring-2 ring-white ring-offset-2 ring-offset-neutral-900 scale-110' : 'hover:scale-105'}`}
                                            style={{ backgroundColor: color }}
                                        />
                                    ))}
                                </div>
                            </div>
                        </div>

                        <div className="flex gap-3 mt-8">
                            <button
                                onClick={() => setShowCreateModal(false)}
                                className="flex-1 px-5 py-3 bg-neutral-800 hover:bg-neutral-700 text-white rounded-xl font-medium transition-colors"
                            >
                                Cancel
                            </button>
                            <button
                                onClick={handleCreateProject}
                                disabled={!newProjectName.trim() || creating}
                                className="flex-1 px-5 py-3 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl font-medium transition-colors flex items-center justify-center gap-2 shadow-lg shadow-indigo-500/20"
                            >
                                {creating ? (
                                    <>
                                        <Loader2 className="w-5 h-5 animate-spin" />
                                        Creating...
                                    </>
                                ) : (
                                    'Create Project'
                                )}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Fullscreen Image Modal */}
            {expandedImage && (
                <div
                    className="fixed inset-0 z-[60] bg-black/95 flex items-center justify-center p-4"
                    onClick={() => setExpandedImage(null)}
                >
                    <button
                        onClick={() => setExpandedImage(null)}
                        className="absolute top-6 right-6 p-3 text-neutral-400 hover:text-white bg-neutral-800/50 hover:bg-neutral-700 rounded-xl transition-colors"
                    >
                        <X className="w-6 h-6" />
                    </button>
                    <img
                        src={expandedImage}
                        alt="Expanded view"
                        className="max-w-full max-h-full object-contain rounded-xl"
                        onClick={(e) => e.stopPropagation()}
                    />
                    <a
                        href={expandedImage}
                        download
                        onClick={(e) => e.stopPropagation()}
                        className="absolute bottom-6 right-6 flex items-center gap-2 px-5 py-3 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl font-medium transition-colors shadow-lg"
                    >
                        <Download className="w-5 h-5" />
                        Download
                    </a>
                </div>
            )}
        </div>
    );
}
