import { Routes, Route, Navigate } from "react-router-dom";
import AppLayout from "./layouts/AppLayout.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import PullRequests from "./pages/PullRequests.jsx";
import PullRequestDetail from "./pages/PullRequestDetail.jsx";
import Repository from "./pages/Repository.jsx";
import Assistant from "./pages/Assistant.jsx";
import Tests from "./pages/Tests.jsx";
import CI from "./pages/CI.jsx";
import SystemPage from "./pages/System.jsx";
import Evaluation from "./pages/Evaluation.jsx";
import Week4 from "./pages/Week4.jsx";
import Settings from "./pages/Settings.jsx";

export default function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/pull-requests" element={<PullRequests />} />
        <Route path="/pull-requests/:id" element={<PullRequestDetail />} />
        <Route path="/repository" element={<Repository />} />
        <Route path="/repository/:file" element={<Repository />} />
        <Route path="/assistant" element={<Assistant />} />
        <Route path="/tests" element={<Tests />} />
        <Route path="/ci" element={<CI />} />
        <Route path="/system" element={<SystemPage />} />
        <Route path="/evaluation" element={<Evaluation />} />
        <Route path="/week4" element={<Week4 />} />
        <Route path="/settings" element={<Settings />} />
      </Route>
    </Routes>
  );
}
