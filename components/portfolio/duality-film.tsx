"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";

import type { FilmShell } from "@/components/portfolio/duality-film-scene";

import "./duality-film.css";

type Side = "sci" | "eng";
type Step = { title: string; name?: string; copy: string; slug?: string };

/* Titles and copy are curated here; links are resolved from the stored projects by slug,
   so a renamed or hidden project loses its link instead of leading to a dead page. */
const STEPS: Record<Side, Step[]> = {
  sci: [
    {
      title: "Find what's new.",
      name: "Internship at ÉTS Montréal",
      copy: "Diffusion and flow matching, to grow a dataset of infrared images.",
    },
    {
      title: "Find where it breaks.",
      name: "Forgery detection",
      copy: "Attacking a detector to reveal which part of an image was faked.",
      slug: "forgery-detection-using-adversarial-model-s-sensitivity",
    },
    {
      title: "Connect the ideas.",
      name: "Few-shot CLIP",
      copy: "Built on CoCoOp (Zhou et al., 2022): each image adjusts its own prompt.",
      slug: "few-shots-clip-adaptation",
    },
    {
      title: "Put it to the test.",
      name: "Audio inpainting",
      copy: "Filling the gaps in a song with a model trained on that song alone.",
      slug: "audio-overfit-impainting",
    },
  ],
  eng: [
    {
      title: "Agents, working together.",
      copy: "They plan, build, test and review. I direct them and own the result.",
    },
    {
      title: "Agents that plan for themselves.",
      name: "Autonomous Software Agents",
      copy: "They race to collect and deliver parcels, alone or as a team.",
      slug: "autonomous-software-agents-project",
    },
    {
      title: "MCP servers give them tools.",
      name: "MCPost",
      copy: "An email server for AI assistants: they read and draft, and the owner decides what they can send.",
      slug: "mcpost-email-server-for-ai-assistants",
    },
    {
      title: "Ideas made useful.",
      name: "Digital Photo AI",
      copy: "It finds the face and crops any photo to the size an ID document needs.",
      slug: "digital-photo-ai",
    },
  ],
};

const INTRO = {
  sci: {
    title: "Find the frontier.",
    copy: "I look for state-of-the-art research, question it and test it.",
    action: "See research",
    moment: 0.178,
  },
  eng: {
    title: "Then build on it.",
    copy: "I direct AI agents, give them tools and turn ideas into software.",
    action: "See software",
    moment: 0.485,
  },
} as const;

const DEGREE = {
  sci: {
    title: "Master’s in Artificial Intelligence Systems",
    school: "University of Trento,",
    years: "2024–2026",
    copy: "Generative models, computer vision, NLP and audio.",
  },
  eng: {
    title: "Bachelor’s in Computer Science",
    school: "University of Turin,",
    years: "2021–2024",
    copy: "Software engineering, algorithms, databases and networks.",
  },
} as const;

/* How much scroll the way in and the way out take, in stage heights. */
const WAY_IN = 0.95;
const WAY_OUT = 1.55;
/* The two colours must meet before the Work heading scrolls in under them. */
const CLOSING = 0.65;
const SIDES: Side[] = ["sci", "eng"];
/* Where a visitor left the page to open a project, so Back returns to the same place. */
const RETURN_KEY = "portfolio:film-return";

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const ease = (value: number) => value * value * (3 - 2 * value);

function Degree({ side }: { side: Side }) {
  const degree = DEGREE[side];
  return (
    <div className="film-intro film-degree">
      <h2>{degree.title}</h2>
      <p>
        <b>
          {degree.school} <i>{degree.years}</i>
        </b>
        <span>{degree.copy}</span>
      </p>
    </div>
  );
}

function Steps({ side, links }: { side: Side; links: Record<string, string> }) {
  return (
    <ol className="film-steps">
      {STEPS[side].map((step) => (
        <li key={step.title}>
          <h3>{step.title}</h3>
          <div className="film-note">
            <p>
              {step.name && <b>{step.name}</b>}
              {step.copy}
            </p>
            {step.slug && links[step.slug] && (
              <Link
                className="film-pill"
                href={links[step.slug]}
                aria-label={`View project: ${step.name}`}
              >
                View project
              </Link>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}

type DualityFilmProps = {
  /** hero copy, laid over the first frame */
  children: ReactNode;
  /** the hero's particle figure, on the orange half */
  figure: ReactNode;
  /** project slug -> page */
  links: Record<string, string>;
  /** plain, scroll-free version: used while editing */
  plain: boolean;
};

export function DualityFilm({ children, figure, links, plain }: DualityFilmProps) {
  const heroRef = useRef<HTMLElement>(null);
  const filmRef = useRef<HTMLElement>(null);
  const veilRef = useRef<HTMLDivElement>(null);
  const shellRef = useRef<FilmShell | null>(null);
  /* loading: colours and headlines, 3D on its way. live: the film. flat: text only. */
  const [mode, setMode] = useState<"loading" | "live" | "flat">(() =>
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "flat" : "loading",
  );
  const flat = plain || mode === "flat";

  /* Scroll shell. Independent of the 3D, so the transitions work before (and without) it. */
  useEffect(() => {
    const hero = heroRef.current;
    const film = filmRef.current;
    const site = film?.closest<HTMLElement>(".editorial-site");
    const stage = film?.querySelector<HTMLElement>(".film-stage");
    const line = film?.querySelector<HTMLElement>(".film-edge-line");
    const blue = film?.querySelector<HTMLElement>(".film-edge-blue");
    if (!hero || !film || !site || !stage || !line || !blue) return;

    if (flat) {
      const drawFlat = () => {
        site.dataset.film =
          window.scrollY < hero.offsetHeight - 60
            ? "hero"
            : film.getBoundingClientRect().bottom > window.innerHeight * 0.4
              ? "reading"
              : "";
      };
      stage.classList.remove("film-over");
      hero.style.removeProperty("--film-stay");
      site.style.removeProperty("--film-nav-split");
      drawFlat();
      window.addEventListener("scroll", drawFlat, { passive: true });
      return () => {
        window.removeEventListener("scroll", drawFlat);
        delete site.dataset.film;
      };
    }

    const shell: FilmShell = {
      jump: true, // the first frame opens where the visitor already is
      read() {
        const height = stage.offsetHeight;
        const scrolled = -film.getBoundingClientRect().top;
        const total = film.offsetHeight - height;
        const wayIn = WAY_IN * height;
        const wayOut = WAY_OUT * height;
        return {
          i: clamp(scrolled / wayIn),
          o: clamp((scrolled - total + wayOut) / (CLOSING * height)),
          p: clamp((scrolled - wayIn) / Math.max(1, total - wayIn - wayOut)),
        };
      },
    };
    shellRef.current = shell;

    /* The edge is one straight line that travels and turns: beside the headline on wide
       screens, below it on tall ones, and upright in the middle once the film starts. */
    const drawEdge = (t: number) => {
      const w = stage.offsetWidth;
      const h = stage.offsetHeight;
      const tall = w / h < 0.9;
      const mix = (from: number, to: number) => from + (to - from) * t;
      const upright = Math.atan(tall ? 0.05 : 0.14);
      const x = w * mix(tall ? 0.5 : 0.635, 0.5);
      const y = h * mix(tall ? 0.66 : 0.5, 0.5);
      const angle = mix(tall ? 1.45 : upright, upright);
      const reach = w + h;
      const [ux, uy] = [Math.sin(angle) * reach, -Math.cos(angle) * reach];
      const [nx, ny] = [uy, -ux];
      const halfPlane = (offset: number) => {
        const [ox, oy] = [x - (nx / reach) * offset, y - (ny / reach) * offset];
        const corners = [
          [ox + ux, oy + uy],
          [ox - ux, oy - uy],
          [ox - ux + nx, oy - uy + ny],
          [ox + ux + nx, oy + uy + ny],
        ];
        return `polygon(${corners.map(([cx, cy]) => `${cx.toFixed(1)}px ${cy.toFixed(1)}px`).join(",")})`;
      };
      /* where the edge passes behind the menu, so its text can change colour at that exact spot */
      site.style.setProperty("--film-nav-split", `${(x + ((y - 29) / Math.cos(angle)) * Math.sin(angle)).toFixed(1)}px`);
      blue.style.clipPath = halfPlane(-1.2);
      line.style.clipPath = halfPlane(1.2);
    };

    const draw = () => {
      const { i, o } = shell.read();
      drawEdge(ease(clamp(i / 0.75)));
      stage.style.setProperty("--film-in", String(clamp((i - 0.75) / 0.25)));
      stage.style.setProperty("--film-close", String(ease(o)));
      stage.style.pointerEvents = i < 0.5 ? "none" : "";
      stage.classList.toggle("film-over", o >= 1);
      hero.style.setProperty("--film-stay", String(1 - clamp(i / 0.42)));
      hero.classList.toggle("film-gone", i >= 0.42);
      site.dataset.film = o >= 0.9 ? "" : i > 0.2 ? "playing" : "hero";
    };
    draw();
    window.addEventListener("scroll", draw, { passive: true });
    window.addEventListener("resize", draw);
    return () => {
      window.removeEventListener("scroll", draw);
      window.removeEventListener("resize", draw);
      hero.classList.remove("film-gone");
      delete site.dataset.film;
      shellRef.current = null;
    };
  }, [flat]);

  /* The 3D scene: fetched after the first paint, freed when the page changes. */
  useEffect(() => {
    if (plain) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setMode("flat");
      return;
    }
    const film = filmRef.current;
    const site = film?.closest<HTMLElement>(".editorial-site");
    const shell = shellRef.current;
    if (!film || !shell) return;

    const controller = new AbortController();
    const { signal } = controller;
    const fail = (error?: unknown) => {
      if (signal.aborted) return;
      if (error) console.warn("The 3D film could not start; showing the text version.", error);
      setMode("flat");
    };
    import("@/components/portfolio/duality-film-scene")
      .then(({ createFilm }) => {
        if (signal.aborted) return;
        return createFilm(film, {
          shell,
          signal,
          onReady: () => setMode("live"),
          onLost: () => fail(),
          onEdge: (x) => {
            const rail = window.innerWidth > 820 ? 24 : window.innerWidth - 16;
            if (site) site.dataset.rail = rail < x ? "light" : "dark";
          },
        });
      })
      .catch(fail);
    return () => {
      controller.abort();
      if (site) delete site.dataset.rail;
      setMode("loading");
    };
  }, [plain]);

  /* Coming back from a project page: same place, no replay. Arriving on a link such as /#work:
     the content loads after the browser has tried to jump there, so finish the jump here. */
  useEffect(() => {
    const saved = Number(sessionStorage.getItem(RETURN_KEY));
    sessionStorage.removeItem(RETURN_KEY);
    if (window.location.hash.length > 1) {
      if (window.scrollY < 10)
        document.getElementById(window.location.hash.slice(1))?.scrollIntoView({ behavior: "instant" });
    } else if (saved) window.scrollTo(0, saved);
  }, []);

  /* Every project link on the page, in the film or in Work, remembers where it was opened from. */
  useEffect(() => {
    const site = filmRef.current?.closest<HTMLElement>(".editorial-site");
    if (!site) return;
    const remember = (event: MouseEvent) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
      const link = event.target instanceof Element ? event.target.closest('a[href^="/projects/"]') : null;
      if (!link || link.classList.contains("film-hit")) return;
      /* the extra projects are folded away again on return, so aim for where that list ends */
      const list = link.closest(".project-extra") && link.closest("ul")?.querySelector(".project-extra");
      const top = list ? list.getBoundingClientRect().top + window.scrollY - window.innerHeight * 0.6 : window.scrollY;
      sessionStorage.setItem(RETURN_KEY, String(Math.round(top)));
      /* a leftover #work in the address would win over the saved place on the way back */
      if (window.location.hash) {
        window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
      }
    };
    site.addEventListener("click", remember, true);
    return () => site.removeEventListener("click", remember, true);
  }, []);

  /* Jumps are covered by a short fade, so nobody is dragged through the whole film. */
  const jumpTo = async (moment: number) => {
    const film = filmRef.current;
    const veil = veilRef.current;
    const stage = film?.querySelector<HTMLElement>(".film-stage");
    if (!film || !veil || !stage) return;
    const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
    veil.classList.add("on");
    await pause(330);
    const height = stage.offsetHeight;
    const total = film.offsetHeight - height;
    const top = film.getBoundingClientRect().top + window.scrollY;
    window.scrollTo(0, top + WAY_IN * height + moment * (total - (WAY_IN + WAY_OUT) * height));
    if (shellRef.current) shellRef.current.jump = true;
    await pause(180);
    veil.classList.remove("on");
  };

  /* The monitor is a link laid over the canvas; it hands plain clicks to the caption's own link. */
  const openFromMonitor = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    const href = event.currentTarget.getAttribute("href");
    const link = Array.from(
      filmRef.current?.querySelectorAll<HTMLAnchorElement>(".film-stage a.film-pill") ?? [],
    ).find((candidate) => candidate.getAttribute("href") === href);
    if (!link) return;
    event.preventDefault();
    link.click();
  };

  return (
    <>
      <section
        ref={heroRef}
        className={`film-hero ${flat ? "film-flat" : ""}`}
        id="top"
        data-surface="split"
        data-mascot='{"x":0.95,"y":0.4,"s":0.08,"w":0.08}'
      >
        <div className="film-hero-inner">
          <div className="film-hero-copy">{children}</div>
          {figure}
        </div>
      </section>

      <section
        ref={filmRef}
        className={`film ${flat ? "film-flat" : `film-${mode}`}`}
        aria-label="Researcher and AI developer"
        data-section="top"
        data-surface="split"
      >
        <div className="film-stage">
          <i className="film-edge" />
          <i className="film-edge film-edge-line" />
          <i className="film-edge film-edge-blue" />
          <div className="film-canvas" aria-hidden="true" />
          {/* the scene sets the address of the project on screen */}
          <a className="film-hit" tabIndex={-1} aria-hidden="true" onClick={openFromMonitor}>
            <span>Open project</span>
          </a>
          {SIDES.map((side) => (
            <div className={`film-side film-${side}`} key={side}>
              <div className="film-intro">
                <h2>{INTRO[side].title}</h2>
                <p>{INTRO[side].copy}</p>
                <button type="button" className="film-pill" onClick={() => void jumpTo(INTRO[side].moment)}>
                  {INTRO[side].action}
                </button>
              </div>
              {!flat && (
                <>
                  <Degree side={side} />
                  <Steps side={side} links={links} />
                </>
              )}
            </div>
          ))}
          <i className="film-shut film-shut-right split-orange" />
          <i className="film-shut film-shut-line split-line" />
          <i className="film-shut film-shut-left split-blue" />
        </div>
        {flat && (
          <div className="film-outline">
            {SIDES.map((side) => (
              <div className={`film-${side}`} key={side}>
                <Degree side={side} />
                <Steps side={side} links={links} />
              </div>
            ))}
          </div>
        )}
      </section>
      <div ref={veilRef} className="film-veil" aria-hidden="true" />
    </>
  );
}
