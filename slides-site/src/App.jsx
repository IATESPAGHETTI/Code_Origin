import { Routes, Route, Navigate } from "react-router-dom";
import Landing from "./pages/Landing.jsx";
import Slides from "./pages/Slides.jsx";
import Present from "./codeorigin/pages/Present.jsx";
import Story from "./codeorigin/pages/Story.jsx";

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/platform" element={<Slides />} />
      <Route path="/codeorigin" element={<Present />} />
      <Route path="/story" element={<Story />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
