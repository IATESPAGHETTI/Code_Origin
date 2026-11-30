import { Link } from "react-router-dom";
import { Presentation, GitBranch, ScrollText, ArrowRight } from "lucide-react";
import BackgroundBlobs from "../components/BackgroundBlobs.jsx";
import { DECKS } from "../deckInfo.js";

const CARDS = [
  {
    to: "/platform", icon: Presentation, accent: "#0071e3", title: "The platform deck", meta: `${DECKS.platform} slides`,
    text: "The whole project in one story: the problem, ChangeGuard and CodeOrigin, the Discord and GitHub workflow, the evaluation, DeepSeek against the local models, and what to remember.",
  },
  {
    to: "/codeorigin", icon: GitBranch, accent: "#5e5ce6", title: "The CodeOrigin research deck", meta: `${DECKS.codeorigin} slides`,
    text: "The research in detail: the question, the method, architecture and DevOps, Grafana evidence, results, failure analysis, and the joint answer for both projects.",
  },
  {
    to: "/story", icon: ScrollText, accent: "#30b455", title: "CodeOrigin as a scrolling story", meta: "scroll",
    text: "The same material as a single page you scroll through, with animated diagrams. Good for reading on a phone.",
  },
];

export default function Landing() {
  return (
    <div className="relative min-h-screen overflow-hidden isolate" style={{ background: "var(--bg)" }}>
      <BackgroundBlobs />
      <main className="relative z-10 mx-auto flex min-h-screen max-w-5xl flex-col justify-center px-6 py-14">
        <p className="eyebrow !text-sm">End-semester project</p>
        <h1 className="mt-3 text-5xl font-semibold leading-[1.04] sm:text-7xl">
          <span className="gradient-text">ChangeGuard </span><span className="live-color">+ CodeOrigin</span>
        </h1>
        <p className="mt-6 max-w-3xl text-xl muted sm:text-2xl">
          Why was it built this way, and what will this change break? Slides for the project, with the evaluation results for three local models and DeepSeek.
        </p>
        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {CARDS.map(({ to, icon: Icon, accent, title, meta, text }) => (
            <Link key={to} to={to} className="panel lift group flex flex-col !p-6">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl text-white" style={{ background: accent }}><Icon size={20} /></span>
              <span className="mt-4 text-xl font-semibold">{title}</span>
              <span className="mt-1 text-xs font-semibold uppercase tracking-[0.08em]" style={{ color: accent }}>{meta}</span>
              <span className="mt-3 flex-1 text-sm leading-relaxed muted">{text}</span>
              <span className="mt-5 flex items-center gap-1.5 text-sm font-medium" style={{ color: accent }}>Open <ArrowRight size={15} className="transition group-hover:translate-x-1" /></span>
            </Link>
          ))}
        </div>
        <p className="mt-10 max-w-3xl text-sm muted">
          Arrow keys or space move through the slides, F goes full screen. This site is a static copy: every number is a recorded result (held-out run on pallets/itsdangerous, the demo repository, and 27 ChangeGuard questions, 25 October 2026). The running system, Discord bot and live dashboard are not part of it.
        </p>
      </main>
    </div>
  );
}
