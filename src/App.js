import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import './App.css';
import ErrorBoundary from './components/ErrorBoundary';
import { AuthProvider } from './context/AuthContext';
import { BorgAiProvider } from './context/BorgAiContext';
import { BorgsProvider } from './context/BorgsContext';
import { DislikesProvider } from './context/DislikesContext';
import { LikesProvider } from './context/LikesContext';
import { StudioPlaygroundProvider } from './context/StudioPlaygroundContext';
import HomePage from './pages/HomePage';
import AdminPage from './pages/admin/AdminPage';
import BorgAiPage from './pages/BorgAiPage';
import ForgotPasswordPage from './pages/ForgotPasswordPage';
import LoginPage from './pages/LoginPage';
import NotFoundPage from './pages/NotFoundPage';
import RegisterPage from './pages/RegisterPage';
import ResetPasswordPage from './pages/ResetPasswordPage';
import ReviewPage from './pages/ReviewPage';

const ROUTE_TITLES = {
  '/': 'BORGwithUS',
  '/borgai': 'BORG AI · BORGwithUS',
  '/borg-ai': 'BORG AI · BORGwithUS',
  '/login': 'Sign in · BORGwithUS',
  '/register': 'Create account · BORGwithUS',
  '/forgot-password': 'Forgot password · BORGwithUS',
  '/reset-password': 'Reset password · BORGwithUS',
  '/review': 'Review queue · BORGwithUS',
  '/admin': 'Admin · BORGwithUS',
};

function RouteEffects() {
  const { pathname, hash } = useLocation();

  useEffect(() => {
    const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
    document.title = ROUTE_TITLES[normalized] ?? 'Page not found · BORGwithUS';
  }, [pathname]);

  useEffect(() => {
    if (!hash) window.scrollTo(0, 0);
  }, [pathname, hash]);

  return null;
}

function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <RouteEffects />
        <AuthProvider>
          <BorgsProvider>
            <DislikesProvider>
              <LikesProvider>
                <BorgAiProvider>
                  <StudioPlaygroundProvider>
                    <div className="App">
                      <Routes>
                        <Route path="/" element={<HomePage />} />
                        <Route path="/borgai" element={<BorgAiPage />} />
                        <Route path="/borg-ai" element={<Navigate to="/borgai" replace />} />
                        <Route path="/login" element={<LoginPage />} />
                        <Route path="/register" element={<RegisterPage />} />
                        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                        <Route path="/reset-password" element={<ResetPasswordPage />} />
                        <Route path="/review" element={<ReviewPage />} />
                        <Route path="/admin" element={<AdminPage />} />
                        <Route path="*" element={<NotFoundPage />} />
                      </Routes>
                    </div>
                  </StudioPlaygroundProvider>
                </BorgAiProvider>
              </LikesProvider>
            </DislikesProvider>
          </BorgsProvider>
        </AuthProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}

export default App;
