import { Route, Routes } from 'react-router-dom';
import { AddonProvider } from './context';
import StatusPage from './pages/StatusPage';
import AdminPage from './pages/AdminPage';
import Widget from './pages/Widget';

/**
 *   /               → page d'état (PUBLIQUE : aucune connexion requise)
 *   /admin          → incidents, surveillance, réglages (admin)
 *   /widget/banner  → bandeau du tableau de bord
 */
export default function App() {
  return (
    <AddonProvider>
      <Routes>
        <Route path="/" element={<StatusPage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="/widget/banner" element={<Widget />} />
        <Route path="*" element={<StatusPage />} />
      </Routes>
    </AddonProvider>
  );
}
