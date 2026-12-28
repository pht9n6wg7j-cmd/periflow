import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Shell } from './components/Shell';
import { Analytics } from './features/Analytics';
import { CasePage } from './features/case/CasePage';
import { Home, Patients, Plan, SettingsPage, Tasks } from './features/pages';
import './styles/index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode><HashRouter><Routes><Route element={<Shell />}>
    <Route index element={<Home />} /><Route path="op-plan" element={<Plan />} /><Route path="patienten" element={<Patients />} /><Route path="aufgaben" element={<Tasks />} /><Route path="auswertungen" element={<Analytics />} /><Route path="einstellungen" element={<SettingsPage />} />
    <Route path="fall/:id" element={<CasePage />} /><Route path="fall/:id/phase/:n" element={<CasePage />} /><Route path="fall/:id/:section" element={<CasePage />} />
    <Route path="*" element={<Navigate to="/" replace />} />
  </Route></Routes></HashRouter></StrictMode>,
);
