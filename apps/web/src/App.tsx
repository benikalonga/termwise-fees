import { Navigate, Route, Routes } from 'react-router-dom';
import { Layout, type NavItem } from './components/Layout';
import { useScope } from './hooks/useScope';
import { Billing } from './pages/Billing';
import { Clearance } from './pages/Clearance';
import { InvoicePage } from './pages/InvoicePage';
import { Receipts } from './pages/Receipts';
import { Settings } from './pages/Settings';
import { Students } from './pages/Students';
import { SyncIssues } from './pages/SyncIssues';

const NAV: NavItem[] = [
  { to: '/', label: 'Students', icon: '☰' },
  { to: '/billing', label: 'Term billing', icon: '⎙' },
  { to: '/receipts', label: 'Receipts', icon: '✓' },
  { to: '/clearance', label: 'Exam clearance', icon: '✎' },
  { to: '/device', label: 'Device & sync', icon: '⟳' },
];

export function App() {
  const { code } = useScope();
  return (
    <Layout title="Termwise" scope={code} nav={NAV}>
      <Routes>
        <Route path="/" element={<Students />} />
        <Route path="/billing" element={<Billing />} />
        <Route path="/invoice/:id" element={<InvoicePage />} />
        <Route path="/receipts" element={<Receipts />} />
        <Route path="/clearance" element={<Clearance />} />
        <Route path="/device" element={<><SyncIssues /><Settings /></>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  );
}
