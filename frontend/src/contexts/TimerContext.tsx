/**
 * TimerContext — global timer state shared between TimerWidget + TimesheetPage
 *
 * When the timer stops, it emits `timerEntry` with { date, hours } so the
 * TimesheetPage can accumulate the tracked time into that day's total.
 */
import { createContext, useContext, useState, useEffect, useCallback, useRef, ReactNode } from 'react';
import { format } from 'date-fns';

interface TimerEntry {
  date: string;   // YYYY-MM-DD
  hours: number;  // decimal hours
  seconds: number;
}

interface TimerContextValue {
  status: 'idle' | 'running' | 'paused';
  seconds: number;
  start: () => void;
  pause: () => void;
  stop: () => TimerEntry | null; // returns the logged entry or null if 0 seconds
  formatTime: (s: number) => string;
  lastEntry: TimerEntry | null;
  clearLastEntry: () => void;
}

const TimerContext = createContext<TimerContextValue | null>(null);

export function TimerProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<'idle' | 'running' | 'paused'>('idle');
  const [seconds, setSeconds] = useState(0);
  const [startDate, setStartDate] = useState<string | null>(null);
  const [lastEntry, setLastEntry] = useState<TimerEntry | null>(null);
  const intervalRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    if (status === 'running') {
      intervalRef.current = setInterval(() => setSeconds(s => s + 1), 1000);
    } else {
      if (intervalRef.current) clearInterval(intervalRef.current);
    }
    return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
  }, [status]);

  const formatTime = useCallback((totalSecs: number) => {
    const h = Math.floor(totalSecs / 3600);
    const m = Math.floor((totalSecs % 3600) / 60);
    const s = totalSecs % 60;
    return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  }, []);

  const start = useCallback(() => {
    if (!startDate) setStartDate(format(new Date(), 'yyyy-MM-dd'));
    setStatus('running');
  }, [startDate]);

  const pause = useCallback(() => setStatus('paused'), []);

  const stop = useCallback((): TimerEntry | null => {
    if (seconds === 0) {
      setStatus('idle');
      return null;
    }
    const entry: TimerEntry = {
      date: startDate || format(new Date(), 'yyyy-MM-dd'),
      hours: Math.round((seconds / 3600) * 100) / 100,
      seconds,
    };
    setLastEntry(entry);
    setStatus('idle');
    setSeconds(0);
    setStartDate(null);
    return entry;
  }, [seconds, startDate]);

  const clearLastEntry = useCallback(() => setLastEntry(null), []);

  return (
    <TimerContext.Provider value={{ status, seconds, start, pause, stop, formatTime, lastEntry, clearLastEntry }}>
      {children}
    </TimerContext.Provider>
  );
}

export function useTimer() {
  const ctx = useContext(TimerContext);
  if (!ctx) throw new Error('useTimer must be used within TimerProvider');
  return ctx;
}
