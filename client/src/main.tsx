import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Layout, OwnerOnly } from './components/Layout';
import { AuthProvider } from './lib/auth';
import { ToastProvider } from './lib/toast';
import { ActivityPage } from './pages/ActivityPage';
import { LeadsPage } from './pages/LeadsPage';
import { LoginPage } from './pages/LoginPage';
import { TeamPage } from './pages/TeamPage';
import { TemplatesPage } from './pages/TemplatesPage';
import './styles.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route element={<Layout />}>
              <Route path="/leads" element={<LeadsPage />} />
              <Route path="/templates" element={<OwnerOnly><TemplatesPage /></OwnerOnly>} />
              <Route path="/team" element={<OwnerOnly><TeamPage /></OwnerOnly>} />
              <Route path="/activity" element={<OwnerOnly><ActivityPage /></OwnerOnly>} />
            </Route>
            <Route path="*" element={<Navigate to="/leads" replace />} />
          </Routes>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  </React.StrictMode>,
);
