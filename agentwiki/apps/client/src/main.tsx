import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

try {
  const initialRef = new URLSearchParams(window.location.search).get('ref')?.trim();
  if (initialRef && /^[A-Za-z0-9]{6,16}$/.test(initialRef)) {
    sessionStorage.setItem('agentwiki.unihub.referral_code', initialRef.toUpperCase());
  }
} catch {
  // Ignore storage access errors in restricted webviews.
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
