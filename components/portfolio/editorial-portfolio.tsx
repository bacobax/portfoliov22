"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  Camera,
  Edit3,
  Database,
  FileText,
  LogOut,
  Moon,
  Plus,
  Sun,
  Trash2,
} from "lucide-react";

import profilePicture from "@/app/prof_pic.jpeg";
import { ColorPicker } from "@/components/color-picker";
import { EditableText } from "@/components/editable-text";
import { PROFILE_PHOTO_ACCEPT, useProfilePhotoUpload } from "@/components/use-profile-photo-upload";
import { SemanticSearch, type QuickPrompt } from "@/components/SemanticSearch";
import { AiParticleMorph } from "@/components/portfolio/ai-particle-morph";
import { DualityFilm } from "@/components/portfolio/duality-film";
import { ParticleMascot } from "@/components/portfolio/particle-mascot";
import { PortfolioLoadingSkeleton } from "@/components/loading-states";
import type {
  ExperienceEntry,
  PortfolioContent,
  Project,
  SkillsData,
  ThemeColor,
} from "@/lib/default-content";
import { toProjectSlug } from "@/lib/project-path";
import { compareProjects, projectLabel, projectSide, type ProjectSide } from "@/lib/project-sides";
import type { ThemeMode } from "@/lib/theme";

import "./editorial-portfolio.css";

const DEFAULT_HEADLINE = "I build AI systems and full-stack software.";
const DEFAULT_AGENT_SUMMARY =
  "I use Claude Code and Codex for planning, implementation, debugging, and review.";

const WORKFLOW_STEPS = [
  { number: "01", title: "Inspect", copy: "Review the codebase, constraints, and risks." },
  { number: "02", title: "Plan", copy: "Select an approach and define acceptance criteria." },
  { number: "03", title: "Build", copy: "Implement the solution in reviewable changes." },
  { number: "04", title: "Verify", copy: "Run tests and review the result." },
] as const;

/* dark clay particles: the hero figure sits on the film's orange, whatever the theme colour is */
const HERO_PARTICLES: ThemeColor = { h: 13, s: 44, l: 12 };

const PROJECT_GROUPS: Array<{ side: ProjectSide; label: string }> = [
  { side: "research", label: "Research and machine learning" },
  { side: "software", label: "Software and agents" },
];
const PROJECTS_PER_GROUP = 4;

/* a song with a gap being filled in, and a friendly agent waiting for messages */
const WaveformArt = () => (
  <svg viewBox="0 0 320 160">
    <g fill="none" stroke="currentColor" strokeWidth="7" strokeLinecap="round">
      <path d="M40 66v28M58 52v56M76 34v92M94 56v48M112 42v76M208 48v64M226 30v100M244 54v52M262 40v80M280 64v32" />
      <path d="M130 72v16M146 74v12M162 73v14M178 74v12M192 72v16" stroke="#f4f1e8" />
    </g>
  </svg>
);
const RobotArt = () => (
  <svg viewBox="0 0 320 160">
    <path d="M160 22v20" stroke="currentColor" strokeWidth="6" strokeLinecap="round" />
    <circle cx="160" cy="20" r="8" fill="currentColor" />
    <rect x="104" y="42" width="112" height="88" rx="26" fill="currentColor" />
    <circle cx="140" cy="86" r="9" fill="#ffd08a" />
    <circle cx="180" cy="86" r="9" fill="#ffd08a" />
    <path d="M40 86h50M230 86h50" stroke="currentColor" strokeWidth="6" strokeLinecap="round" strokeDasharray="1 14" />
  </svg>
);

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
  theme: ThemeMode;
  isEditorMode: boolean;
  isAuthenticated: boolean;
  isSessionLoading: boolean;
  onRetry: () => void;
  onToggleTheme: () => void;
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
  accentColor: ThemeColor;
  onColorChange: (h: number, s: number, l: number) => void;
  onPersistAccentColor: (color: ThemeColor) => void;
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

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <p className="sec-label mono">( {children} )</p>;
}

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
      <span className="mono">{label}</span>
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

export function EditorialPortfolio(props: EditorialPortfolioProps) {
  const { content, theme, isEditorMode, isAuthenticated } = props;
  const [menuOpen, setMenuOpen] = useState(false);
  const [navScrolled, setNavScrolled] = useState(false);
  const [darkSection, setDarkSection] = useState(false);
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
          return [slug, `/projects/${record.categoryId}/${slug}?theme=${theme}`];
        }),
      ),
    [projectRecords, theme],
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
    const sections = Array.from(
      document.querySelectorAll<HTMLElement>("[data-editorial-theme]"),
    ).reverse(); // Work slides over the end of the film: the later section is the one on top
    let ticking = false;
    const update = () => {
      ticking = false;
      const middle = window.innerHeight * 0.5;
      const active = sections.find((section) => {
        const rect = section.getBoundingClientRect();
        return rect.top <= middle && rect.bottom >= middle;
      });
      const activeId = active?.dataset.section ?? active?.id;
      if (activeId) setActiveSection(activeId);
      setDarkSection(active?.dataset.editorialTheme === "dark");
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
    return <PortfolioLoadingSkeleton theme={theme} />;
  }

  return (
    <div
      className={`editorial-site recruiter-portfolio ${darkSection ? "editorial-dark" : ""} ${theme === "light" ? "editorial-soft" : ""} ${menuOpen ? "menu-open" : ""}`}
    >
      {props.isContentLoading && (
        <div className="content-refresh-indicator" role="status" aria-live="polite" aria-label="Refreshing portfolio content"><i /></div>
      )}
      <a className="skip-link" href="#main">Skip to content</a>

      <ParticleMascot
        onActivate={openSearchFrom}
        searchOpen={searchOpen}
        mode="default"
        themeColor={props.accentColor}
      />
      <SemanticSearch
        theme={theme}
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
        <p className="mono">{displayName} — AI + full-stack engineer</p>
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
              `${displayName.toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase())}, AI and full-stack engineer`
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
          className="sec featured-work"
          id="work"
          data-editorial-theme="dark"
          data-mascot='{"x":0,"y":-0.5,"s":0.03,"w":0.35}'
        >
          <div className="wrap">
            <h2 className="work-title">Selected projects.</h2>

            <div className="project-groups">
              {projectGroups.map((group) => (
                <div className={`project-group ${group.side}`} key={group.side}>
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
                </div>
              ))}
            </div>

            {!isEditorMode && projectGroups.some((group) => group.records.length > PROJECTS_PER_GROUP) && (
              <button
                type="button"
                className="browse-projects"
                aria-expanded={showAllProjects}
                onClick={() => setShowAllProjects((visible) => !visible)}
              >
                {showAllProjects ? "Show fewer projects" : `Show all ${projectCount} projects`}
              </button>
            )}

            {isEditorMode && content && (
              <div className="editor-add-projects">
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
          className="sec agent-workflow"
          id="ai-workflow"
          data-editorial-theme="dark"
          data-mascot='{"x":0.95,"y":-0.7,"s":0.06,"w":0.18}'
        >
          <div className="wrap">
            <SectionLabel>AI-assisted engineering</SectionLabel>
            <div className="workflow-heading">
              <h2 className="h2">I use AI agents throughout development. <span className="thin">I remain responsible for the result.</span></h2>
              <div className="workflow-tools mono">
                <span>Daily tools</span>
                <b>Claude Code</b>
                <b>Codex</b>
              </div>
            </div>
            <ol className="workflow-grid">
              {WORKFLOW_STEPS.map((step) => (
                <li key={step.number}>
                  <span className="workflow-number mono">{step.number}</span>
                  <h3>{step.title}</h3>
                  <p>{step.copy}</p>
                </li>
              ))}
            </ol>
            <p className="workflow-accountability mono">
              I am responsible for architecture, validation, and final quality.
            </p>
          </div>
        </section>

        <section
          className="sec experience-timeline"
          id="experience"
          data-editorial-theme="dark"
          data-mascot='{"x":-0.86,"y":-0.56,"s":0.08,"w":0.5}'
        >
          <div className="wrap">
            <SectionLabel>Experience</SectionLabel>
            <div className="section-intro compact">
              <h2 className="h2">Research and professional experience.</h2>
            </div>

            <div className="experience-list">
              {orderedExperience.map(({ entry, originalIndex }, index) => (
                <article key={`${entry.company}-${originalIndex}`}>
                  <span className="experience-index mono">{String(index + 1).padStart(2, "0")}</span>
                  <div className="experience-role">
                    <span className="mono">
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
                        value={cleanLabel(entry.title)}
                        onChange={(value) => props.onChangeExperience(originalIndex, { ...entry, title: value })}
                        isEditorMode={isEditorMode}
                        className="editable-field"
                      />
                    </h3>
                    <p className="experience-company">
                      <EditableText
                        as="span"
                        value={cleanLabel(entry.company)}
                        onChange={(value) => props.onChangeExperience(originalIndex, { ...entry, company: value })}
                        isEditorMode={isEditorMode}
                        className="editable-field"
                      />
                    </p>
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
                    <ul aria-label={`Technologies used at ${cleanLabel(entry.company)}`}>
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
            </div>
            {isEditorMode && (
              <button className="editor-add-btn" type="button" onClick={props.onAddExperience}>
                <Plus size={14} /> Add experience
              </button>
            )}
          </div>
        </section>

        <section
          className="sec capabilities"
          id="capabilities"
          data-editorial-theme="light"
          data-mascot='{"x":0.88,"y":-0.56,"s":0.08,"w":0.75}'
        >
          <div className="wrap">
            <SectionLabel>Capabilities</SectionLabel>
            <div className="section-intro compact">
              <h2 className="h2">Technical skills.</h2>
            </div>

            {isEditorMode && content ? (
              <div className="capability-editor">
                <EditableTagGroup label="AI-assisted engineering" group="aiTools" items={content.skillsData.aiTools} onUpdate={props.onUpdateSkills} />
                <EditableTagGroup label="AI systems" group="aiSystems" items={content.skillsData.aiSystems} onUpdate={props.onUpdateSkills} />
                <EditableTagGroup label="Frontend" group="frontend" items={content.skillsData.frontend} onUpdate={props.onUpdateSkills} />
                <EditableTagGroup label="Backend" group="backend" items={content.skillsData.backend} onUpdate={props.onUpdateSkills} />
                <EditableTagGroup label="Infrastructure" group="devops" items={content.skillsData.devops} onUpdate={props.onUpdateSkills} />
              </div>
            ) : (
              <div className="capability-groups">
                <article>
                  <span className="mono">01</span>
                  <h3>AI-assisted engineering</h3>
                  <div className="capability-tags">
                    {(content?.skillsData.aiTools ?? []).map((skill) => <span className="capability-tag" key={skill}>{skill}</span>)}
                  </div>
                </article>
                <article>
                  <span className="mono">02</span>
                  <h3>AI systems</h3>
                  <div className="capability-tags">
                    {(content?.skillsData.aiSystems ?? []).map((skill) => <span className="capability-tag" key={skill}>{skill}</span>)}
                  </div>
                </article>
                <article>
                  <span className="mono">03</span>
                  <h3>Full stack</h3>
                  <div className="capability-tags">
                    {fullStackSkills.map((skill) => <span className="capability-tag" key={skill}>{skill}</span>)}
                  </div>
                </article>
              </div>
            )}
          </div>
        </section>

        <section
          className="sec compact-about"
          id="about"
          data-editorial-theme="light"
          data-mascot='{"x":-0.86,"y":-0.58,"s":0.08,"w":0.34}'
        >
          <div className="wrap">
            <SectionLabel>About + education</SectionLabel>
            <div className="about-education-grid">
              <div className="about-compact-copy">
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
                  <span className="mono">{displayName} / 2026</span>
                  <h2 className="about-profile-heading">Personal profile.</h2>
                  <div className={`about-disclosure ${aboutExpanded ? "open" : ""}`}>
                    <button
                      type="button"
                      className="about-disclosure-trigger"
                      aria-expanded={aboutExpanded}
                      aria-controls="about-description"
                      onClick={() => setAboutExpanded((expanded) => !expanded)}
                    >
                      <span className="mono">
                        {aboutExpanded ? "Hide description" : "Read description"}
                      </span>
                      <i aria-hidden="true" />
                    </button>
                    <div
                      className="about-description-panel"
                      aria-hidden={!aboutExpanded}
                    >
                      <div>
                        <p id="about-description">{publicBio}</p>
                      </div>
                    </div>
                  </div>
                  <div className="about-links">
                    <a href={`mailto:${email}`}>Email ↗</a>
                    {github && <a href={github} target="_blank" rel="noreferrer">GitHub ↗</a>}
                    {linkedin && <a href={linkedin} target="_blank" rel="noreferrer">LinkedIn ↗</a>}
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

              <div className="education-compact-list">
                {visibleEducation.map(({ entry, originalIndex }, index) => (
                  <article key={`${entry.degree}-${originalIndex}`}>
                    <span className="mono">0{index + 1} · {entry.year}</span>
                    <h3>{cleanLabel(entry.degree)}</h3>
                    <p>{cleanLabel(entry.institution)}</p>
                    {isEditorMode && (
                      <div className="editor-row-actions">
                        <button type="button" onClick={() => props.onEditEducation(originalIndex)}><Edit3 size={13} /> Edit</button>
                        <button type="button" onClick={() => props.onDeleteEducation(originalIndex)}><Trash2 size={13} /> Delete</button>
                      </div>
                    )}
                  </article>
                ))}
                {isEditorMode && (
                  <button className="editor-add-btn" type="button" onClick={props.onAddEducation}>
                    <Plus size={14} /> Add education
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>

        <footer
          className="contact recruiter-contact"
          id="contact"
          data-editorial-theme="dark"
          data-mascot='{"x":0,"y":0.38,"s":0.24,"w":0.62}'
        >
          <div className="wrap">
            <span className="mono contact-kicker">Available for engineering roles and collaborations.</span>
            <h2 className="h2">Contact me.</h2>
            <div className="contact-actions">
              <a className="btn" href={`mailto:${email}?subject=Hello Francesco`}>Email me <span className="arr">→</span></a>
              <Link className="btn btn-ghost" href="/cv"><FileText size={17} /> Open CV</Link>
            </div>
            <div className="contact-directory">
              <a href={`mailto:${email}`}>{email}</a>
              {github && <a href={github} target="_blank" rel="noreferrer">GitHub ↗</a>}
              {linkedin && <a href={linkedin} target="_blank" rel="noreferrer">LinkedIn ↗</a>}
              <Link href="/cv">CV ↗</Link>
            </div>
            <div className="foot-mark" aria-hidden="true">{firstName.toLowerCase()}*</div>
            <div className="foot-base">
              <p className="mono">© {displayName} {new Date().getFullYear()}</p>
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
        </footer>
      </main>

      <div className="utility-dock" aria-label="Portfolio controls">
        <ColorPicker
          defaultH={props.accentColor.h}
          defaultS={props.accentColor.s}
          defaultL={props.accentColor.l}
          onColorChange={props.onColorChange}
          canPersist={isAuthenticated}
          onPersistDefault={props.onPersistAccentColor}
        />
        <button type="button" onClick={props.onToggleTheme} title={`Use ${theme === "dark" ? "light" : "dark"} theme`}>
          {theme === "dark" ? <Sun /> : <Moon />}<span>Theme</span>
        </button>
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
