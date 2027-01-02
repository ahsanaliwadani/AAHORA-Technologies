import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {ErrorBoundary, installGlobalChunkErrorRecovery} from './components/ErrorBoundary';
import './index.css';

installGlobalChunkErrorRecovery();

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
