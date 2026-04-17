import { useState, useEffect, useRef } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useApi } from '@/lib/api';
import { MessageSquare, Send, Plus, Loader2, Bot, User as UserIcon, Settings, Hexagon, Database, ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { format } from 'date-fns';
import { Badge } from '@/components/ui/badge';

type Message = {
    id: string;
    role: string;
    content: string;
    provider: string;
    created_at: string;
    tokens_used: number;
    time_taken: number;
};

type Session = {
    id: string;
    title: string;
    created_at: string;
};

export function ChatPage() {
    const api = useApi();
    const queryClient = useQueryClient();
    const [activeSession, setActiveSession] = useState<string | null>(null);
    const [input, setInput] = useState('');
    const [selectedProject, setSelectedProject] = useState<string>('');
    const [selectedModel, setSelectedModel] = useState<string>('');
    const [apiKey, setApiKey] = useState<string>('');
    
    const messagesEndRef = useRef<HTMLDivElement>(null);

    // Fetch projects for context selection
    const { data: projects = [] } = useQuery({
        queryKey: ['projects'],
        queryFn: async () => {
            const resp = await api.get('/projects/');
            return resp.data;
        }
    });

    // Fetch chat history
    const { data: sessions = [], isLoading: isLoadingSessions } = useQuery<Session[]>({
        queryKey: ['chat', 'sessions'],
        queryFn: async () => {
            const res = await api.get('/chat/sessions');
            return res.data;
        }
    });

    // Create session
    const createSession = useMutation({
        mutationFn: async () => {
            const res = await api.post('/chat/sessions', { title: 'New Chat' });
            return res.data;
        },
        onSuccess: (data) => {
            queryClient.invalidateQueries({ queryKey: ['chat', 'sessions'] });
            setActiveSession(data.id);
        }
    });

    // Fetch active session messages
    const { data: messages = [], isLoading: isLoadingMessages } = useQuery<Message[]>({
        queryKey: ['chat', 'sessions', activeSession, 'messages'],
        queryFn: async () => {
            if (!activeSession) return [];
            const res = await api.get(`/chat/sessions/${activeSession}/messages`);
            return res.data;
        },
        enabled: !!activeSession,
    });

    // Send Message
    const sendMessage = useMutation({
        mutationFn: async (content: string) => {
            if (!activeSession) return;
            const res = await api.post(`/chat/sessions/${activeSession}/message`, {
                content,
                project_id: selectedProject || null,
                model: selectedModel || null
            });
            return res.data;
        },
        onMutate: async (content) => {
            if (!activeSession) return;
            await queryClient.cancelQueries({ queryKey: ['chat', 'sessions', activeSession, 'messages'] });
            const prevMessages = queryClient.getQueryData<Message[]>(['chat', 'sessions', activeSession, 'messages']);
            
            // Optimistically update UI
            const tempUserMessage: Message = {
                id: 'temp-' + Date.now(),
                role: 'user',
                content,
                provider: 'user',
                created_at: new Date().toISOString(),
                tokens_used: 0,
                time_taken: 0
            };
            queryClient.setQueryData(['chat', 'sessions', activeSession, 'messages'], old => [...(old as any[] || []), tempUserMessage]);
            return { prevMessages };
        },
        onSuccess: () => {
            // Update messages with actual response
            queryClient.invalidateQueries({ queryKey: ['chat', 'sessions', activeSession, 'messages'] });
            queryClient.invalidateQueries({ queryKey: ['chat', 'sessions'] }); // Title might have changed
        },
        onError: (_err, _variables, context) => {
            if (context?.prevMessages) {
                queryClient.setQueryData(['chat', 'sessions', activeSession, 'messages'], context.prevMessages);
            }
        }
    });

    useEffect(() => {
        if (sessions.length > 0 && !activeSession) {
            setActiveSession(sessions[0].id);
        } else if (sessions.length === 0 && !isLoadingSessions && !createSession.isPending) {
            createSession.mutate();
        }
    }, [sessions, isLoadingSessions]);

    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages, sendMessage.isPending]);


    const handleSend = () => {
        if (!input.trim() || !activeSession || sendMessage.isPending) return;
        sendMessage.mutate(input.trim());
        setInput('');
    };

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            handleSend();
        }
    };


    return (
        <div className="flex h-full gap-6 max-h-[85vh] animate-in fade-in zoom-in-95 duration-500 relative">
            
            {/* Sidebar (History) */}
            <div className="hidden lg:flex flex-col w-72 bg-slate-50 dark:bg-zinc-900/50 border border-slate-200 dark:border-zinc-800 rounded-2xl overflow-hidden shrink-0 shadow-sm">
                <div className="p-4 bg-white dark:bg-zinc-900 border-b border-slate-200 dark:border-zinc-800 flex justify-between items-center z-10">
                    <div className="flex items-center gap-2">
                        <div className="bg-indigo-100 dark:bg-indigo-900/50 p-1.5 rounded-lg text-indigo-600 dark:text-indigo-400">
                             <Hexagon className="w-5 h-5 fill-current opacity-20" />
                        </div>
                        <span className="font-bold tracking-tight">RAG Copilot</span>
                    </div>
                </div>
                <div className="p-3">
                     <Button 
                        onClick={() => createSession.mutate()} 
                        className="w-full justify-start bg-indigo-600 hover:bg-indigo-700 shadow-sm transition-all"
                     >
                        <Plus className="w-4 h-4 mr-2" /> New Chat
                    </Button>
                </div>
                <div className="flex-1 overflow-y-auto p-3 space-y-1 custom-scrollbar">
                    {sessions.map(session => (
                        <button
                            key={session.id}
                            onClick={() => setActiveSession(session.id)}
                            className={`w-full text-left p-3 rounded-xl transition-all flex items-center gap-3 group ${
                                activeSession === session.id 
                                    ? 'bg-white dark:bg-zinc-800 border-indigo-100 dark:border-indigo-900/30 border shadow-sm ring-1 ring-indigo-500/10' 
                                    : 'hover:bg-slate-200/50 dark:hover:bg-zinc-800/50 border border-transparent'
                            }`}
                        >
                            <MessageSquare className={`w-4 h-4 shrink-0 transition-colors ${activeSession === session.id ? 'text-indigo-500' : 'text-slate-400 group-hover:text-slate-600 dark:group-hover:text-slate-300'}`} />
                            <div className="flex-1 truncate">
                                <p className={`truncate text-sm font-medium ${activeSession === session.id ? 'text-indigo-900 dark:text-indigo-100' : 'text-slate-700 dark:text-slate-300'}`}>
                                    {session.title}
                                </p>
                                <p className="text-[10px] text-slate-400 mt-0.5 font-medium">
                                    {format(new Date(session.created_at), 'MMM d, h:mm a')}
                                </p>
                            </div>
                        </button>
                    ))}
                    {sessions.length === 0 && !isLoadingSessions && (
                         <div className="text-center p-4 text-xs text-slate-400">No chat history</div>
                    )}
                </div>
            </div>

            {/* Main Chat Area */}
            <div className="flex-1 flex flex-col bg-white dark:bg-zinc-900/50 border border-slate-200 dark:border-zinc-800 rounded-2xl overflow-hidden shadow-lg relative">
                
                {/* Header configuration */}
                <div className="h-16 border-b border-slate-200 dark:border-zinc-800 bg-slate-50/50 dark:bg-zinc-900 flex items-center px-6 justify-between shrink-0">
                    <div className="flex items-center gap-3">
                         <div className="bg-indigo-600 p-2 rounded-xl text-white shadow-md shadow-indigo-600/20">
                             <img src="/placeholder.svg" alt="AI Icon" style={{display: 'none'}} />
                             <Bot className="w-5 h-5" />
                         </div>
                         <div>
                             <h2 className="font-bold text-lg leading-none">Intelligent Assistant</h2>
                             <p className="text-xs text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-1 mt-1">
                                 <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span> Online
                             </p>
                         </div>
                    </div>

                    <div className="flex items-center gap-4">
                        {/* Scope Selector */}
                        <div className="hidden sm:flex items-center gap-2 bg-white dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 rounded-xl px-3 py-1.5 shadow-sm">
                            <Database className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                            <select 
                                value={selectedProject} 
                                onChange={e => setSelectedProject(e.target.value)}
                                className="bg-transparent text-sm font-medium text-slate-700 dark:text-slate-200 focus:outline-none min-w-[120px] max-w-[200px]"
                            >
                                <option value="">Global Context</option>
                                <optgroup label="Projects">
                                    {projects.map((p: any) => (
                                        <option key={p.id} value={p.id}>{p.name}</option>
                                    ))}
                                </optgroup>
                            </select>
                        </div>
                        
                        {/* Model Selector */}
                        <div className="hidden md:flex items-center gap-2 bg-white dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 rounded-xl px-3 py-1.5 shadow-sm">
                            <Settings className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <select 
                                value={selectedModel} 
                                onChange={e => setSelectedModel(e.target.value)}
                                className="bg-transparent text-xs font-medium text-slate-600 dark:text-slate-300 focus:outline-none w-28 appearance-none"
                            >
                                <option value="">Auto Select</option>
                                <option value="openai/gpt-3.5-turbo">GPT-3.5 (Fast)</option>
                                <option value="meta-llama/llama-3.3-70b-instruct:free">Llama 3 (Free)</option>
                            </select>
                            <ChevronDown className="w-3 h-3 text-slate-400 shrink-0 pointer-events-none -ml-5" />
                        </div>

                        {/* API Key Input */}
                        <div className="hidden lg:flex items-center gap-2 bg-white dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 rounded-xl px-3 py-1.5 shadow-sm">
                            <input 
                                type="password" 
                                placeholder="Custom API Key (Local)" 
                                value={apiKey} 
                                onChange={(e) => setApiKey(e.target.value)}
                                className="bg-transparent text-xs font-medium text-slate-900 border-none px-2 focus:outline-none w-36 py-1 dark:text-white"
                            />
                        </div>
                    </div>
                </div>

                {/* Messages Array */}
                <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-6 scroll-smooth bg-[url('/grid.svg')] bg-center [mask-image:linear-gradient(180deg,white,rgba(255,255,255,0))]">
                    {!activeSession ? (
                         <div className="flex flex-col items-center justify-center h-full text-slate-400 dark:text-zinc-500">
                             <Hexagon className="w-16 h-16 mb-4 opacity-20" />
                             <p>Select or create a chat to begin</p>
                         </div>
                    ) : messages.length === 0 && !isLoadingMessages ? (
                        <div className="flex flex-col items-center justify-center h-full text-center max-w-sm mx-auto">
                             <div className="w-20 h-20 bg-indigo-50 dark:bg-indigo-900/20 rounded-full flex items-center justify-center mb-6 ring-8 ring-white dark:ring-zinc-900 shadow-xl">
                                 <Bot className="w-10 h-10 text-indigo-500" />
                             </div>
                             <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-2">How can I assist you?</h3>
                             <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed mb-8">
                                 I can help answer questions based on your organization's global documents or project-specific data. Select a project scope above!
                             </p>
                             <div className="flex flex-wrap gap-2 justify-center">
                                 <Badge variant="outline" className="cursor-pointer hover:bg-slate-100" onClick={() => setInput("What are the project deliverables?")}>Project Deliverables</Badge>
                                 <Badge variant="outline" className="cursor-pointer hover:bg-slate-100" onClick={() => setInput("Summarize my tasks for this week.")}>Summarize Tasks</Badge>
                             </div>
                        </div>
                    ) : (
                        messages.map((msg, idx) => {
                            const isUser = msg.role === 'user';
                            const showProvider = !isUser && msg.provider && msg.provider !== 'system' && msg.provider !== 'user';
                            
                            return (
                                <div key={msg.id || idx} className={`flex ${isUser ? 'justify-end' : 'justify-start'} group animate-in slide-in-from-bottom-2 duration-300`}>
                                    <div className={`flex gap-4 max-w-[85%] ${isUser ? 'flex-row-reverse' : 'flex-row'}`}>
                                        
                                        <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 shadow-sm mt-1 border ${
                                            isUser 
                                                ? 'bg-white dark:bg-zinc-800 border-slate-200 dark:border-zinc-700' 
                                                : 'bg-indigo-600 border-indigo-700'
                                        }`}>
                                            {isUser ? <UserIcon className="w-4 h-4 text-slate-600 dark:text-zinc-300" /> : <Bot className="w-4 h-4 text-white" />}
                                        </div>

                                        <div className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
                                            <div className={`px-5 py-3.5 rounded-2xl shadow-sm text-sm whitespace-pre-wrap leading-relaxed ${
                                                isUser 
                                                    ? 'bg-slate-900 text-white dark:bg-indigo-600 rounded-tr-sm' 
                                                    : 'bg-white border text-slate-900 font-medium dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-100 rounded-tl-sm'
                                            }`}>
                                                {isUser ? (
                                                    msg.content
                                                ) : (
                                                    <div className="prose prose-sm prose-slate dark:prose-invert max-w-none">
                                                        <ReactMarkdown remarkPlugins={[remarkGfm]}>
                                                            {msg.content}
                                                        </ReactMarkdown>
                                                    </div>
                                                )}
                                            </div>
                                            
                                            {/* Meta data for assistant */}
                                            {showProvider && (
                                                <div className="flex items-center gap-3 mt-2 text-[10px] font-medium text-slate-400 px-1 opacity-0 group-hover:opacity-100 mb-1 transition-opacity">
                                                    <span className="flex items-center gap-1 bg-slate-100 dark:bg-zinc-800 px-1.5 py-0.5 rounded border border-slate-200 dark:border-zinc-700">
                                                        <Settings className="w-3 h-3" />
                                                        {msg.provider}
                                                    </span>
                                                    {msg.time_taken > 0 && <span className="text-slate-300">• {msg.time_taken}s</span>}
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            );
                        })
                    )}
                    
                    {sendMessage.isPending && (
                        <div className="flex justify-start animate-in slide-in-from-bottom-2">
                             <div className="flex gap-4 max-w-[80%]">
                                  <div className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 shadow-sm mt-1 bg-indigo-600 border border-indigo-700">
                                      <Bot className="w-4 h-4 text-white" />
                                  </div>
                                  <div className="px-5 py-3.5 rounded-2xl bg-white border border-slate-200 dark:bg-zinc-800 dark:border-zinc-700 shadow-sm rounded-tl-sm flex items-center gap-2">
                                       <span className="w-1.5 h-1.5 bg-indigo-500 rounded-full animate-bounce" style={{animationDelay: '0ms'}}></span>
                                       <span className="w-1.5 h-1.5 bg-indigo-500 rounded-full animate-bounce" style={{animationDelay: '150ms'}}></span>
                                       <span className="w-1.5 h-1.5 bg-indigo-500 rounded-full animate-bounce" style={{animationDelay: '300ms'}}></span>
                                  </div>
                             </div>
                        </div>
                    )}
                    <div ref={messagesEndRef} className="h-4" />
                </div>

                {/* Input Area */}
                <div className="p-4 bg-white dark:bg-zinc-900 border-t border-slate-200 dark:border-zinc-800">
                    <div className="relative max-w-4xl mx-auto flex items-end gap-3 bg-slate-50 dark:bg-zinc-800/80 p-2 pl-4 rounded-3xl border border-slate-200 dark:border-zinc-700 shadow-sm focus-within:ring-2 focus-within:ring-indigo-500/20 focus-within:border-indigo-300 transition-all">
                        <textarea
                            value={input}
                            onChange={(e) => setInput(e.target.value)}
                            onKeyDown={handleKeyDown}
                            placeholder="Ask anything based on the documents..."
                            className="w-full max-h-32 min-h-[44px] bg-transparent resize-none outline-none py-3 text-sm text-slate-700 dark:text-zinc-200 placeholder:text-slate-400 placeholder:font-medium disabled:opacity-50"
                            rows={1}
                            disabled={!activeSession}
                        />
                        <button
                            onClick={handleSend}
                            disabled={!input.trim() || !activeSession || sendMessage.isPending}
                            className={`p-3 rounded-full shrink-0 transition-all ${
                                input.trim() && activeSession && !sendMessage.isPending
                                    ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30 hover:bg-indigo-700 hover:scale-105 active:scale-95'
                                    : 'bg-slate-200 text-slate-400 dark:bg-zinc-700 dark:text-zinc-500'
                            }`}
                        >
                            {sendMessage.isPending ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
                        </button>
                    </div>
                    <div className="text-center mt-3">
                        <p className="text-[10px] font-medium text-slate-400">Responses are generated by AI. Check uploaded documents for facts.</p>
                    </div>
                </div>
            </div>
        </div>
    );
}
