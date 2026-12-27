import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Launcher } from './pages/Launcher';
import { HostPanel } from './pages/HostPanel';
import { ArenaStage } from './pages/ArenaStage';

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Launcher />} />
        <Route path="/host" element={<HostPanel />} />
        <Route path="/arena" element={<ArenaStage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
