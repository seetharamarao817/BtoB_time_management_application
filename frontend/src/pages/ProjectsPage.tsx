import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useApi } from '@/lib/api';
import { useUser } from '@/contexts/UserContext';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { FolderKanban, Users, Plus, ShieldCheck, Clock, FileText, Upload, Trash2, Loader2, Download } from 'lucide-react';
import { format } from 'date-fns';

const STORAGE_BASE = import.meta.env.VITE_API_URL || 'http://localhost:8000';

export function ProjectsPage() {
  const api = useApi();
  const queryClient = useQueryClient();
  const { isAdmin, isManager } = useUser();
  const [showCreate, setShowCreate] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');
  const [uploadingProjId, setUploadingProjId] = useState<string | null>(null);

  // Fetch Projects
  const { data: projects = [], isLoading } = useQuery({
    queryKey: ['projects'],
    queryFn: async () => {
      const resp = await api.get('/projects/');
      return resp.data;
    }
  });

  const createProject = useMutation({
    mutationFn: async (name: string) => {
      await api.post('/projects/', { name, color: '#6366f1', status: 'active', week_start: 'monday' });
    },
    onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ['projects'] });
        setShowCreate(false);
        setNewProjectName('');
    }
  });

  const uploadDocument = useMutation({
      mutationFn: async ({ projectId, file }: { projectId: string; file: File }) => {
          const formData = new FormData();
          formData.append('file', file);
          await api.post(`/projects/${projectId}/documents`, formData, {
              headers: {
                  'Content-Type': 'multipart/form-data'
              }
          });
      },
      onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: ['projects'] });
          setUploadingProjId(null);
      },
      onError: (err: any) => {
          alert('Upload failed: ' + (err.response?.data?.detail || err.message));
          setUploadingProjId(null);
      }
  });

  const deleteDocument = useMutation({
      mutationFn: async ({ projectId, docId }: { projectId: string; docId: string }) => {
          await api.delete(`/projects/${projectId}/documents/${docId}`);
      },
      onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: ['projects'] });
      }
  });

  const handleFileUpload = (projectId: string, e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file) {
          setUploadingProjId(projectId);
          uploadDocument.mutate({ projectId, file });
      }
      if (e.target) {
          e.target.value = ''; // Reset
      }
  };

  if (isLoading) return <div className="p-8 text-center flex h-full items-center justify-center"><div className="animate-spin rounded-full h-8 w-8 border-t-2 border-indigo-500"></div></div>;

  return (
    <div className="flex flex-col gap-6 animate-in fade-in duration-300">
      <div className="flex items-center justify-between border-b pb-4">
        <div>
          <h2 className="text-3xl font-bold tracking-tight">Projects</h2>
          <p className="text-muted-foreground mt-1">
             {isAdmin || isManager ? 'Manage client projects and member assignments.' : 'Projects you are currently assigned to.'}
          </p>
        </div>
        {isAdmin && (
          <Button onClick={() => setShowCreate(!showCreate)} className="bg-indigo-600 hover:bg-indigo-700">
            <Plus className="w-4 h-4 mr-2" />
            Create Project
          </Button>
        )}
      </div>

      {showCreate && isAdmin && (
        <div className="bg-indigo-50 dark:bg-indigo-950/20 border border-indigo-100 dark:border-indigo-900/50 p-4 rounded-xl flex items-center gap-4">
          <input 
            type="text" 
            placeholder="Project Name..."
            className="flex-1 px-3 py-2 border rounded-md"
            value={newProjectName}
            onChange={(e) => setNewProjectName(e.target.value)}
          />
          <Button onClick={() => createProject.mutate(newProjectName)} disabled={!newProjectName.trim()}>Save Projects</Button>
          <Button variant="ghost" onClick={() => setShowCreate(false)}>Cancel</Button>
        </div>
      )}

      {projects.length === 0 ? (
        <div className="bg-slate-50 dark:bg-zinc-900 border border-dashed rounded-xl p-12 text-center text-muted-foreground">
          <FolderKanban className="mx-auto h-12 w-12 text-slate-300 dark:text-zinc-700 mb-4" />
          <h3 className="font-medium text-lg text-foreground">No projects found</h3>
          <p>{isAdmin ? 'Create your first project to get started.' : 'You have not been assigned to any projects.'}</p>
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
          {projects.map((proj: any) => (
            <div key={proj.id} className="group bg-white dark:bg-zinc-900/50 border rounded-2xl p-6 shadow-sm hover:shadow-md transition-all flex flex-col gap-5 border-slate-200 dark:border-zinc-800">
              <div className="flex justify-between items-start gap-3">
                <div className="flex-1 min-w-0">
                  <h3 className="font-bold text-xl text-slate-900 dark:text-white truncate" title={proj.name}>{proj.name}</h3>
                  <div className="flex items-center gap-2 mt-1">
                    <Badge variant="outline" className={`capitalize px-2 py-0 border-0 ${
                      proj.priority === 'high' || proj.priority === 'critical' ? 'text-red-600 bg-red-50 dark:bg-red-900/20' : 
                      proj.priority === 'medium' ? 'text-amber-600 bg-amber-50 dark:bg-amber-900/20' : 
                      'text-slate-500 bg-slate-50 dark:bg-zinc-800'
                    }`}>
                      {proj.priority} priority
                    </Badge>
                    <span className="text-xs text-slate-400">•</span>
                    <span className="text-xs font-medium text-slate-500">{proj.status}</span>
                  </div>
                </div>
                <div className={`h-11 w-11 rounded-xl flex items-center justify-center border shadow-sm shrink-0`} style={{ borderColor: `${proj.color}30`, backgroundColor: `${proj.color}10` }}>
                  <FolderKanban className="w-5 h-5" style={{ color: proj.color }} />
                </div>
              </div>

              {proj.description && (
                <p className="text-sm text-slate-500 dark:text-zinc-400 line-clamp-2 leading-relaxed">
                  {proj.description}
                </p>
              )}

              <div className="space-y-3">
                {(proj.client_company || proj.client_name) && (
                  <div className="flex items-center justify-between text-sm">
                    <div className="flex items-center gap-2 text-slate-500">
                      <Users className="w-4 h-4" />
                      <span className="font-medium">Client</span>
                    </div>
                    <span className="text-slate-900 dark:text-white font-semibold flex flex-col items-end">
                      {proj.client_company || proj.client_name}
                      {proj.client_email && <span className="text-[10px] text-slate-400 font-normal">{proj.client_email}</span>}
                    </span>
                  </div>
                )}

                <div className="flex items-center justify-between text-sm">
                  <div className="flex items-center gap-2 text-slate-500">
                    <Clock className="w-4 h-4" />
                    <span className="font-medium">Deadline</span>
                  </div>
                  <span className={`font-semibold ${proj.deadline && new Date(proj.deadline) < new Date() ? 'text-red-500' : 'text-slate-900 dark:text-white'}`}>
                    {proj.deadline ? format(new Date(proj.deadline), 'MMM d, yyyy') : 'No deadline'}
                  </span>
                </div>

                {isAdmin && proj.budget > 0 && (
                  <div className="flex items-center justify-between text-sm bg-slate-50 dark:bg-zinc-800/50 p-2 rounded-lg -mx-2">
                    <span className="text-slate-500 font-medium">Budget</span>
                    <span className="font-bold text-emerald-600 dark:text-emerald-400">
                      {proj.budget ? `${proj.budget_currency} ${Number(proj.budget).toLocaleString()}` : 'Not set'}
                    </span>
                  </div>
                )}
                {proj.tags && proj.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {proj.tags.split(',').map((t: string) => t.trim()).filter(Boolean).map((tag: string) => (
                      <span key={tag} className="text-[10px] px-1.5 py-0.5 rounded-md bg-slate-50 dark:bg-zinc-800 text-slate-400 font-bold uppercase tracking-wider border border-slate-100 dark:border-zinc-700">
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Documents Section */}
              <div className="flex flex-col gap-2 pt-3 border-t border-slate-100 dark:border-zinc-800">
                 <div className="flex items-center justify-between">
                     <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                       <FileText className="w-3.5 h-3.5" />
                       Documents
                     </p>
                     {(isAdmin || isManager) && (
                         <div className="relative">
                            <input 
                              type="file" 
                              accept=".pdf,.docx,application/msword,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" 
                              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                              onChange={(e) => handleFileUpload(proj.id, e)}
                              disabled={uploadingProjId === proj.id}
                            />
                            <Button variant="ghost" size="sm" className="h-6 text-[10px] px-2" disabled={uploadingProjId === proj.id}>
                                {uploadingProjId === proj.id ? <Loader2 className="w-3 h-3 animate-spin mr-1" /> : <Upload className="w-3 h-3 mr-1" />}
                                Upload
                            </Button>
                         </div>
                     )}
                 </div>
                 {proj.documents && proj.documents.length > 0 ? (
                     <div className="flex flex-col gap-1.5 mt-1">
                         {proj.documents.map((doc: any) => (
                             <div key={doc.id} className="flex items-center justify-between bg-slate-50 dark:bg-zinc-800/80 p-2 rounded-lg border border-slate-100 dark:border-zinc-700/50 group/doc">
                                 <div className="flex items-center gap-2 overflow-hidden flex-1">
                                     <div className="p-1.5 bg-white dark:bg-zinc-900 rounded-md shadow-sm shrink-0 border border-slate-100 dark:border-zinc-700">
                                        <FileText className="w-3.5 h-3.5 text-indigo-500" />
                                     </div>
                                     <a 
                                        href={`${STORAGE_BASE}${doc.file_path}`} 
                                        target="_blank" 
                                        rel="noreferrer" 
                                        className="text-xs font-medium hover:text-indigo-600 dark:hover:text-indigo-400 truncate flex-1"
                                        title={doc.file_name}
                                     >
                                         {doc.file_name}
                                     </a>
                                 </div>
                                 <div className="flex items-center shrink-0 ml-2">
                                    <a href={`${STORAGE_BASE}${doc.file_path}`} target="_blank" rel="noreferrer" className="p-1 hover:bg-slate-200 dark:hover:bg-zinc-700 rounded transition-colors" title="Download">
                                        <Download className="w-3.5 h-3.5 text-slate-400" />
                                    </a>
                                     {(isAdmin || isManager) && (
                                         <button 
                                            onClick={() => deleteDocument.mutate({ projectId: proj.id, docId: doc.id })}
                                            className="p-1 hover:bg-red-100 hover:text-red-600 dark:hover:bg-red-900/30 text-slate-400 transition-colors rounded ml-1"
                                            title="Delete Document"
                                         >
                                             <Trash2 className="w-3.5 h-3.5" />
                                         </button>
                                     )}
                                 </div>
                             </div>
                         ))}
                     </div>
                 ) : (
                     <p className="text-[11px] text-slate-400 italic">No project documents uploaded yet.</p>
                 )}
              </div>

              {/* Show managers assigned */}
              {proj.managers && proj.managers.length > 0 && (
                <div className="flex flex-col gap-2 pt-3 border-t border-slate-100 dark:border-zinc-800">
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest flex items-center gap-1.5">
                    <ShieldCheck className="w-3 h-3 text-indigo-500" />
                    Managers
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {proj.managers.map((m: any) => (
                      <div key={m.id} className="flex items-center gap-1.5 bg-slate-100 dark:bg-zinc-800/80 px-2 py-1 rounded-lg border border-slate-200 dark:border-zinc-700">
                         <div className="w-4 h-4 rounded-full bg-indigo-500 flex items-center justify-center text-[8px] text-white font-bold">
                           {m.name.charAt(0)}
                         </div>
                         <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300">{m.name}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              
              <div className="mt-auto pt-4 border-t flex justify-between items-center bg-slate-50/50 dark:bg-zinc-800/20 -mx-6 -mb-6 px-6 py-4 rounded-b-2xl">
                 <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
                    <Users className="w-3.5 h-3.5" />
                    {proj.members_count || 0} Team Members
                 </div>
                 {isAdmin ? (
                   <Button variant="ghost" size="sm" className="text-xs h-7 px-3 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 shadow-sm font-bold">
                     Edit Settings
                   </Button>
                 ) : (
                    <Badge className="bg-indigo-50 text-indigo-700 border-indigo-100 dark:bg-indigo-900/40 dark:text-indigo-300 dark:border-indigo-800 hover:bg-indigo-50 shadow-sm">
                      Assigned
                    </Badge>
                 )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
