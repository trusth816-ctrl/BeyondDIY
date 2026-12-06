import { StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';

import Layout from './components/layout';
import { Loading } from './components/ui';
import { AuthProvider, isSuper, useAuth } from './lib/auth';
import Audit from './pages/admin/Audit';
import OfferEdit from './pages/admin/OfferEdit';
import Offers from './pages/admin/Offers';
import PlanEdit from './pages/admin/PlanEdit';
import Plans from './pages/admin/Plans';
import Settings from './pages/admin/Settings';
import Staff from './pages/admin/Staff';
import ConcernDetail from './pages/ConcernDetail';
import Concerns from './pages/Concerns';
import Disputes from './pages/Disputes';
import Home from './pages/Home';
import Lookup from './pages/Lookup';
import Mfa from './pages/Mfa';
import NotStaff from './pages/NotStaff';
import Reviews from './pages/Reviews';
import SignIn from './pages/SignIn';
import Suspensions from './pages/Suspensions';
import Verification from './pages/Verification';
import './styles.css';

/** Super admin pages: hidden from other roles here, and refused by the database anyway. */
function SuperOnly({ children }: { children: ReactNode }) {
  const { staff } = useAuth();
  return isSuper(staff) ? <>{children}</> : <Navigate to="/" replace />;
}

function App() {
  const { stage } = useAuth();
  if (stage === 'loading') return <main className="login"><Loading /></main>;
  if (stage === 'signed_out') return <SignIn />;
  if (stage === 'not_staff') return <NotStaff />;
  if (stage === 'mfa_enrol' || stage === 'mfa_verify') return <Mfa />;
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="concerns" element={<Concerns />} />
        <Route path="concerns/:id" element={<ConcernDetail />} />
        <Route path="suspensions" element={<Suspensions />} />
        <Route path="verification" element={<Verification />} />
        <Route path="reviews" element={<Reviews />} />
        <Route path="disputes" element={<Disputes />} />
        <Route path="lookup" element={<Lookup />} />
        <Route path="admin/plans" element={<SuperOnly><Plans /></SuperOnly>} />
        <Route path="admin/plans/:code" element={<SuperOnly><PlanEdit /></SuperOnly>} />
        <Route path="admin/offers" element={<SuperOnly><Offers /></SuperOnly>} />
        <Route path="admin/offers/:id" element={<SuperOnly><OfferEdit /></SuperOnly>} />
        <Route path="admin/settings" element={<SuperOnly><Settings /></SuperOnly>} />
        <Route path="admin/staff" element={<SuperOnly><Staff /></SuperOnly>} />
        <Route path="admin/audit" element={<SuperOnly><Audit /></SuperOnly>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <BrowserRouter>
        <AuthProvider>
          <App />
        </AuthProvider>
      </BrowserRouter>
    </StrictMode>,
  );
}
