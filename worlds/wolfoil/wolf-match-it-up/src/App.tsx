import { BrowserRouter, Routes, Route } from 'react-router-dom';
import Landing from './routes/Landing';
import Nickname from './routes/Nickname';
import HowToPlay from './routes/HowToPlay';
import Game from './routes/Game';
import Result from './routes/Result';
import Leaderboard from './routes/Leaderboard';
import Terms from './routes/Terms';
import Feedback from './routes/Feedback';

export default function App() {
  return (
    <BrowserRouter
      future={{
        v7_startTransition: true,
        v7_relativeSplatPath: true,
      }}
    >
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/nickname" element={<Nickname />} />
        <Route path="/how-to-play" element={<HowToPlay />} />
        <Route path="/game" element={<Game />} />
        <Route path="/result" element={<Result />} />
        <Route path="/leaderboard" element={<Leaderboard />} />
        <Route path="/terms" element={<Terms />} />
        <Route path="/feedback" element={<Feedback />} />
      </Routes>
    </BrowserRouter>
  );
}
