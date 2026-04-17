export function ApprovalsPage() {
  return (
    <div className="flex flex-col gap-6">
      <h2 className="text-3xl font-bold tracking-tight">Approvals</h2>
      <p className="text-muted-foreground">Review and approve team timesheets.</p>
      <div className="border border-dashed rounded-xl h-64 flex items-center justify-center bg-gray-50 dark:bg-zinc-900/50">
        <span className="text-muted-foreground">Manager Approval Workflow Table</span>
      </div>
    </div>
  );
}
