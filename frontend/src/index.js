import React from 'react';
import ReactDOM from 'react-dom/client';
import './styles/tokens.css';
import './styles/base.css';
import './styles/components.css';
import './styles/shell.css';
import './styles/pages.css';
import './styles/auth.css';
import App from './App';
import './styles/art-direction.css';
import './styles/focus.css';

const root = ReactDOM.createRoot(document.getElementById('root'));
const previewPage = new URLSearchParams(window.location.search).get('preview');

if (process.env.NODE_ENV === 'development' && previewPage) {
  // Isolated visual review of authenticated workspaces, available in development only.
  import('./preview/PreviewApp').then(({ default: PreviewApp }) => {
    root.render(
      <React.StrictMode>
        <PreviewApp />
      </React.StrictMode>
    );
  });
} else {
  root.render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
}

if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/service-worker.js').catch(() => {
      console.warn('Northstar offline page could not be installed.');
    });
  });
}
