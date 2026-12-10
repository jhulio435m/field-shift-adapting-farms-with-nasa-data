import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { isLanguage, loadLanguage } from './localization';
import { BrowserRouter, Routes, Route } from 'react-router';
import './index.css';

async function start() {
  try {
    const saved = localStorage.getItem('yachaLanguage');
    if (isLanguage(saved)) await loadLanguage(saved);
  } catch { /* storage may be disabled */ }
  createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter><Routes><Route path="/*" element={<App />} /></Routes></BrowserRouter>
  </StrictMode>,
);

}
void start();
