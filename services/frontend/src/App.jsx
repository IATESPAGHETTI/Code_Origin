import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { MotionConfig } from "framer-motion";
import { ToastProvider } from "./context/ToastContext.jsx";
import AppLayout from "./layouts/AppLayout.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import Analytics from "./pages/Analytics.jsx";
import Settings from "./pages/Settings.jsx";
import Slides from "./pages/Slides.jsx";
import Evaluation from "./pages/Evaluation.jsx";
// ChangeGuard's pages, unchanged apart from their routes
import CgDashboard from "./changeguard/pages/Dashboard.jsx";
import CgPullRequests from "./changeguard/pages/PullRequests.jsx";
import CgPullRequestDetail from "./changeguard/pages/PullRequestDetail.jsx";
import Workspace from "./pages/Workspace.jsx";
import CgAssistant from "./changeguard/pages/Assistant.jsx";
import CgTests from "./changeguard/pages/Tests.jsx";
import CgCI from "./changeguard/pages/CI.jsx";
import CgSystem from "./changeguard/pages/System.jsx";
import CgEvaluation from "./changeguard/pages/Evaluation.jsx";
import CgWeek4 from "./changeguard/pages/Week4.jsx";
import CgSettings from "./changeguard/pages/Settings.jsx";
// CodeOrigin's pages, likewise
import CoHome from "./codeorigin/pages/Home.jsx";
import CoAsk from "./codeorigin/pages/Ask.jsx";
import CoRepositories from "./codeorigin/pages/Repositories.jsx";
import CoEvaluation from "./codeorigin/pages/Evaluation.jsx";
import CoPresent from "./codeorigin/pages/Present.jsx";
import CoStory from "./codeorigin/pages/Story.jsx";

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ToastProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            {/* full-screen decks: deliberately outside the app shell */}
            <Route path="/slides" element={<Slides />} />
            <Route path="/codeorigin/present" element={<CoPresent />} />
            <Route path="/codeorigin/story" element={<CoStory />} />
            <Route element={<AppLayout />}>
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/analytics" element={<Analytics />} />
              <Route path="/evaluation" element={<Evaluation />} />
              <Route path="/settings" element={<Settings />} />

              <Route path="/changeguard" element={<Navigate to="/changeguard/dashboard" replace />} />
              <Route path="/changeguard/dashboard" element={<CgDashboard />} />
              <Route path="/changeguard/pull-requests" element={<CgPullRequests />} />
              <Route path="/changeguard/pull-requests/:id" element={<CgPullRequestDetail />} />
              <Route path="/changeguard/repository" element={<Workspace />} />
              <Route path="/changeguard/repository/:file" element={<Workspace />} />
              <Route path="/changeguard/assistant" element={<CgAssistant />} />
              <Route path="/changeguard/tests" element={<CgTests />} />
              <Route path="/changeguard/ci" element={<CgCI />} />
              <Route path="/changeguard/system" element={<CgSystem />} />
              <Route path="/changeguard/evaluation" element={<CgEvaluation />} />
              <Route path="/changeguard/week4" element={<CgWeek4 />} />
              <Route path="/changeguard/settings" element={<CgSettings />} />

              <Route path="/codeorigin" element={<CoHome />} />
              <Route path="/codeorigin/ask" element={<CoAsk />} />
              <Route path="/codeorigin/repos" element={<CoRepositories />} />
              <Route path="/codeorigin/eval" element={<CoEvaluation />} />
            </Route>
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </BrowserRouter>
      </ToastProvider>
    </MotionConfig>
  );
}
