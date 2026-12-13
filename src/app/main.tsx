import React from 'react';
import { createRoot } from 'react-dom/client';
import { ClinicProvider } from '../state/clinicStore';
import App from './App';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ClinicProvider>
      <App />
    </ClinicProvider>
  </React.StrictMode>
);
