import { z } from "zod"

import { DEFAULT_THEME_COLORS, type ThemeMode } from "./theme"

export type ProjectStatus =
  | "PRODUCTION"
  | "BETA"
  | "DEVELOPMENT"
  | "ONGOING"
  | "TERMINED"

export interface ProjectImage {
  assetId: string
  publicId: string
  version: number
  versionId?: string
  format: string
  resourceType: "image"
  createdAt: string
  width: number
  height: number
  bytes: number
  originalFilename?: string
  originalExtension?: string
  displayName?: string
  secureUrl?: string
  url?: string
}

export interface ProjectDocument {
  assetId: string
  publicId: string
  version: number
  versionId?: string
  format: string
  resourceType: "image" | "raw"
  createdAt: string
  bytes: number
  originalFilename?: string
  originalExtension?: string
  displayName?: string
  secureUrl?: string
  url?: string
}

export interface Project {
  id?: string
  showcaseVisible?: boolean
  title: string
  description: string
  cvDescription?: string
  status: ProjectStatus
  metrics: Record<string, string>
  githubUrl?: string
  projectUrl?: string
  image?: ProjectImage
  document?: ProjectDocument
  showInCv: boolean
  featuredRank?: 1 | 2 | 3
}

export type ProjectVisual = "brain" | "sphere" | "engine"

export interface ProjectCategory {
  id: string
  name: string
  visual: ProjectVisual
  projects: Project[]
}

export interface ProfileImage {
  url: string
  alt: string
}

export interface ProfileData {
  name: string
  title: string
  bio: string
  publicBio?: string
  headline?: string
  agentSummary?: string
  /** Uploaded portrait; the bundled photo is used when absent. */
  profileImage?: ProfileImage
}

export interface ContactLink {
  id?: string
  label: string
  url: string
}

export interface ContactData {
  location: string
  email: string
  phone: string
  piva: string
  links: ContactLink[]
}

export interface AboutStats {
  projects: string
  commits: string
  experience: string
  efficiency: string
}

export interface SystemStatusEntry {
  id: string
  label: string
  value: number
}

export type SystemStatus = SystemStatusEntry[]

export interface ExperienceEntry {
  id?: string
  showcaseVisible?: boolean
  year: string
  title: string
  company: string
  description: string
  cvDescription?: string
  tags: string[]
}

export interface EducationEntry {
  id?: string
  showcaseVisible?: boolean
  year: string
  degree: string
  institution: string
  description: string
  cvDescription?: string
  tags: string[]
}

const defaultExperienceLog: ExperienceEntry[] = [
  {
    year: "2021 - PRESENT",
    title: "SENIOR_FULL_STACK_ENGINEER",
    company: "TechCorp Industries",
    description:
      "Leading development of cloud-native applications. Architected microservices handling 10M+ requests/day.",
    tags: ["React", "Node.js", "AWS", "Docker"],
  },
  {
    year: "2019 - 2021",
    title: "SOFTWARE_ENGINEER",
    company: "StartupXYZ",
    description:
      "Built scalable web applications from ground up. Reduced load times by 60% through optimization.",
    tags: ["Vue.js", "Python", "PostgreSQL"],
  },
  {
    year: "2018 - 2019",
    title: "JUNIOR_DEVELOPER",
    company: "Digital Solutions Inc",
    description:
      "Developed responsive web interfaces and RESTful APIs. Collaborated with cross-functional teams.",
    tags: ["JavaScript", "Express", "MongoDB"],
  },
]

const defaultEducationLog: EducationEntry[] = [
  {
    year: "2016 - 2018",
    degree: "M.S. SOFTWARE_ENGINEERING",
    institution: "Global Tech University",
    description:
      "Focused on distributed systems, cloud-native architectures, and advanced software design patterns.",
    tags: ["Distributed Systems", "Cloud Architecture", "Leadership"],
  },
  {
    year: "2012 - 2016",
    degree: "B.S. COMPUTER_SCIENCE",
    institution: "Innovation Institute of Technology",
    description:
      "Graduated with honors. Specialized in algorithms, data structures, and human-computer interaction.",
    tags: ["Algorithms", "HCI", "Dean's List"],
  },
]

export interface SkillsData {
  frontend: string[]
  backend: string[]
  devops: string[]
  aiTools: string[]
  aiSystems: string[]
}

export type ThemeColor = { h: number; s: number; l: number }

export type ThemeColors = Record<ThemeMode, ThemeColor>

export interface PortfolioContent {
  profileData: ProfileData
  contactData: ContactData
  aboutStats: AboutStats
  systemStatus: SystemStatus
  lastDeployment: string
  experienceLog: ExperienceEntry[]
  educationLog: EducationEntry[]
  skillsData: SkillsData
  projectCategories: ProjectCategory[]
  themeColors: ThemeColors
}

const systemStatusEntrySchema = z.object({
  id: z.string(),
  label: z.string(),
  value: z.number().int().min(0).max(100),
})

const legacySystemStatusSchema = z.object({
  frontend: z.number().int().min(0).max(100),
  backend: z.number().int().min(0).max(100),
  devops: z.number().int().min(0).max(100),
  database: z.number().int().min(0).max(100),
})

const defaultSystemStatus: SystemStatus = [
  { id: "frontend", label: "FRONTEND", value: 95 },
  { id: "backend", label: "BACKEND", value: 88 },
  { id: "devops", label: "DEVOPS", value: 82 },
  { id: "database", label: "DATABASE", value: 90 },
]

const systemStatusSchema: z.ZodEffects<z.ZodTypeAny, SystemStatus, unknown> = z
  .union([z.array(systemStatusEntrySchema).min(1), legacySystemStatusSchema, z.undefined()])
  .transform((status) => {
    if (!status) {
      return [...defaultSystemStatus]
    }

    if (Array.isArray(status)) {
      return status
    }

    return [
      { id: "frontend", label: "FRONTEND", value: status.frontend },
      { id: "backend", label: "BACKEND", value: status.backend },
      { id: "devops", label: "DEVOPS", value: status.devops },
      { id: "database", label: "DATABASE", value: status.database },
    ]
  })

const themeColorSchema = z.object({
  h: z.number(),
  s: z.number(),
  l: z.number(),
})

const projectImageSchema = z.object({
  assetId: z.string(),
  publicId: z.string(),
  version: z.number().int().nonnegative(),
  versionId: z.string().optional(),
  format: z.string(),
  resourceType: z.literal("image"),
  createdAt: z.string(),
  width: z.number().int().nonnegative(),
  height: z.number().int().nonnegative(),
  bytes: z.number().int().nonnegative(),
  originalFilename: z.string().optional(),
  originalExtension: z.string().optional(),
  displayName: z.string().optional(),
  secureUrl: z.string().url().optional(),
  url: z.string().url().optional(),
})

const projectDocumentSchema = z.object({
  assetId: z.string(),
  publicId: z.string(),
  version: z.number().int().nonnegative(),
  versionId: z.string().optional(),
  format: z.string(),
  resourceType: z.union([z.literal("image"), z.literal("raw")]),
  createdAt: z.string(),
  bytes: z.number().int().nonnegative(),
  originalFilename: z.string().optional(),
  originalExtension: z.string().optional(),
  displayName: z.string().optional(),
  secureUrl: z.string().url().optional(),
  url: z.string().url().optional(),
})

const coerceCvVisibility = (value: unknown): boolean | undefined => {
  if (typeof value === "boolean") {
    return value
  }

  if (typeof value === "number") {
    return value !== 0
  }

  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase()

    if (normalized === "true" || normalized === "1") {
      return true
    }

    if (normalized === "false" || normalized === "0") {
      return false
    }
  }

  return undefined
}

const normalizeProjectCvVisibility = (value: unknown): unknown => {
  if (!value || typeof value !== "object") {
    return value
  }

  const project = value as Record<string, unknown>
  const legacyVisibility = coerceCvVisibility(project.show_on_cv)
  if (legacyVisibility !== undefined) {
    return { ...project, showInCv: legacyVisibility }
  }

  const camelCaseVisibility = coerceCvVisibility(project.showInCv)
  if (camelCaseVisibility !== undefined) {
    return { ...project, showInCv: camelCaseVisibility }
  }

  return value
}

export const portfolioContentSchema = z.object({
  profileData: z.object({
    name: z.string(),
    title: z.string(),
    bio: z.string(),
    publicBio: z.string().optional(),
    headline: z.string().optional(),
    agentSummary: z.string().optional(),
    profileImage: z.object({ url: z.string(), alt: z.string() }).optional(),
  }),
  contactData: z
    .object({
      location: z.string(),
      email: z.string(),
      phone: z.string(),
      piva: z.string(),
      links: z.array(
        z.object({
          id: z.string().optional(),
          label: z.string(),
          url: z.string(),
        }),
      ),
    })
    .optional(),
  aboutStats: z.object({
    projects: z.string(),
    commits: z.string(),
    experience: z.string(),
    efficiency: z.string(),
  }),
  systemStatus: systemStatusSchema,
  experienceLog: z
    .array(
      z.object({
        id: z.string().optional(),
        showcaseVisible: z.boolean().optional(),
        year: z.string(),
        title: z.string(),
        company: z.string(),
        description: z.string(),
        cvDescription: z.string().optional(),
        tags: z.array(z.string()),
      }),
    )
    .default(defaultExperienceLog)
    .optional(),
  educationLog: z
    .array(
      z.object({
        id: z.string().optional(),
        showcaseVisible: z.boolean().optional(),
        year: z.string(),
        degree: z.string(),
        institution: z.string(),
        description: z.string(),
        cvDescription: z.string().optional(),
        tags: z.array(z.string()),
      }),
    )
    .default(defaultEducationLog)
    .optional(),
  skillsData: z.object({
    frontend: z.array(z.string()),
    backend: z.array(z.string()),
    devops: z.array(z.string()),
    aiTools: z.array(z.string()).optional(),
    aiSystems: z.array(z.string()).optional(),
  }),
  projectCategories: z
    .array(
      z.object({
        id: z.string(),
        name: z.string(),
        visual: z.union([z.literal("brain"), z.literal("sphere"), z.literal("engine")]),
        projects: z.array(
          z.preprocess(
            normalizeProjectCvVisibility,
            z.object({
              id: z.string().optional(),
              showcaseVisible: z.boolean().optional(),
              title: z.string(),
              description: z.string(),
              cvDescription: z.string().optional(),
              status: z.union([
                z.literal("PRODUCTION"),
                z.literal("BETA"),
                z.literal("DEVELOPMENT"),
                z.literal("ONGOING"),
                z.literal("TERMINED"),
              ]),
              metrics: z.record(z.string()),
              githubUrl: z.string().url().optional(),
              projectUrl: z.string().url().optional(),
              image: projectImageSchema.optional(),
              document: projectDocumentSchema.optional(),
              showInCv: z.boolean().default(true),
              featuredRank: z
                .union([z.literal(1), z.literal(2), z.literal(3)])
                .optional(),
            }),
          ),
        ),
      }),
    )
    .min(1),
  lastDeployment: z.string(),
  themeColors: z.object({
    dark: themeColorSchema,
    light: themeColorSchema,
  }),
})

const persistedThemeColorsSchema = z
  .object({
    dark: themeColorSchema.optional(),
    light: themeColorSchema.optional(),
  })
  .partial()
  .optional()

export const persistedPortfolioContentSchema = portfolioContentSchema.omit({
  themeColors: true,
}).extend({
  themeColors: persistedThemeColorsSchema,
})

export type PersistedPortfolioContent = z.infer<typeof persistedPortfolioContentSchema>

const isThemeColor = (value: unknown): value is ThemeColor => {
  if (!value || typeof value !== "object") {
    return false
  }

  const candidate = value as Partial<ThemeColor>
  return (
    typeof candidate.h === "number" &&
    typeof candidate.s === "number" &&
    typeof candidate.l === "number"
  )
}

export function withDefaultCustomColor(
  content: PersistedPortfolioContent,
  legacyCustomColor?: unknown,
): PortfolioContent {
  const defaults = cloneDefaultContent()
  const resolvedThemeColors: ThemeColors = {
    dark: { ...defaults.themeColors.dark },
    light: { ...defaults.themeColors.light },
  }

  const providedThemeColors = content.themeColors ?? {}

  if (isThemeColor(providedThemeColors.dark)) {
    resolvedThemeColors.dark = providedThemeColors.dark
  } else if (isThemeColor(legacyCustomColor)) {
    resolvedThemeColors.dark = legacyCustomColor
  } else {
    const customColor = (content as Record<string, unknown>).customColor
    if (isThemeColor(customColor)) {
      resolvedThemeColors.dark = customColor
    }
  }

  if (isThemeColor(providedThemeColors.light)) {
    resolvedThemeColors.light = providedThemeColors.light
  }

  const { themeColors: _ignoredThemeColors, customColor: _ignoredCustomColor, ...rest } =
    content as PersistedPortfolioContent & { customColor?: unknown }

  return {
    ...rest,
    profileData: {
      ...content.profileData,
      publicBio:
        content.profileData.publicBio ??
        content.profileData.bio,
      headline:
        content.profileData.headline ??
        "I build AI systems and full-stack software.",
      agentSummary:
        content.profileData.agentSummary ??
        "I use Claude Code and Codex for planning, implementation, debugging, and review.",
    },
    contactData: content.contactData ?? defaults.contactData,
    experienceLog: content.experienceLog ?? defaults.experienceLog,
    educationLog: content.educationLog ?? defaults.educationLog,
    lastDeployment: content.lastDeployment ?? defaults.lastDeployment,
    systemStatus: content.systemStatus ?? defaults.systemStatus,
    skillsData: {
      ...content.skillsData,
      aiTools: content.skillsData.aiTools ?? [
        "Claude Code",
        "Codex",
        "Prompt Engineering",
      ],
      aiSystems: content.skillsData.aiSystems ?? [
        "PyTorch",
        "Computer Vision",
        "Generative AI",
        "Reinforcement Learning",
      ],
    },
    themeColors: resolvedThemeColors,
  }
}

export const defaultContent: PortfolioContent = {
  profileData: {
    name: "JOHN_DOE.exe",
    title: "AI + FULL-STACK ENGINEER",
    bio: "I build scalable software with modern web technologies and cloud infrastructure. My work includes frontend development, backend systems, and performance optimization.",
    publicBio:
      "I hold a master’s degree in AI Systems and work on generative models, computer vision, and full-stack software.",
    headline: "I build AI systems and full-stack software.",
    agentSummary:
      "I use Claude Code and Codex for planning, implementation, debugging, and review.",
  },
  contactData: {
    location: "Via Entracque, 10, Cuneo (12100)",
    email: "quicksolver02@gmail.com",
    phone: "",
    piva: "P.IVA: 04081230049 - QuickSolver",
    links: [
      { id: "email", label: "Email", url: "quicksolver02@gmail.com" },
      { id: "github", label: "GitHub", url: "https://github.com/bacobax" },
      {
        id: "linkedin",
        label: "LinkedIn",
        url: "https://www.linkedin.com/in/francesco-bassignana/",
      },
    ],
  },
  aboutStats: {
    projects: "47",
    commits: "2.3K",
    experience: "5Y",
    efficiency: "98%",
  },
  systemStatus: [...defaultSystemStatus],
  lastDeployment: "2024-03-15 14:32:07 UTC",
  experienceLog: defaultExperienceLog,
  educationLog: defaultEducationLog,
  skillsData: {
    aiTools: ["Claude Code", "Codex", "Prompt Engineering"],
    aiSystems: [
      "PyTorch",
      "Computer Vision",
      "Generative AI",
      "Reinforcement Learning",
    ],
    frontend: ["React", "Next.js", "TypeScript", "Tailwind CSS", "Vue.js"],
    backend: ["Node.js", "Python", "Go", "PostgreSQL", "Redis"],
    devops: ["Docker", "Kubernetes", "AWS", "CI/CD", "Terraform"],
  },
  projectCategories: [
    {
      id: "ai",
      name: "AI",
      visual: "brain",
      projects: [
        {
          title: "NEURAL_NETWORK_DASHBOARD",
          description: "Real-time ML model monitoring system with predictive analytics and automated alerting.",
          status: "PRODUCTION",
          metrics: { users: "15K", uptime: "99.9%" },
          githubUrl: "https://github.com/johndoe/neural-network-dashboard",
          projectUrl: "https://neural-dashboard.example.com",
          showInCv: true,
        },
        {
          title: "NLP_SENTIMENT_ANALYZER",
          description: "Advanced natural language processing engine for real-time sentiment analysis across multiple languages.",
          status: "ONGOING",
          metrics: { accuracy: "94%", speed: "50ms" },
          projectUrl: "https://sentiment-analyzer.example.com",
          showInCv: true,
        },
      ],
    },
    {
      id: "webdev",
      name: "WEB_DEV",
      visual: "sphere",
      projects: [
        {
          title: "E-COMMERCE_PLATFORM",
          description: "Full-stack e-commerce solution with real-time inventory, payment processing, and analytics dashboard.",
          status: "PRODUCTION",
          metrics: { transactions: "100K+", revenue: "$2M" },
          projectUrl: "https://commerce-platform.example.com",
          showInCv: true,
        },
        {
          title: "SOCIAL_MEDIA_APP",
          description: "Real-time social networking platform with live messaging, media sharing, and content moderation.",
          status: "BETA",
          metrics: { users: "50K", messages: "1M/day" },
          projectUrl: "https://beta.social-app.example.com",
          showInCv: true,
        },
      ],
    },
    {
      id: "software",
      name: "SOFTWARE_DEV",
      visual: "engine",
      projects: [
        {
          title: "DISTRIBUTED_CACHE_SYSTEM",
          description: "High-performance caching layer reducing database load by 85% across microservices.",
          status: "PRODUCTION",
          metrics: { requests: "50M/day", latency: "12ms" },
          projectUrl: "https://cache-system.example.com",
          showInCv: true,
        },
        {
          title: "API_GATEWAY_v3",
          description: "Scalable API gateway with rate limiting, authentication, and request transformation.",
          status: "TERMINED",
          metrics: { endpoints: "200+", throughput: "10K/s" },
          githubUrl: "https://github.com/johndoe/api-gateway-v3",
          projectUrl: "https://api-gateway.example.com",
          showInCv: true,
        },
        {
          title: "MONITORING_SUITE",
          description: "Comprehensive observability platform with custom metrics, logs, and distributed tracing.",
          status: "DEVELOPMENT",
          metrics: { services: "45", alerts: "120" },
          projectUrl: "https://monitoring-suite.example.com",
          showInCv: true,
        },
      ],
    },
  ],
  themeColors: {
    dark: { ...DEFAULT_THEME_COLORS.dark },
    light: { ...DEFAULT_THEME_COLORS.light },
  },
}

export function cloneDefaultContent(): PortfolioContent {
  return JSON.parse(JSON.stringify(defaultContent))
}
