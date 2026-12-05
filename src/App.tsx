import { Routes, Route } from 'react-router-dom';
import Layout from './components/Layout';
import Dashboard from './pages/Dashboard';
import HistoryPage from './pages/HistoryPage';
import Analytics from './pages/Analytics';
import ProfileSettings from './pages/ProfileSettings';
import NutrientsPage from './pages/NutrientsPage';
import CloudAuthGate from './components/CloudAuthGate';

export default function App() {
  return (
    <CloudAuthGate><Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="history" element={<HistoryPage />} />
        <Route path="analytics" element={<Analytics />} />
        <Route path="profile" element={<ProfileSettings />} />
        <Route path="nutrients" element={<NutrientsPage />} />
      </Route>
    </Routes></CloudAuthGate>
  );
}
