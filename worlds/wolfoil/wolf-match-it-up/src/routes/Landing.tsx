import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Background } from '../components/Background';
import { WolfLogo } from '../components/WolfLogo';
import { WrcCalendar } from '../components/WrcCalendar';
import { AboutWolf } from '../components/AboutWolf';
import { AmbassadorCallout } from '../components/AmbassadorCallout';

export default function Landing() {
  return (
    <Background>
      <div className="flex h-full flex-col">
        <div className="scrollbar-hide flex-1 overflow-y-auto pb-8">
          {/* Hero — natural flow, extra vertical breathing room around the
              video so it doesn't feel cramped on mobile. */}
          <div className="flex flex-col items-center px-5 pb-4 pt-6">
            <motion.div
              initial={{ opacity: 0, y: -12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4 }}
              className="flex w-full items-center justify-between"
            >
              <WolfLogo className="h-8 w-auto" />
              <div
                className="font-display text-[10px] font-black tracking-[0.25em] text-white/70"
                aria-label="WRC"
              >
                {/* TODO(wolf-asset): swap for actual WRC logo. */}
                WRC
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: 0.1, duration: 0.5 }}
              className="mt-6 flex w-full flex-col items-center"
            >
              <video
                src="/brand/match-it-up.webm"
                poster="/brand/match-it-up-still.png"
                autoPlay
                loop
                muted
                playsInline
                preload="none"
                className="w-full max-w-[320px] rounded-xl drop-shadow-[0_8px_32px_rgba(0,183,255,0.25)]"
              />
              <h1 className="sr-only">Wolf Match It Up</h1>
            </motion.div>

            <motion.p
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2, duration: 0.4 }}
              className="mt-6 text-center font-display text-[13px] font-bold uppercase tracking-[0.28em] text-wolf-cyan"
            >
              Match the parts, master the care
            </motion.p>

            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.28, duration: 0.4 }}
              className="mt-5 flex w-full flex-col items-center gap-2"
            >
              <Link to="/nickname" className="btn-primary w-full">
                LET'S GO
              </Link>
              <Link
                to="/leaderboard"
                className="text-xs uppercase tracking-[0.2em] text-white/60 hover:text-white"
              >
                View leaderboard
              </Link>
            </motion.div>
          </div>

          {/* Below the fold — long-form scroll content. */}
          <AmbassadorCallout />
          <WrcCalendar />
          <AboutWolf />

          <div className="mt-10 flex flex-col items-center gap-3 px-6 pb-4 text-center text-xs text-white/40">
            <Link to="/terms" className="hover:text-white/70">
              Terms &amp; Conditions
            </Link>
            <span>© Wolf Oil Corporation NV · WRC 2026</span>
          </div>
        </div>
      </div>
    </Background>
  );
}
