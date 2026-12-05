import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import './index.css';
import { seedDefaults } from './db';
import { startReminderService } from './services/notifications';
import { startGoogleSheetsAutoSync } from './services/googleSheetsSync';
import { getReminderSettings } from './repositories/reminders';

// Seed default data, then start reminders if enabled
seedDefaults().then(async () => {
  const settings = await getReminderSettings();
  if (settings?.enabled) {
    startReminderService();
  }
  startGoogleSheetsAutoSync();
}).catch(error => {
  console.error('App startup initialization failed:', error);
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
