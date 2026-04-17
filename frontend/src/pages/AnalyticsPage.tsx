export function AnalyticsPage() {
  return (
    <div className="flex flex-col gap-6">
      <h2 className="text-3xl font-bold tracking-tight">Analytics</h2>
      <p className="text-muted-foreground">Productivity insights and AI analysis.</p>
      <div className="border border-dashed rounded-xl h-64 flex items-center justify-center bg-gray-50 dark:bg-zinc-900/50">
        <span className="text-muted-foreground">Charts and Context Switching Engine Data</span>
      </div>
    </div>
  );
}
