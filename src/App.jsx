import { Toaster } from "@/components/ui/toaster"
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClientInstance } from '@/lib/query-client'
import { BrowserRouter as Router, Route, Routes, Navigate } from 'react-router-dom';
import PageNotFound from './lib/PageNotFound';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import UserNotRegisteredError from '@/components/UserNotRegisteredError';
import ScrollToTop from './components/ScrollToTop';
import ProtectedRoute from '@/components/ProtectedRoute';
import { canAccessProfessionalPathway } from '@/lib/roleUtils';
import Login from './pages/Login';
import Register from './pages/Register';
import ForgotPassword from './pages/ForgotPassword';
import ResetPassword from './pages/ResetPassword';

// Pages
import Layout from './components/Layout';
import Home from './pages/Home';
import LearningHome from './pages/LearningHome';
import LearningProtocolCenter from './pages/LearningProtocolCenter';
import LearningProtocolStart from './pages/LearningProtocolStart';
import LearningProtocolUpload from './pages/LearningProtocolUpload';
import LearningProtocolScoring from './pages/LearningProtocolScoring';
import LearningProtocolComparison from './pages/LearningProtocolComparison';
import LearningPracticeSetup from './pages/LearningPracticeSetup';
import LearningItemPractice from './pages/LearningItemPractice';
import LearningSessionSummary from './pages/LearningSessionSummary';
import LearningAttemptReview from './pages/LearningAttemptReview';
import AssessmentsList from './pages/AssessmentsList';
import NewAssessment from './pages/NewAssessment';
import AssessmentIntake from './pages/AssessmentIntake';
import FileUpload from './pages/FileUpload';
import PreviewValidation from './pages/PreviewValidation';
import ManualEntry from './pages/ManualEntry';
import AssessmentView from './pages/AssessmentView';
import KnowledgeBase from './pages/KnowledgeBase';
import ScoringReview from './pages/ScoringReview';
import ThematicAnalysis from './pages/ThematicAnalysis';
import ThematicWorkspace from './pages/ThematicWorkspace';
import ReportDraft from './pages/ReportDraft';
import PilotEvaluation from './pages/PilotEvaluation';
import PilotDashboard from './pages/PilotDashboard';
import AIProviderConfig from './pages/AIProviderConfig';

const AuthenticatedApp = () => {
  const { isLoadingAuth, isLoadingPublicSettings, authError, navigateToLogin, user } = useAuth();

  if (isLoadingPublicSettings || isLoadingAuth) {
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-background">
        <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin"></div>
      </div>
    );
  }

  if (authError) {
    if (authError.type === 'user_not_registered') {
      return <UserNotRegisteredError />;
    } else if (authError.type === 'auth_required') {
      navigateToLogin();
      return null;
    }
  }

  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route element={<ProtectedRoute unauthenticatedElement={<Navigate to="/login" replace />} />}>
        <Route element={<Layout />}>
          <Route path="/" element={<Home />} />
          <Route path="/learning" element={<LearningHome />} />
          <Route path="/learning/protocols" element={<LearningProtocolCenter />} />
          <Route path="/learning/protocol-start" element={<LearningProtocolStart />} />
          <Route path="/learning/protocol-upload/:id" element={<LearningProtocolUpload />} />
          <Route path="/learning/protocol-scoring/:id" element={<LearningProtocolScoring />} />
          <Route path="/learning/protocol-comparison/:id" element={<LearningProtocolComparison />} />
          <Route path="/learning/setup" element={<LearningPracticeSetup />} />
          <Route path="/learning/practice/:sessionId/:index" element={<LearningItemPractice />} />
          <Route path="/learning/summary/:sessionId" element={<LearningSessionSummary />} />
          <Route path="/learning/attempt/:attemptId" element={<LearningAttemptReview />} />
          <Route path="/assessments" element={canAccessProfessionalPathway(user) ? <AssessmentsList /> : <Home />} />
          <Route path="/assessments/new" element={<NewAssessment />} />
          <Route path="/assessments/:id" element={<AssessmentView />} />
          <Route path="/assessments/:id/intake" element={<AssessmentIntake />} />
          <Route path="/assessments/:id/upload" element={<FileUpload />} />
          <Route path="/assessments/:id/preview" element={<PreviewValidation />} />
          <Route path="/assessments/:id/manual" element={<ManualEntry />} />
          <Route path="/knowledge-base" element={<KnowledgeBase />} />
          <Route path="/assessments/:id/scoring" element={<ScoringReview />} />
          <Route path="/assessments/:id/thematic" element={<ThematicAnalysis />} />
          <Route path="/assessments/:id/thematic-analysis" element={<ThematicWorkspace />} />
          <Route path="/assessments/:id/report-draft" element={<ReportDraft />} />
          <Route path="/assessments/:id/pilot" element={<PilotEvaluation />} />
          <Route path="/pilot-dashboard" element={<PilotDashboard />} />
          <Route path="/admin/ai-provider" element={canAccessProfessionalPathway(user) && user?.role === 'admin' ? <AIProviderConfig /> : <Navigate to="/" replace />} />
        </Route>
      </Route>
      <Route path="*" element={<PageNotFound />} />
    </Routes>
  );
};

function App() {
  return (
    <AuthProvider>
      <QueryClientProvider client={queryClientInstance}>
        <Router>
          <ScrollToTop />
          <AuthenticatedApp />
        </Router>
        <Toaster />
      </QueryClientProvider>
    </AuthProvider>
  )
}

export default App