"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Camera,
  Edit3,
  Database,
  FileText,
  LogOut,
  Plus,
  Trash2,
} from "lucide-react";

import profilePicture from "@/app/prof_pic.jpeg";
import { EditableText } from "@/components/editable-text";
import { PROFILE_PHOTO_ACCEPT, useProfilePhotoUpload } from "@/components/use-profile-photo-upload";
import { SemanticSearch, type QuickPrompt } from "@/components/SemanticSearch";
import { AiParticleMorph } from "@/components/portfolio/ai-particle-morph";
import { DualityFilm } from "@/components/portfolio/duality-film";
import { RobotArt, WaveformArt } from "@/components/portfolio/side-art";
import { ParticleMascot } from "@/components/portfolio/particle-mascot";
import { PortfolioLoadingSkeleton } from "@/components/loading-states";
import type {
  ExperienceEntry,
  PortfolioContent,
  Project,
  SkillsData,
  ThemeColor,
} from "@/lib/default-content";
import { degreeName, degreeSide, experienceSide, tidyCase } from "@/lib/profile-sides";
import { toProjectSlug } from "@/lib/project-path";
import { compareProjects, projectLabel, projectSide, type ProjectSide } from "@/lib/project-sides";

import "./editorial-portfolio.css";
import "./duality-sections.css";

const DEFAULT_HEADLINE = "I build AI systems and full-stack software.";
const DEFAULT_AGENT_SUMMARY =
  "I use Claude Code and Codex for planning, implementation, debugging, and review.";

const WORKFLOW_STEPS = [
  { title: "Inspect", copy: "Review the codebase, constraints, and risks.", art: <><circle cx="42" cy="42" r="24" /><path d="M60 60l22 22" /></> },
  { title: "Plan", copy: "Select an approach and define acceptance criteria.", art: <><path d="M24 74c0-34 52-12 52-46" strokeDasharray="1 14" /><circle cx="24" cy="76" r="7" fill="currentColor" /><circle cx="76" cy="24" r="7" fill="currentColor" /></> },
  { title: "Build", copy: "Implement the solution in reviewable changes.", art: <><rect x="14" y="54" width="34" height="30" rx="8" /><rect x="54" y="54" width="34" height="30" rx="8" /><rect x="34" y="18" width="34" height="30" rx="8" fill="currentColor" /></> },
  { title: "Verify", copy: "Run tests and review the result.", art: <><circle cx="50" cy="50" r="34" /><path d="M36 51l10 11 19-23" /></> },
] as const;

/* dark clay particles: the hero figure sits on the film's orange */
const HERO_PARTICLES: ThemeColor = { h: 13, s: 44, l: 12 };

const PROJECT_GROUPS: Array<{ side: ProjectSide; tone: "blue" | "orange"; label: string }> = [
  { side: "research", tone: "blue", label: "Research and machine learning" },
  { side: "software", tone: "orange", label: "Software and agents" },
];
const PROJECTS_PER_GROUP = 4;

const PORTFOLIO_SECTIONS = [
  { id: "top", label: "Introduction" },
  { id: "work", label: "Selected work" },
  { id: "ai-workflow", label: "AI workflow" },
  { id: "experience", label: "Experience" },
  { id: "capabilities", label: "Capabilities" },
  { id: "about", label: "About" },
  { id: "contact", label: "Contact" },
] as const;

const FULL_STACK_PRIORITY = [
  "React",
  "Next.js",
  "TypeScript",
  "Node.js",
  "Python",
  "PostgreSQL",
  "Docker",
] as const;

type EditorialPortfolioProps = {
  content: PortfolioContent | null;
  contentError: string | null;
  isContentLoading: boolean;
  isEditorMode: boolean;
  isAuthenticated: boolean;
  isSessionLoading: boolean;
  onRetry: () => void;
  onToggleEditor: () => void;
  onLogout: () => void;
  onOpenContentHub: () => void;
  onAddProject: (categoryIndex: number) => void;
  onEditProject: (categoryIndex: number, projectIndex: number) => void;
  onDeleteProject: (categoryIndex: number, projectIndex: number) => void;
  onAddEducation: () => void;
  onEditEducation: (index: number) => void;
  onDeleteEducation: (index: number) => void;
  onAddExperience: () => void;
  onChangeExperience: (index: number, entry: ExperienceEntry) => void;
  onDeleteExperience: (index: number) => void;
  onUpdateProfileField: (
    field: keyof PortfolioContent["profileData"],
    value: string,
  ) => void;
  onUpdateProfileImage: (
    image: PortfolioContent["profileData"]["profileImage"],
  ) => void;
  onUpdateAboutStat: (
    field: keyof PortfolioContent["aboutStats"],
    value: string,
  ) => void;
  onUpdateSystemStatusValue: (id: string, value: number) => void;
  onUpdateSystemStatusLabel: (id: string, label: string) => void;
  onAddSystemStatus: () => void;
  onRemoveSystemStatus: (id: string) => void;
  onUpdateLastDeployment: (value: string) => void;
  onUpdateSkills: (field: keyof SkillsData, skills: string[]) => void;
};

type ProjectRecord = {
  categoryIndex: number;
  projectIndex: number;
  categoryId: string;
  categoryName: string;
  project: Project;
};

const cleanLabel = (value: string) =>
  value.replaceAll("_", " ").replace(/\s+/g, " ").trim();

const experienceSummary = (entry: ExperienceEntry) => {
  const sentences = entry.description.replace(/\s+/g, " ").trim().split(/(?<=[.!?])\s+/);
  return sentences[0] || entry.description;
};

const experiencePriority = (entry: ExperienceEntry) => {
  const identity = `${entry.title} ${entry.company}`.toLowerCase();
  if (identity.includes("research intern") || identity.includes("echole") || identity.includes("école")) return 0;
  if (identity.includes("s.h.d") || identity.includes("consulent")) return 1;
  return 2;
};

function EditableTagGroup({
  label,
  group,
  items,
  onUpdate,
}: {
  label: string;
  group: keyof SkillsData;
  items: string[];
  onUpdate: (field: keyof SkillsData, skills: string[]) => void;
}) {
  return (
    <div className="capability-editor-group">
      <h3>{label}</h3>
      <div className="capability-tags">
        {items.map((item, index) => (
          <span className="capability-tag editing" key={`${group}-${index}`}>
            <EditableText
              as="span"
              value={item}
              onChange={(value) =>
                onUpdate(
                  group,
                  items.map((current, currentIndex) =>
                    currentIndex === index ? value : current,
                  ),
                )
              }
              isEditorMode
              className="editable-field"
            />
            <button
              type="button"
              aria-label={`Remove ${item}`}
              onClick={() =>
                onUpdate(
                  group,
                  items.filter((_, currentIndex) => currentIndex !== index),
                )
              }
            >
              <Trash2 size={12} />
            </button>
          </span>
        ))}
        <button
          type="button"
          className="capability-tag add"
          onClick={() => onUpdate(group, [...items, "New skill"])}
        >
          <Plus size={12} /> Add
        </button>
      </div>
    </div>
  );
}

function SkillGroup({ label, skills }: { label: string; skills: readonly string[] }) {
  return (
    <div className="skill-group">
      <h3>{label}</h3>
      <ul className="pill-list">
        {skills.map((skill) => <li key={skill}>{skill}</li>)}
      </ul>
    </div>
  );
}

export function EditorialPortfolio(props: EditorialPortfolioProps) {
  const { content, isEditorMode, isAuthenticated } = props;
  const [menuOpen, setMenuOpen] = useState(false);
  const [navScrolled, setNavScrolled] = useState(false);
  const siteRef = useRef<HTMLDivElement>(null);
  const [activeSection, setActiveSection] = useState<string>("top");
  const [hoveredSectionIndex, setHoveredSectionIndex] = useState<number | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [showAllProjects, setShowAllProjects] = useState(false);
  const [aboutExpanded, setAboutExpanded] = useState(false);
  const uploadedPortrait = content?.profileData.profileImage;
  const portraitUpload = useProfilePhotoUpload((url) =>
    props.onUpdateProfileImage({
      url,
      alt: `${cleanLabel(content?.profileData.name || "Profile")} portrait`,
    }),
  );
  const [searchOrigin, setSearchOrigin] = useState<{ x: number; y: number } | null>(null);

  const projectRecords = useMemo<ProjectRecord[]>(
    () =>
      content?.projectCategories.flatMap((category, categoryIndex) =>
        category.projects
          .map((project, projectIndex) => ({
          categoryIndex,
          projectIndex,
          categoryId: category.id,
          categoryName: category.name,
          project,
          }))
          .filter((record) => isEditorMode || record.project.showcaseVisible !== false),
      ) ?? [],
    [content, isEditorMode],
  );

  const projectGroups = useMemo(
    () =>
      PROJECT_GROUPS.map((group) => ({
        ...group,
        records: projectRecords
          .filter((record) => projectSide(record.categoryId, record.project.title) === group.side)
          .sort((first, second) => compareProjects(first.project, second.project)),
      })),
    [projectRecords],
  );

  const projectLinks = useMemo(
    () =>
      Object.fromEntries(
        projectRecords.map((record) => {
          const slug = toProjectSlug(record.project.title);
          return [slug, `/projects/${record.categoryId}/${slug}`];
        }),
      ),
    [projectRecords],
  );

  const orderedExperience = useMemo(
    () =>
      (content?.experienceLog ?? [])
        .map((entry, originalIndex) => ({ entry, originalIndex }))
        .filter(({ entry }) => isEditorMode || entry.showcaseVisible !== false)
        .sort(
          (first, second) =>
            experiencePriority(first.entry) - experiencePriority(second.entry),
        ),
    [content?.experienceLog, isEditorMode],
  );

  const visibleEducation = useMemo(
    () =>
      (content?.educationLog ?? [])
        .map((entry, originalIndex) => ({ entry, originalIndex }))
        .filter(({ entry }) => isEditorMode || entry.showcaseVisible !== false)
        .filter(({ entry }) => !entry.degree.toLowerCase().includes("high-school"))
        .slice(0, 2),
    [content?.educationLog, isEditorMode],
  );

  const fullStackSkills = useMemo(() => {
    if (!content) return [...FULL_STACK_PRIORITY];
    const available = [
      ...content.skillsData.frontend,
      ...content.skillsData.backend,
      ...content.skillsData.devops,
    ];
    const normalized = new Set(available.map((skill) => skill.toLowerCase()));
    return FULL_STACK_PRIORITY.filter((skill) => normalized.has(skill.toLowerCase()));
  }, [content]);

  const email = content?.contactData.email ?? "";
  const github = content?.contactData.links.find(
    (link) => link.label.toLowerCase() === "github",
  )?.url ?? "";
  const linkedin = content?.contactData.links.find(
    (link) => link.label.toLowerCase() === "linkedin",
  )?.url ?? "";
  const publicBio = content?.profileData.publicBio || content?.profileData.bio || "";

  const searchQuickPrompts = useMemo<QuickPrompt[]>(
    () => [
      { type: "query", label: "AI-assisted work", query: "AI coding agents prompt engineering" },
      { type: "query", label: "Selected projects", query: "featured projects results" },
      { type: "query", label: "Experience", query: "research internship professional experience" },
      { type: "link", label: "View the CV", href: "/cv" },
      { type: "link", label: "Email Francesco", href: `mailto:${email}` },
    ],
    [email],
  );

  useEffect(() => {
    const onScroll = () => setNavScrolled(window.scrollY > 40);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const site = siteRef.current;
    if (!site) return;
    const list = (selector: string) =>
      Array.from(site.querySelectorAll<HTMLElement>(selector)).reverse(); // Work slides over the end of the film: the later section is the one on top
    const sections = list("[data-surface]");
    /* on phones a split section is two stacked blocks, each with its own colour */
    const blocks = list('[data-surface]:not([data-surface="split"]),[data-side]');
    const stacked = window.matchMedia("(max-width:760px)");
    const at = (elements: HTMLElement[], y: number) =>
      elements.find((element) => {
        const rect = element.getBoundingClientRect();
        return rect.top <= y && rect.bottom > y;
      });
    /* text that changes colour on the seam needs to know where it sits on the screen */
    const pinned = site.querySelectorAll<HTMLElement>(".nav-links a:not(.btn),.name-mark");
    const pin = () => {
      const places = Array.from(pinned, (element) => element.getBoundingClientRect());
      site.style.setProperty("--pin-w", `${document.documentElement.clientWidth}px`);
      pinned.forEach((element, index) => {
        element.style.setProperty("--pin-x", `${-places[index].left}px`);
        element.style.setProperty("--pin-y", `${-places[index].top}px`);
      });
    };
    let ticking = false;
    const update = () => {
      ticking = false;
      pin();
      const middle = window.innerHeight * 0.5;
      const active = at(sections, middle);
      const activeId = active?.dataset.section ?? active?.id;
      if (activeId) setActiveSection(activeId);
      const surfaces = stacked.matches ? blocks : sections;
      const colour = (y: number) => {
        const element = at(surfaces, y);
        return element?.dataset.side ?? element?.dataset.surface ?? "split";
      };
      site.dataset.nav = colour(29);
      site.dataset.mid = colour(middle);
    };
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [content]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [menuOpen]);

  const profileName = content?.profileData.name || "FRANCESCO_BASSIGNANA";
  const displayName = cleanLabel(profileName);
  const firstName = displayName.split(" ")[0] || "Francesco";
  const headline = content?.profileData.headline || DEFAULT_HEADLINE;
  const agentSummary = content?.profileData.agentSummary || DEFAULT_AGENT_SUMMARY;
  const projectCount = projectRecords.length;
  const activeSectionIndex = PORTFOLIO_SECTIONS.findIndex(
    (section) => section.id === activeSection,
  );
  const navigationPeakIndex = hoveredSectionIndex ?? activeSectionIndex;

  const closeMenu = () => setMenuOpen(false);
  const openSearchFrom = (origin: { x: number; y: number } | null) => {
    setSearchOrigin(origin);
    setSearchOpen(true);
  };

  if (!content && props.isContentLoading) {
    return <PortfolioLoadingSkeleton />;
  }

  return (
    <div
      ref={siteRef}
      className={`editorial-site recruiter-portfolio ${menuOpen ? "menu-open" : ""}`}
    >
      {props.isContentLoading && (
        <div className="content-refresh-indicator" role="status" aria-live="polite" aria-label="Refreshing portfolio content"><i /></div>
      )}
      <a className="skip-link" href="#main">Skip to content</a>
      {/* what the film closes into: one still seam that the split sections scroll over */}
      <div className="split-field" aria-hidden="true"><i className="split-orange" /><i className="split-line" /><i className="split-blue" /></div>

      <ParticleMascot
        onActivate={openSearchFrom}
        searchOpen={searchOpen}
        mode="default"
      />
      <SemanticSearch
        open={searchOpen}
        onOpenChange={setSearchOpen}
        origin={searchOrigin}
        title={`${firstName.toUpperCase()}* — LIVE SEARCH`}
        quickPrompts={searchQuickPrompts}
      />

      <nav
        className="section-progress"
        aria-label="Page sections"
        onMouseLeave={() => setHoveredSectionIndex(null)}
      >
        {PORTFOLIO_SECTIONS.map((section, index) => {
          const distance = Math.abs(index - navigationPeakIndex);
          const isActive = index === activeSectionIndex;

          return (
            <a
              key={section.id}
              data-distance={distance}
              href={`#${section.id}`}
              aria-label={`Go to ${section.label}`}
              aria-current={isActive ? "location" : undefined}
              onMouseEnter={() => setHoveredSectionIndex(index)}
              onFocus={() => setHoveredSectionIndex(index)}
              onBlur={() => setHoveredSectionIndex(null)}
            >
              <i aria-hidden="true" />
              <span>{section.label}</span>
            </a>
          );
        })}
      </nav>

      <header className={`nav ${navScrolled ? "scrolled" : ""}`}>
        <div className="nav-inner">
          <a className="brand" href="#top" onClick={closeMenu}>
            {firstName.toLowerCase()}<sup>*</sup>
          </a>
          <nav className="nav-links" aria-label="Primary">
            <a href="#work">Work</a>
            <a href="#ai-workflow">AI workflow</a>
            <a href="#experience">Experience</a>
            <a href="#about">About</a>
            <Link className="btn btn-sm" href="/cv">
              CV <span className="arr">→</span>
            </Link>
          </nav>
          <button
            type="button"
            className="menu-toggle"
            aria-expanded={menuOpen}
            aria-controls="mobile-menu"
            onClick={() => setMenuOpen((open) => !open)}
          >
            {menuOpen ? "Close" : "Menu"}
          </button>
        </div>
      </header>

      <nav
        className={`mobile-menu ${menuOpen ? "open" : ""}`}
        id="mobile-menu"
        aria-label="Mobile"
      >
        <a href="#work" onClick={closeMenu}>Work</a>
        <a href="#ai-workflow" onClick={closeMenu}>AI workflow</a>
        <a href="#experience" onClick={closeMenu}>Experience</a>
        <a href="#about" onClick={closeMenu}>About</a>
        <button
          type="button"
          className="mobile-search-trigger"
          onClick={() => {
            closeMenu();
            openSearchFrom(null);
          }}
        >
          Semantic search
        </button>
        <Link href="/cv" onClick={closeMenu}>Open CV →</Link>
        <p>{tidyCase(displayName)}, AI and full-stack engineer</p>
      </nav>

      <main id="main">
        {props.contentError && (
          <div className="content-error" role="alert">
            <span>{props.contentError}</span>
            <button type="button" onClick={props.onRetry}>Retry</button>
          </div>
        )}

        <DualityFilm
          links={projectLinks}
          plain={isEditorMode}
          figure={
            <figure
              className="ai-morph-stage"
              aria-label="Particle field morphing between Claude Code and Codex"
            >
              <AiParticleMorph themeColor={HERO_PARTICLES} />
            </figure>
          }
        >
          <p className="film-hero-name">
            {isEditorMode ? (
              <>
                <EditableText
                  as="span"
                  value={profileName}
                  onChange={(value) => props.onUpdateProfileField("name", value)}
                  isEditorMode
                  className="editable-field"
                />
                {" · "}
                <EditableText
                  as="span"
                  value={content?.profileData.title || "AI + FULL-STACK ENGINEER"}
                  onChange={(value) => props.onUpdateProfileField("title", value)}
                  isEditorMode
                  className="editable-field"
                />
              </>
            ) : (
              `${tidyCase(displayName)}, AI and full-stack engineer`
            )}
          </p>
          <h1>
            <EditableText
              as="span"
              value={headline}
              onChange={(value) => props.onUpdateProfileField("headline", value)}
              isEditorMode={isEditorMode}
              className="editable-field"
            />
          </h1>
          <div className="hero-agent-copy">
            <EditableText
              value={agentSummary}
              onChange={(value) => props.onUpdateProfileField("agentSummary", value)}
              isEditorMode={isEditorMode}
              multiline
              className="editable-field"
            />
          </div>
          <div className="hero-actions">
            <a className="btn" href="#work">View selected work <span className="arr">→</span></a>
            <Link className="btn btn-ghost" href="/cv"><FileText size={17} /> Open CV</Link>
          </div>
          <p className="film-hero-facts">
            <span>MSc in AI Systems</span>
            <span>Research intern, ÉTS Montréal</span>
            <span>{projectCount} projects</span>
          </p>
        </DualityFilm>

        <section
          className="split featured-work"
          id="work"
          data-surface="split"
          data-mascot='{"x":0,"y":-0.5,"s":0.03,"w":0.35}'
        >
          <div className="wrap">
            <div className="split-grid">
              <h2 className="split-title"><span className="side-blue" data-side="blue">Selected </span><span className="side-orange" data-side="orange">projects.</span></h2>
              {projectGroups.map((group) => (
                <div className={`split-side side-${group.tone} project-group`} data-side={group.tone} key={group.side}>
                  <h3>{group.label}</h3>
                  <div className="project-shot" aria-hidden="true">
                    {group.side === "research" ? <WaveformArt /> : <RobotArt />}
                  </div>
                  <ul>
                    {group.records
                      .slice(0, showAllProjects || isEditorMode ? undefined : PROJECTS_PER_GROUP)
                      .map((record, index) => {
                        const label = projectLabel(record.project.title);
                        return (
                          <li
                            className={index >= PROJECTS_PER_GROUP ? "project-extra" : undefined}
                            key={`${record.categoryId}-${record.project.title}`}
                          >
                            <Link href={projectLinks[toProjectSlug(record.project.title)]}>
                              <b>{label?.name ?? cleanLabel(record.project.title)}</b>
                              <span>{label?.kind ?? cleanLabel(record.categoryName)}</span>
                            </Link>
                            {isEditorMode && (
                              <div className="editor-row-actions">
                                <button type="button" onClick={() => props.onEditProject(record.categoryIndex, record.projectIndex)}>
                                  <Edit3 size={13} /> Edit
                                </button>
                                <button type="button" onClick={() => props.onDeleteProject(record.categoryIndex, record.projectIndex)}>
                                  <Trash2 size={13} /> Delete
                                </button>
                              </div>
                            )}
                          </li>
                        );
                      })}
                  </ul>
                {!isEditorMode && group.records.length > PROJECTS_PER_GROUP && (
                  <button
                    type="button"
                    className="film-pill"
                    aria-expanded={showAllProjects}
                    onClick={() => setShowAllProjects((visible) => !visible)}
                  >
                    {showAllProjects ? "Show fewer" : `Show all ${group.records.length}`}
                  </button>
                )}
                </div>
              ))}
            </div>

            {isEditorMode && content && (
              <div className="editor-add-projects side-blue">
                {content.projectCategories.map((category, index) => (
                  <button type="button" key={category.id} onClick={() => props.onAddProject(index)}>
                    <Plus size={13} /> Add {cleanLabel(category.name)} project
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>

        <section
          className="block side-orange agent-workflow"
          id="ai-workflow"
          data-surface="orange"
          data-mascot='{"x":1.115,"y":0.62,"s":0.03,"w":0.18}'
        >
          <div className="wrap">
            <div className="workflow-heading">
              <h2 className="split-title"><span>I use AI agents throughout development.</span> <span>I remain responsible for the result.</span></h2>
              <p>Claude Code and Codex are my daily tools. Architecture, validation and final quality are mine.</p>
            </div>
            <ol className="workflow-steps">
              {WORKFLOW_STEPS.map((step) => (
                <li key={step.title}>
                  <svg viewBox="0 0 100 100" fill="none" stroke="currentColor" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{step.art}</svg>
                  <h3>{step.title}</h3>
                  <p>{step.copy}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section
          className="split experience-timeline"
          id="experience"
          data-surface="split"
          data-mascot='{"x":0,"y":-0.5,"s":0.03,"w":0.5}'
        >
          <div className="wrap">
            <div className="split-grid">
              <h2 className="split-title"><span className="side-blue" data-side="blue">Research </span><span className="side-orange" data-side="orange">and software experience.</span></h2>
              {PROJECT_GROUPS.map((group) => (
                <div className={`split-side side-${group.tone}`} data-side={group.tone} key={group.side}>
                  {orderedExperience
                    .filter(({ entry }) => experienceSide(entry) === group.side)
                    .map(({ entry, originalIndex }) => (
                      <article className="role" key={`${entry.company}-${originalIndex}`}>
                    <div className="experience-role">
                      <span className="role-when">
                        {isEditorMode ? (
                          <EditableText
                            as="span"
                            value={entry.year}
                            onChange={(value) => props.onChangeExperience(originalIndex, { ...entry, year: value })}
                            isEditorMode
                            className="editable-field"
                          />
                        ) : entry.year}
                      </span>
                      <h3>
                        <EditableText
                          as="span"
                          value={isEditorMode ? cleanLabel(entry.title) : tidyCase(cleanLabel(entry.title))}
                          onChange={(value) => props.onChangeExperience(originalIndex, { ...entry, title: value })}
                          isEditorMode={isEditorMode}
                          className="editable-field"
                        />
                      </h3>
                      {(isEditorMode || entry.company !== "Company Name") && <p className="experience-company">
                        <EditableText
                          as="span"
                          value={cleanLabel(entry.company)}
                          onChange={(value) => props.onChangeExperience(originalIndex, { ...entry, company: value })}
                          isEditorMode={isEditorMode}
                          className="editable-field"
                        />
                      </p>}
                    </div>
                    <div className="experience-detail">
                      {isEditorMode ? (
                        <EditableText
                          value={entry.description}
                          onChange={(value) => props.onChangeExperience(originalIndex, { ...entry, description: value })}
                          isEditorMode
                          multiline
                          className="editable-field"
                        />
                      ) : (
                        <p>{experienceSummary(entry)}</p>
                      )}
                      <ul className="pill-list" aria-label={`Technologies used at ${cleanLabel(entry.company)}`}>
                        {entry.tags.slice(0, 4).map((tag, tagIndex) => (
                          <li key={`${tag}-${tagIndex}`}>
                            {isEditorMode ? (
                              <>
                                <EditableText
                                  as="span"
                                  value={tag}
                                  onChange={(value) =>
                                    props.onChangeExperience(originalIndex, {
                                      ...entry,
                                      tags: entry.tags.map((current, currentIndex) =>
                                        currentIndex === tagIndex ? value : current,
                                      ),
                                    })
                                  }
                                  isEditorMode
                                  className="editable-field"
                                />
                                <button
                                  type="button"
                                  aria-label={`Remove ${tag}`}
                                  onClick={() =>
                                    props.onChangeExperience(originalIndex, {
                                      ...entry,
                                      tags: entry.tags.filter((_, currentIndex) => currentIndex !== tagIndex),
                                    })
                                  }
                                ><Trash2 size={11} /></button>
                              </>
                            ) : cleanLabel(tag)}
                          </li>
                        ))}
                        {isEditorMode && (
                          <li className="add-tag">
                            <button type="button" onClick={() => props.onChangeExperience(originalIndex, { ...entry, tags: [...entry.tags, "New tag"] })}>
                              <Plus size={11} /> Add tag
                            </button>
                          </li>
                        )}
                      </ul>
                      {isEditorMode && (
                        <button className="experience-delete" type="button" onClick={() => props.onDeleteExperience(originalIndex)}>
                          <Trash2 size={13} /> Delete experience
                        </button>
                      )}
                    </div>
                      </article>
                    ))}
                  {isEditorMode && group.side === "software" && (
                    <button className="editor-add-btn" type="button" onClick={props.onAddExperience}>
                      <Plus size={14} /> Add experience
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </section>

        <section
          className="split capabilities"
          id="capabilities"
          data-surface="split"
          data-mascot='{"x":0,"y":-0.5,"s":0.03,"w":0.75}'
        >
          <div className="wrap">
            <div className="split-grid">
              <h2 className="split-title"><span className="side-blue" data-side="blue">Technical </span><span className="side-orange" data-side="orange">skills.</span></h2>
              {isEditorMode && content ? (
                <>
                  <div className="split-side side-blue" data-side="blue">
                    <EditableTagGroup label="AI systems" group="aiSystems" items={content.skillsData.aiSystems} onUpdate={props.onUpdateSkills} />
                  </div>
                  <div className="split-side side-orange" data-side="orange">
                    <EditableTagGroup label="AI-assisted engineering" group="aiTools" items={content.skillsData.aiTools} onUpdate={props.onUpdateSkills} />
                    <EditableTagGroup label="Frontend" group="frontend" items={content.skillsData.frontend} onUpdate={props.onUpdateSkills} />
                    <EditableTagGroup label="Backend" group="backend" items={content.skillsData.backend} onUpdate={props.onUpdateSkills} />
                    <EditableTagGroup label="Infrastructure" group="devops" items={content.skillsData.devops} onUpdate={props.onUpdateSkills} />
                  </div>
                </>
              ) : (
                <>
                  <div className="split-side side-blue" data-side="blue">
                    <SkillGroup label="AI systems" skills={content?.skillsData.aiSystems ?? []} />
                  </div>
                  <div className="split-side side-orange" data-side="orange">
                    <SkillGroup label="AI-assisted engineering" skills={content?.skillsData.aiTools ?? []} />
                    <SkillGroup label="Full stack" skills={fullStackSkills} />
                  </div>
                </>
              )}
            </div>
          </div>
        </section>

        <section
          className="block side-blue about-me"
          id="about"
          data-surface="blue"
          data-mascot='{"x":1.115,"y":0.62,"s":0.03,"w":0.34}'
        >
          <div className="wrap">
            <div className="about-intro">
              <div className="about-portrait-column">
                <div className="about-portrait">
                  {uploadedPortrait?.url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={uploadedPortrait.url} alt={`${displayName} portrait`} />
                  ) : (
                    <Image src={profilePicture} alt={`${displayName} portrait`} sizes="(max-width: 760px) 96px, 144px" />
                  )}
                </div>
                {isEditorMode && (
                  <div className="portrait-editor">
                    <input
                      ref={portraitUpload.inputRef}
                      type="file"
                      accept={PROFILE_PHOTO_ACCEPT}
                      hidden
                      onChange={portraitUpload.onFileChange}
                    />
                    <button type="button" onClick={portraitUpload.openPicker} disabled={portraitUpload.isUploading}>
                      <Camera size={13} aria-hidden="true" />
                      {portraitUpload.isUploading ? "Uploading…" : "Change photo"}
                    </button>
                    {uploadedPortrait && (
                      <button type="button" onClick={() => props.onUpdateProfileImage(undefined)} disabled={portraitUpload.isUploading}>
                        Use default
                      </button>
                    )}
                    {portraitUpload.error && <p className="portrait-editor-error" role="alert">{portraitUpload.error}</p>}
                  </div>
                )}
              </div>
              <div>
                <h2 className="split-title">Personal profile.</h2>
                <p id="about-description" className={aboutExpanded ? "about-bio" : "about-bio folded"}>{publicBio}</p>
                <div className="about-links">
                  <button
                    type="button"
                    className="film-pill"
                    aria-expanded={aboutExpanded}
                    aria-controls="about-description"
                    onClick={() => setAboutExpanded((expanded) => !expanded)}
                  >
                    {aboutExpanded ? "Read less" : "Read more"}
                  </button>
                  {github && <a className="film-pill" href={github} target="_blank" rel="noreferrer">GitHub</a>}
                  {linkedin && <a className="film-pill" href={linkedin} target="_blank" rel="noreferrer">LinkedIn</a>}
                </div>
                {isEditorMode && (
                  <div className="profile-source-editor">
                    <span className="mono">CV / search description</span>
                    <EditableText
                      value={content?.profileData.bio || ""}
                      onChange={(value) => props.onUpdateProfileField("bio", value)}
                      isEditorMode
                      multiline
                      className="editable-field"
                    />
                  </div>
                )}
              </div>
            </div>

            <h2 className="about-degrees-title">Education</h2>
            <div className="degrees">
              {visibleEducation.map(({ entry, originalIndex }) => (
                <article className={`degree ${degreeSide(entry.degree)}`} key={`${entry.degree}-${originalIndex}`}>
                  <h3>{degreeName(cleanLabel(entry.degree))}</h3>
                  <p>
                    <b>{cleanLabel(entry.institution)}</b>
                    <span>{entry.year.replace(/\s*-\s*/, "–")}</span>
                  </p>
                  {isEditorMode && (
                    <div className="editor-row-actions">
                      <button type="button" onClick={() => props.onEditEducation(originalIndex)}><Edit3 size={13} /> Edit</button>
                      <button type="button" onClick={() => props.onDeleteEducation(originalIndex)}><Trash2 size={13} /> Delete</button>
                    </div>
                  )}
                </article>
              ))}
            </div>
            {isEditorMode && (
              <button className="editor-add-btn" type="button" onClick={props.onAddEducation}>
                <Plus size={14} /> Add education
              </button>
            )}
          </div>
        </section>

        <footer
          className="split contact-me"
          id="contact"
          data-surface="split"
          data-mascot='{"x":0,"y":0.6,"s":0.03,"w":0.62}'
        >
          <div className="wrap">
            <div className="split-grid">
              <div className="split-side side-blue" data-side="blue">
                <h2>Contact me.</h2>
                <p>Available for engineering roles and collaborations.</p>
                <div className="contact-buttons">
                  <a className="btn" href={`mailto:${email}?subject=Hello Francesco`}>Email me <span className="arr">→</span></a>
                  <Link className="btn btn-ghost" href="/cv"><FileText size={17} /> Open CV</Link>
                </div>
              </div>
              <div className="split-side side-orange" data-side="orange">
                <ul className="contact-list">
                  <li><a href={`mailto:${email}`}><b>Email</b><span>{email}</span></a></li>
                  {github && <li><a href={github} target="_blank" rel="noreferrer"><b>GitHub</b><span>Code and projects</span></a></li>}
                  {linkedin && <li><a href={linkedin} target="_blank" rel="noreferrer"><b>LinkedIn</b><span>Work and studies</span></a></li>}
                </ul>
                <p className="contact-legal">© {tidyCase(displayName)} {new Date().getFullYear()}</p>
                {isEditorMode && (
                  <EditableText
                    as="span"
                    value={content?.lastDeployment || ""}
                    onChange={props.onUpdateLastDeployment}
                    isEditorMode
                    className="editable-field"
                  />
                )}
              </div>
            </div>
            <div className="name-mark" aria-hidden="true">{firstName.toLowerCase()}*</div>
          </div>
        </footer>
      </main>

      <div className="utility-dock" aria-label="Portfolio controls">
        <button type="button" onClick={props.onToggleEditor} title={isEditorMode ? "Leave editor mode" : "Enter editor mode"}>
          <Edit3 /><span>{isEditorMode ? "Editing" : "Edit"}</span>
        </button>
        {isEditorMode && (
          <button type="button" onClick={props.onOpenContentHub} title="Open canonical content hub">
            <Database /><span>Content</span>
          </button>
        )}
        {props.isSessionLoading ? (
          <span className="utility-dock-auth-skeleton app-skeleton-block" aria-label="Checking editor session" role="status" />
        ) : isAuthenticated && (
          <button type="button" onClick={props.onLogout} title="Log out"><LogOut /><span>Logout</span></button>
        )}
      </div>
    </div>
  );
}
