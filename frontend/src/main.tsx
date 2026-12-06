import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { installChunkPreloadRecovery } from './app/preloadRecovery'
import { ErrorBoundary } from './components/ErrorBoundary'

installChunkPreloadRecovery()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary scope="app">
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
