import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useApi } from '@/lib/api';
import { useUser } from '@/contexts/UserContext';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { 
  CheckCircle2, 
  Circle, 
  MessageSquare, 
  Send, 
  Calendar,
  User as UserIcon,
  ChevronRight,
  TrendingUp,
  Loader2,
  FolderKanban,
  Plus,
  X
} from 'lucide-react';
import { format, formatDistanceToNow } from 'date-fns';
import { toast } from 'sonner';

interface TaskComment {
  id: string;
  content: string;
  author_name: string;
  created_at: string;
}

interface Task {
  id: string;
  name: string;
  description: string;
  status: 'todo' | 'in_progress' | 'submitted' | 'completed';
  priority: string;
  deadline: string;
  project_name: string;
  creator_name: string;
  comments: TaskComment[];
  assignee_id: string;
  project_id: string;
}

export default function TasksPage() {
  const api = useApi();
  const queryClient = useQueryClient();
  const { isManager, isAdmin } = useUser();
  
  const [currentTab, setCurrentTab] = useState<'my_tasks' | 'managed_tasks'>('my_tasks');
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [commentText, setCommentText] = useState('');
  
  const [showCreate, setShowCreate] = useState(false);
  const [createData, setCreateData] = useState({
      name: '',
      description: '',
      priority: 'medium',
      deadline: '',
      project_id: '',
      assignee_id: ''
  });

  // Queries
  const { data: myTasks = [], isLoading: isLoadingMyTasks } = useQuery<Task[]>({
    queryKey: ['tasks', 'my'],
    queryFn: async () => {
      const resp = await api.get('/tasks/?assigned_to_me=true');
      return resp.data;
    }
  });

  const { data: managedTasks = [], isLoading: isLoadingManaged } = useQuery<Task[]>({
    queryKey: ['tasks', 'managed'],
    queryFn: async () => {
      const resp = await api.get('/tasks/?created_by_me=true');
      return resp.data;
    },
    enabled: isManager || isAdmin
  });

  const { data: projects = [] } = useQuery({
      queryKey: ['projects'],
      queryFn: async () => {
          const resp = await api.get('/projects/');
          return resp.data;
      },
      enabled: showCreate
  });

  const { data: projectMembers = [] } = useQuery({
      queryKey: ['project_members', createData.project_id],
      queryFn: async () => {
          const resp = await api.get(`/projects/${createData.project_id}/members`);
          return resp.data;
      },
      enabled: !!createData.project_id
  });

  // Mutations
  const updateStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string, status: string }) => {
      await api.patch(`/tasks/${id}`, { status });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      toast.success('Task status updated');
    }
  });

  const addComment = useMutation({
    mutationFn: async ({ id, content }: { id: string, content: string }) => {
      await api.post(`/tasks/${id}/comments`, { content });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      setCommentText('');
      toast.success('Comment added');
    }
  });

  const createTask = useMutation({
      mutationFn: async (data: any) => {
          const payload = { ...data };
          if (!payload.deadline) delete payload.deadline;
          if (!payload.assignee_id) delete payload.assignee_id;
          await api.post('/tasks/', payload);
      },
      onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: ['tasks'] });
          setShowCreate(false);
          setCreateData({ name: '', description: '', priority: 'medium', deadline: '', project_id: '', assignee_id: '' });
          toast.success('Task created successfully');
      }
  });

  const activeTasks = currentTab === 'my_tasks' ? myTasks : managedTasks;
  const isLoading = currentTab === 'my_tasks' ? isLoadingMyTasks : isLoadingManaged;
  const selectedTask = activeTasks.find(t => t.id === selectedTaskId);

  return (
    <div className="flex flex-col h-[calc(100vh-100px)] gap-6 animate-in fade-in duration-500">
      <div className="flex items-center justify-between border-b pb-4 shrink-0">
          <div>
              <h2 className="text-3xl font-bold tracking-tight">Task Center</h2>
              <p className="text-muted-foreground mt-1">Manage your assignments and team progress.</p>
          </div>
          <div className="flex gap-4">
              {(isAdmin || isManager) && (
                  <div className="bg-slate-100 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 p-1 rounded-xl flex">
                      <button 
                          onClick={() => { setCurrentTab('my_tasks'); setSelectedTaskId(null); }}
                          className={`px-4 py-1.5 rounded-lg text-sm font-bold transition-all ${currentTab === 'my_tasks' ? 'bg-white dark:bg-zinc-800 shadow-sm text-indigo-600 dark:text-indigo-400' : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'}`}
                      >
                          My Work
                      </button>
                      <button 
                          onClick={() => { setCurrentTab('managed_tasks'); setSelectedTaskId(null); }}
                          className={`px-4 py-1.5 rounded-lg text-sm font-bold transition-all ${currentTab === 'managed_tasks' ? 'bg-white dark:bg-zinc-800 shadow-sm text-indigo-600 dark:text-indigo-400' : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'}`}
                      >
                          Delegated
                      </button>
                  </div>
              )}
              {currentTab === 'managed_tasks' && (
                  <Button onClick={() => setShowCreate(true)} className="bg-indigo-600 hover:bg-indigo-700 shadow-lg shadow-indigo-200 dark:shadow-none">
                      <Plus className="w-4 h-4 mr-2" /> Assign Task
                  </Button>
              )}
          </div>
      </div>

      <div className="flex h-full gap-6 overflow-hidden">
          {/* Task List */}
          <div className="flex-1 flex flex-col gap-4 overflow-hidden relative">
            {showCreate ? (
              <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl p-6 shadow-sm overflow-y-auto">
                  <div className="flex justify-between items-center mb-6">
                      <h3 className="text-xl font-bold">New Task</h3>
                      <button onClick={() => setShowCreate(false)} className="p-2 hover:bg-slate-100 dark:hover:bg-zinc-800 rounded-full">
                          <X className="w-5 h-5 text-slate-500" />
                      </button>
                  </div>
                  <div className="space-y-4">
                      <div>
                          <label className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-1 block">Project</label>
                          <select 
                            className="w-full border rounded-lg p-2.5 bg-slate-50 dark:bg-zinc-950 dark:border-zinc-800 outline-none focus:ring-2 focus:ring-indigo-500"
                            value={createData.project_id}
                            onChange={(e) => setCreateData(prev => ({...prev, project_id: e.target.value, assignee_id: ''}))}
                          >
                              <option value="">Select Project...</option>
                              {projects.map((p: any) => (
                                  <option key={p.id} value={p.id}>{p.name}</option>
                              ))}
                          </select>
                      </div>
                      <div>
                          <label className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-1 block">Task Name</label>
                          <input 
                              type="text" 
                              className="w-full border rounded-lg p-2.5 bg-slate-50 dark:bg-zinc-950 dark:border-zinc-800 outline-none focus:ring-2 focus:ring-indigo-500"
                              value={createData.name}
                              onChange={(e) => setCreateData(prev => ({...prev, name: e.target.value}))}
                              placeholder="E.g., Design homepage UI"
                          />
                      </div>
                      <div>
                          <label className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-1 block">Description</label>
                          <textarea 
                              className="w-full border rounded-lg p-2.5 bg-slate-50 dark:bg-zinc-950 dark:border-zinc-800 outline-none focus:ring-2 focus:ring-indigo-500 h-24 resize-none"
                              value={createData.description}
                              onChange={(e) => setCreateData(prev => ({...prev, description: e.target.value}))}
                              placeholder="Provide task details..."
                          />
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                          <div>
                              <label className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-1 block">Assignee</label>
                              <select 
                                className="w-full border rounded-lg p-2.5 bg-slate-50 dark:bg-zinc-950 dark:border-zinc-800 outline-none focus:ring-2 focus:ring-indigo-500"
                                value={createData.assignee_id}
                                onChange={(e) => setCreateData(prev => ({...prev, assignee_id: e.target.value}))}
                                disabled={!createData.project_id}
                              >
                                  <option value="">Unassigned</option>
                                  {projectMembers.map((m: any) => (
                                      <option key={m.user_id} value={m.user_id}>{m.full_name} ({m.role})</option>
                                  ))}
                              </select>
                          </div>
                          <div>
                              <label className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-1 block">Priority</label>
                              <select 
                                className="w-full border rounded-lg p-2.5 bg-slate-50 dark:bg-zinc-950 dark:border-zinc-800 outline-none focus:ring-2 focus:ring-indigo-500"
                                value={createData.priority}
                                onChange={(e) => setCreateData(prev => ({...prev, priority: e.target.value}))}
                              >
                                  <option value="low">Low</option>
                                  <option value="medium">Medium</option>
                                  <option value="high">High</option>
                                  <option value="critical">Critical</option>
                              </select>
                          </div>
                      </div>
                      <div>
                          <label className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-1 block">Deadline</label>
                          <input 
                              type="date" 
                              className="w-full border rounded-lg p-2.5 bg-slate-50 dark:bg-zinc-950 dark:border-zinc-800 outline-none focus:ring-2 focus:ring-indigo-500"
                              value={createData.deadline}
                              onChange={(e) => setCreateData(prev => ({...prev, deadline: e.target.value}))}
                          />
                      </div>
                      <div className="pt-4 text-right">
                          <Button 
                              onClick={() => createTask.mutate(createData)} 
                              disabled={!createData.name || !createData.project_id || createTask.isPending}
                              className="w-full md:w-auto"
                          >
                              {createTask.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Plus className="w-4 h-4 mr-2" />}
                              Create & Assign Task
                          </Button>
                      </div>
                  </div>
              </div>
            ) : (
                <div className="flex-1 overflow-y-auto pr-2 space-y-3 pb-6">
                {isLoading ? (
                    <div className="p-12 flex justify-center"><Loader2 className="w-8 h-8 animate-spin text-indigo-500" /></div>
                ) : activeTasks.length === 0 ? (
                    <div className="h-64 flex flex-col items-center justify-center text-muted-foreground bg-slate-50 dark:bg-zinc-900 border border-dashed rounded-2xl">
                    <CheckCircle2 className="h-12 w-12 mb-4 opacity-20" />
                    <p>{currentTab === 'my_tasks' ? 'No tasks assigned to you right now.' : 'You have not assigned any tasks yet.'}</p>
                    </div>
                ) : (
                    activeTasks.map(task => (
                    <div 
                        key={task.id}
                        onClick={() => setSelectedTaskId(task.id)}
                        className={`group p-5 rounded-2xl border transition-all cursor-pointer ${
                        selectedTaskId === task.id 
                        ? 'bg-indigo-50 border-indigo-200 dark:bg-indigo-900/20 dark:border-indigo-800 ring-2 ring-indigo-500/20' 
                        : 'bg-white dark:bg-zinc-900 border-slate-200 dark:border-zinc-800 hover:border-indigo-300 dark:hover:border-indigo-700'
                        }`}
                    >
                        <div className="flex items-start justify-between mb-3">
                        <div className="flex items-center gap-3">
                            <div className={`p-2 rounded-xl ${
                            task.status === 'completed' ? 'bg-emerald-100 text-emerald-600' : 
                            task.status === 'submitted' ? 'bg-blue-100 text-blue-600' :
                            task.status === 'in_progress' ? 'bg-amber-100 text-amber-600' :
                            'bg-slate-100 text-slate-600 uppercase'
                            }`}>
                            {task.status === 'completed' ? <CheckCircle2 className="h-5 w-5" /> : <Circle className="h-5 w-5" />}
                            </div>
                            <div>
                            <h4 className="font-bold text-slate-900 dark:text-white group-hover:text-indigo-600 transition-colors">{task.name}</h4>
                            <div className="flex items-center gap-2 mt-1">
                                <FolderKanban className="w-3.5 h-3.5 text-slate-400" />
                                <p className="text-xs text-slate-500 dark:text-zinc-400 font-medium uppercase tracking-wider">{task.project_name}</p>
                            </div>
                            </div>
                        </div>
                        <Badge className={`capitalize border-0 ${
                            task.priority === 'critical' ? 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300' :
                            task.priority === 'high' ? 'bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-300' : 
                            task.priority === 'medium' ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/30' :
                            'bg-slate-100 text-slate-600 dark:bg-zinc-800'
                        }`}>
                            {task.priority}
                        </Badge>
                        </div>

                        <div className="flex items-center gap-6 text-xs font-semibold text-slate-500 dark:text-zinc-400 mt-4 bg-slate-50 dark:bg-zinc-800/50 p-2.5 rounded-xl border border-slate-100 dark:border-zinc-700">
                        <div className={`flex items-center gap-1.5 ${task.deadline && new Date(task.deadline) < new Date() && task.status !== 'completed' ? 'text-red-500' : ''}`}>
                            <Calendar className="h-3.5 w-3.5" />
                            {task.deadline ? format(new Date(task.deadline), 'MMM d') : 'No date'}
                        </div>
                        <div className="flex items-center gap-1.5 border-l pl-4 dark:border-zinc-700">
                            <UserIcon className="h-3.5 w-3.5 text-indigo-500" />
                            {currentTab === 'my_tasks' ? `From ${task.creator_name}` : (task.assignee_id ? 'Assigned' : 'Unassigned')}
                        </div>
                        <div className="flex items-center gap-1.5 ml-auto text-slate-400">
                            <MessageSquare className="h-3.5 w-3.5" />
                            {task.comments.length}
                        </div>
                        </div>
                    </div>
                    ))
                )}
                </div>
            )}
          </div>

          {/* Task Details / Chat Panel */}
          <div className="w-[500px] flex flex-col bg-white dark:bg-zinc-900 border rounded-3xl overflow-hidden shadow-xl border-slate-200 dark:border-zinc-800 shrink-0">
            {selectedTask ? (
              <>
                <div className="p-6 border-b border-indigo-100 dark:border-zinc-800 bg-indigo-50/30 dark:bg-zinc-800/30">
                  <div className="flex items-center justify-between mb-4">
                      <Badge className="bg-indigo-600 hover:bg-indigo-700 text-white border-0 shadow-sm capitalize tracking-wide">{selectedTask.status.replace('_', ' ')}</Badge>
                      
                      {/* Controls specifically tailored by view */}
                      <div className="flex gap-2">
                        {currentTab === 'my_tasks' && (
                            <>
                                {selectedTask.status === 'todo' && (
                                <Button size="sm" onClick={() => updateStatus.mutate({ id: selectedTask.id, status: 'in_progress' })}>Start Working</Button>
                                )}
                                {(selectedTask.status === 'in_progress' || selectedTask.status === 'todo') && (
                                <Button size="sm" className="bg-emerald-600 hover:bg-emerald-700" onClick={() => updateStatus.mutate({ id: selectedTask.id, status: 'submitted' })}>Submit Work</Button>
                                )}
                            </>
                        )}
                        {currentTab === 'managed_tasks' && (
                            <>
                                {(selectedTask.status === 'submitted' || selectedTask.status === 'in_progress') && (
                                    <Button size="sm" className="bg-emerald-600 hover:bg-emerald-700" onClick={() => updateStatus.mutate({ id: selectedTask.id, status: 'completed' })}>Approve & Close</Button>
                                )}
                                {selectedTask.status === 'submitted' && (
                                    <Button size="sm" variant="outline" className="text-red-600 hover:text-red-700" onClick={() => updateStatus.mutate({ id: selectedTask.id, status: 'in_progress' })}>Reject</Button>
                                )}
                            </>
                        )}
                      </div>
                  </div>
                  <h3 className="text-2xl font-black text-slate-900 dark:text-white leading-tight">{selectedTask.name}</h3>
                  <p className="text-sm text-slate-600 dark:text-zinc-400 mt-3 bg-white dark:bg-zinc-900 p-4 rounded-xl border border-slate-100 dark:border-zinc-800 leading-relaxed shadow-sm">{selectedTask.description || 'No description provided.'}</p>
                </div>

                {/* Chat/Updates Area */}
                <div className="flex-1 flex flex-col min-h-0 bg-slate-50 dark:bg-zinc-950/50">
                  <div className="px-6 py-4 border-b flex items-center justify-between border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
                      <div className="flex items-center gap-2">
                        <TrendingUp className="h-4 w-4 text-indigo-500" />
                        <span className="text-xs font-black uppercase tracking-widest text-slate-500">Activity Thread</span>
                      </div>
                  </div>
                  
                  <div className="flex-1 overflow-y-auto p-6 space-y-6">
                      {selectedTask.comments.length === 0 ? (
                        <div className="h-full flex flex-col items-center justify-center text-center p-8 opacity-40">
                          <MessageSquare className="h-10 w-10 mb-3 text-slate-400" />
                          <p className="text-xs font-bold uppercase tracking-widest text-slate-500">No updates yet</p>
                        </div>
                      ) : (
                        selectedTask.comments.map(comment => (
                          <div key={comment.id} className="flex flex-col gap-1.5 animate-in slide-in-from-bottom-2">
                            <div className="flex items-center gap-2">
                                <div className="h-6 w-6 rounded-full bg-indigo-100 dark:bg-indigo-900/50 flex items-center justify-center text-[9px] font-bold text-indigo-700">
                                  {comment.author_name.charAt(0)}
                                </div>
                                <span className="text-xs font-bold text-slate-900 dark:text-white">{comment.author_name}</span>
                                <span className="text-[10px] text-slate-400 font-medium">
                                  {formatDistanceToNow(new Date(comment.created_at), { addSuffix: true })}
                                </span>
                            </div>
                            <div className="bg-white dark:bg-zinc-800 p-3.5 rounded-2xl rounded-tl-none border border-slate-200 dark:border-zinc-700 shadow-sm ml-8">
                                <p className="text-sm text-slate-700 dark:text-zinc-300 leading-relaxed">{comment.content}</p>
                            </div>
                          </div>
                        ))
                      )}
                  </div>

                  <div className="p-4 bg-white dark:bg-zinc-900 border-t border-slate-200 dark:border-zinc-800">
                      <div className="relative flex shadow-sm rounded-2xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950 focus-within:ring-2 focus-within:ring-indigo-500 focus-within:border-indigo-500 transition-all overflow-hidden gap-2 p-2">
                        <textarea 
                          placeholder="Type an update or comment..."
                          className="w-full bg-transparent p-2 text-sm outline-none resize-none placeholder:text-slate-400"
                          rows={2}
                          value={commentText}
                          onChange={(e) => setCommentText(e.target.value)}
                        />
                        <div className="flex items-end shrink-0">
                            <Button 
                                size="icon" 
                                className="h-10 w-10 rounded-xl bg-indigo-600 hover:bg-indigo-700 shadow-md"
                                disabled={!commentText.trim() || addComment.isPending}
                                onClick={() => addComment.mutate({ id: selectedTask.id, content: commentText })}
                            >
                                {addComment.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                            </Button>
                        </div>
                      </div>
                  </div>
                </div>
              </>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center p-12 text-center opacity-70 bg-gradient-to-b from-slate-50 flex-col-reverse dark:bg-zinc-900">
                <p className="text-sm mt-3 font-medium text-slate-500">Select any task from the list to view its progression and communicate.</p>
                <h4 className="text-xl font-black text-slate-300 dark:text-zinc-700">Task Overview</h4>
                <div className="h-20 w-20 bg-white dark:bg-zinc-800 rounded-full shadow-sm flex items-center justify-center mb-6 border border-slate-100 dark:border-zinc-700">
                    <ChevronRight className="h-10 w-10 text-indigo-400" />
                </div>
              </div>
            )}
          </div>
      </div>
    </div>
  );
}
