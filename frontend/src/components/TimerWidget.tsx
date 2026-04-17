import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/ui/button';
import { Play, Pause, Square, Clock, ExternalLink } from 'lucide-react';
import { toast } from 'sonner';
import { useTimer } from '@/contexts/TimerContext';

export function TimerWidget() {
  const { status, seconds, start, pause, stop, formatTime, lastEntry, clearLastEntry } = useTimer();
  const [pipWindow, setPipWindow] = useState<Window | null>(null);

  // When timer stops and entry is ready, show toast
  useEffect(() => {
    if (lastEntry && lastEntry.hours > 0) {
      toast.success(
        `⏱ ${formatTime(lastEntry.seconds)} tracked — time added to ${lastEntry.date}. Open Timesheet to add project details.`,
        { duration: 5000 }
      );
      clearLastEntry();
    }
  }, [lastEntry, formatTime, clearLastEntry]);

  const handleStart = async () => {
    start();
    if (!pipWindow && 'documentPictureInPicture' in window) {
      setTimeout(() => togglePiP(), 10);
    }
  };

  const handleStop = () => {
    const entry = stop();
    if (!entry) return;
    if (pipWindow) pipWindow.close();
  };

  const togglePiP = async () => {
    if (pipWindow) { pipWindow.close(); return; }
    if (!('documentPictureInPicture' in window)) {
      toast.error('Floating window not supported in this browser.');
      return;
    }
    try {
      // @ts-ignore
      const pip = await window.documentPictureInPicture.requestWindow({ width: 260, height: 90 });
      [...document.styleSheets].forEach(ss => {
        try {
          const css = [...ss.cssRules].map(r => r.cssText).join('');
          const style = document.createElement('style');
          style.textContent = css;
          pip.document.head.appendChild(style);
        } catch {
          const link = document.createElement('link');
          link.rel = 'stylesheet';
          link.href = ss.href || '';
          pip.document.head.appendChild(link);
        }
      });
      if (document.documentElement.classList.contains('dark')) {
        pip.document.documentElement.classList.add('dark');
      }
      pip.document.body.className = 'bg-white dark:bg-zinc-950 flex items-center justify-center h-screen';
      pip.document.body.style.cssText = 'margin:0;padding:0;';
      setPipWindow(pip);
      pip.addEventListener('pagehide', () => setPipWindow(null));
    } catch (e) { console.error(e); }
  };

  const pipUI = (
    <div className={`flex items-center justify-between w-full h-full px-5 border-l-4 ${status === 'running' ? 'border-emerald-500' : 'border-amber-500 '} bg-gradient-to-r from-slate-50 to-white dark:from-zinc-900 dark:to-zinc-950`}>
      <div className="flex flex-col">
        <span className="text-[9px] uppercase tracking-wider text-slate-400 font-bold">Track Time</span>
        <span className="font-mono font-black text-2xl text-slate-800 dark:text-slate-100 tracking-tighter">{formatTime(seconds)}</span>
      </div>
      <div className="flex items-center gap-2">
        {status !== 'running' ? (
          <Button size="icon" variant="ghost" className="h-9 w-9 rounded-full bg-emerald-500 text-white hover:bg-emerald-600" onClick={handleStart}>
            <Play className="h-4 w-4 fill-current ml-0.5" />
          </Button>
        ) : (
          <Button size="icon" variant="ghost" className="h-9 w-9 rounded-full bg-amber-500 text-white hover:bg-amber-600" onClick={pause}>
            <Pause className="h-4 w-4 fill-current" />
          </Button>
        )}
        <Button size="icon" variant="ghost" className="h-9 w-9 rounded-full bg-slate-100 dark:bg-zinc-800 text-slate-500 hover:bg-red-500 hover:text-white transition-all" onClick={handleStop} disabled={status === 'idle'}>
          <Square className="h-3 w-3 fill-current" />
        </Button>
      </div>
    </div>
  );

  return (
    <>
      <div className={`flex items-center gap-2 px-3 py-1.5 rounded-full border shadow-sm transition-all group ${
        status === 'running'
          ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 ring-2 ring-emerald-400/30'
          : 'bg-slate-100 dark:bg-zinc-800/50 border-slate-200 dark:border-zinc-800 hover:bg-slate-200 dark:hover:bg-zinc-800'
      }`}>
        <Clock className={`w-4 h-4 ${status === 'running' ? 'text-emerald-500 animate-[pulse_1.5s_infinite]' : 'text-slate-500 dark:text-zinc-400'}`} />
        <span className={`font-mono text-sm font-semibold w-[65px] ${status === 'running' ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-700 dark:text-slate-300'}`}>
          {formatTime(seconds)}
        </span>

        <div className="flex items-center gap-1 border-l border-slate-300 dark:border-zinc-700 pl-1 ml-1 opacity-70 group-hover:opacity-100 transition-opacity">
          {status !== 'running' ? (
            <button className="p-1 text-emerald-600 hover:bg-emerald-100 dark:hover:bg-emerald-900/20 rounded-full transition-colors" onClick={handleStart}>
              <Play className="h-3.5 w-3.5 fill-current" />
            </button>
          ) : (
            <button className="p-1 text-amber-600 hover:bg-amber-100 dark:hover:bg-amber-900/20 rounded-full transition-colors" onClick={pause}>
              <Pause className="h-3.5 w-3.5 fill-current" />
            </button>
          )}
          {status !== 'idle' && (
            <button className="p-1 text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-full transition-colors" onClick={handleStop} title="Stop & log">
              <Square className="h-3 w-3 fill-current" />
            </button>
          )}
          <button className="p-1 text-slate-400 hover:text-indigo-600 transition-colors" onClick={togglePiP} title="Pop out timer">
            <ExternalLink className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {pipWindow && createPortal(pipUI, pipWindow.document.body)}
    </>
  );
}
