import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './app/AuthContext'
import { ProtectedRoute } from './app/ProtectedRoute'
import { AppShell } from './app/AppShell'
import { LoginPage } from './pages/LoginPage'
import { TodayPage } from './pages/TodayPage'
import { TasksPage } from './pages/TasksPage'
import { ReviewPage } from './pages/ReviewPage'
import { TrendsPage } from './pages/TrendsPage'

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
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
      </AuthProvider>
    </BrowserRouter>
  )
}

export default App
