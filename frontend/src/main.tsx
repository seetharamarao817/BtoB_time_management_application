import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.tsx';
import { AppProviders } from './providers.tsx';
import './index.css';
import { Toaster } from './components/ui/sonner';

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <AppProviders>
      <App />
      <Toaster />
    </AppProviders>
  </React.StrictMode>
);
