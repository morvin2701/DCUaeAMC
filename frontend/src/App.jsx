// Routes of the app. Everything except /login sits inside <AppLayout> (sidebar + topbar)
// and requires a login (<RequireAuth>).
import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { ToastProvider } from './context/ToastContext.jsx';
import AppLayout from './components/layout/AppLayout.jsx';
import LoginPage from './pages/LoginPage.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import CustomersPage from './pages/CustomersPage.jsx';
import CustomerDetailPage from './pages/CustomerDetailPage.jsx';
import VouchersPage from './pages/VouchersPage.jsx';
import OutstandingPage from './pages/OutstandingPage.jsx';
import RemindersPage from './pages/RemindersPage.jsx';
import LeadsPage from './pages/LeadsPage.jsx';
import LeadDetailPage from './pages/LeadDetailPage.jsx';
// Reports pulls in the chart library, so it is loaded only when the page is opened
const ReportsPage = lazy(() => import('./pages/ReportsPage.jsx'));
import PartnersPage from './pages/PartnersPage.jsx';
import AccountStatementPage from './pages/AccountStatementPage.jsx';
import SettingsPage from './pages/SettingsPage.jsx';

function RequireAuth({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="spinner" />;
  return user ? children : <Navigate to="/login" replace />;
}

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route element={<RequireAuth><AppLayout /></RequireAuth>}>
              <Route path="/" element={<DashboardPage />} />
              <Route path="/customers" element={<CustomersPage />} />
              <Route path="/customers/:id" element={<CustomerDetailPage />} />
              <Route path="/vouchers" element={<VouchersPage />} />
              <Route path="/outstanding" element={<OutstandingPage />} />
              <Route path="/reminders" element={<RemindersPage />} />
              <Route path="/leads" element={<LeadsPage />} />
              <Route path="/leads/:id" element={<LeadDetailPage />} />
              <Route path="/reports" element={<Suspense fallback={<div className="spinner" />}><ReportsPage /></Suspense>} />
              <Route path="/partners" element={<PartnersPage />} />
              <Route path="/partners/:id/statement" element={<AccountStatementPage />} />
              <Route path="/settings" element={<SettingsPage />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </ToastProvider>
    </AuthProvider>
  );
}
