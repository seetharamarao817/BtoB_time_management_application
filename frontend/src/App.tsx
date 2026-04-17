import { Routes, Route, Navigate } from 'react-router-dom';
import { AppLayout } from './components/layout/AppLayout';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { SetPasswordModal } from './components/auth/SetPasswordModal';
import { useUser } from './contexts/UserContext';

// Pages
import { LoginPage } from './pages/LoginPage';
import { PendingApprovalPage } from './pages/PendingApprovalPage';
import { DashboardPage } from './pages/DashboardPage';
import { TimesheetPage } from './pages/TimesheetPage';
import { ApprovalsPage } from './pages/ApprovalsPage';
import { SettingsPage } from './pages/SettingsPage';
import { AdminConsole } from './pages/admin/AdminConsole';
import { ProjectsPage } from './pages/ProjectsPage';
import TasksPage from './pages/TasksPage';
import { ChatPage } from './pages/ChatPage';

function AppRoutes() {
  const { needsPassword, profile } = useUser();

  // Show set-password modal on top of everything when needed
  const showPasswordModal = needsPassword && profile?.account_status === 'active';

  return (
    <>
      {showPasswordModal && <SetPasswordModal />}
      <Routes>
        {/* Public */}
        <Route path="/login" element={<LoginPage />} />
        <Route path="/pending" element={<PendingApprovalPage />} />

        {/* App shell — all protected routes live inside */}
        <Route element={<AppLayout />}>
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          <Route path="/dashboard" element={
            <ProtectedRoute>
              <DashboardPage />
            </ProtectedRoute>
          } />
          <Route path="/timesheet" element={
            <ProtectedRoute>
              <TimesheetPage />
            </ProtectedRoute>
          } />
          <Route path="/tasks" element={
            <ProtectedRoute>
              <TasksPage />
            </ProtectedRoute>
          } />
          <Route path="/projects" element={
            <ProtectedRoute>
              <ProjectsPage />
            </ProtectedRoute>
          } />
          <Route path="/chat" element={
            <ProtectedRoute>
              <ChatPage />
            </ProtectedRoute>
          } />

          {/* Manager + Admin */}
          <Route path="/approvals" element={
            <ProtectedRoute requireManager>
              <ApprovalsPage />
            </ProtectedRoute>
          } />

          {/* Admin only */}
          <Route path="/admin" element={
            <ProtectedRoute requireAdmin>
              <AdminConsole />
            </ProtectedRoute>
          } />

          <Route path="/settings" element={
            <ProtectedRoute>
              <SettingsPage />
            </ProtectedRoute>
          } />

          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Route>
      </Routes>
    </>
  );
}

function App() {
  return <AppRoutes />;
}

export default App;
