import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from '@/contexts/auth'
import { ProtectedRoute } from '@/layouts/ProtectedRoute'
import { AppShell } from '@/layouts/AppShell'
import { LoadingState } from './components/AsyncState'
import { ContextualCursor } from './components/ContextualCursor'
import { ToastViewport } from './components/ToastViewport'

const LoginPage = lazy(() =>
  import('./pages/LoginPage').then((module) => ({ default: module.LoginPage })),
)
const TodayPage = lazy(() =>
  import('./pages/TodayPage').then((module) => ({ default: module.TodayPage })),
)
const TasksPage = lazy(() =>
  import('./pages/TasksPage').then((module) => ({ default: module.TasksPage })),
)
const ReviewPage = lazy(() =>
  import('./pages/ReviewPage').then((module) => ({
    default: module.ReviewPage,
  })),
)
const TrendsPage = lazy(() =>
  import('./pages/TrendsPage').then((module) => ({
    default: module.TrendsPage,
  })),
)

function PageFallback() {
  return (
    <div className="route-fallback">
      <LoadingState label="正在展开页面" />
    </div>
  )
}

function App() {
  return (
    <BrowserRouter>
      <ContextualCursor />
      <ToastViewport />
      <AuthProvider>
        <Suspense fallback={<PageFallback />}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route element={<ProtectedRoute />}>
              <Route element={<AppShell />}>
                <Route path="/today" element={<TodayPage />} />
                <Route path="/tasks" element={<TasksPage />} />
                <Route path="/review" element={<ReviewPage />} />
                <Route path="/trends" element={<TrendsPage />} />
              </Route>
            </Route>
            <Route path="*" element={<Navigate to="/today" replace />} />
          </Routes>
        </Suspense>
      </AuthProvider>
    </BrowserRouter>
  )
}

export default App
