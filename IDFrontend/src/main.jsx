import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import './components/mobile/pinterest-storefront.css';
import './styles/public-storefront.css';
import './styles/pinterest-responsive-2026.css';
import { FavoritesProvider } from './context/FavoritesContext';
import ErrorBoundary from './components/common/ErrorBoundary';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary>
      <FavoritesProvider>
        <App />
      </FavoritesProvider>
    </ErrorBoundary>
  </React.StrictMode>
);
