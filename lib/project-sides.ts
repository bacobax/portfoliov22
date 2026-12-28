import { toProjectSlug } from "@/lib/project-path";

export type ProjectSide = "research" | "software";

/** AI-category projects whose substance is software and agents rather than machine learning. */
const SOFTWARE_AI_PROJECTS = new Set([
  "autonomous-software-agents-project",
  "digital-photo-ai",
  "prompt-engineering-thesis",
]);

/** Blue or orange: which half of the homepage a project belongs to. */
export const projectSide = (categoryId: string, title: string): ProjectSide =>
  categoryId === "ai" && !SOFTWARE_AI_PROJECTS.has(toProjectSlug(title))
    ? "research"
    : "software";

/**
 * How projects read in the homepage lists: a tidy name and what kind of work it is.
 * The order is the display order. Anything not listed falls back to its stored title.
 */
const PROJECT_LABELS: Record<string, { name: string; kind: string }> = {
  "audio-overfit-impainting": { name: "Audio inpainting", kind: "Generative AI" },
  "forgery-detection-using-adversarial-model-s-sensitivity": { name: "Forgery detection", kind: "Computer vision" },
  "few-shots-clip-adaptation": { name: "Few-shot CLIP", kind: "Vision and language" },
  "antibiotic-microbial-simulation-with-reinforcement-learning": {
    name: "Antibiotic resistance simulation",
    kind: "Reinforcement learning",
  },
  "overview-on-nlp-techniques": { name: "Overview of NLP techniques", kind: "Language models" },
  "chord-recognition": { name: "Chord recognition", kind: "Signal processing" },
  "autonomous-software-agents-project": { name: "Autonomous Software Agents", kind: "Multi-agent systems" },
  "mcpost-email-server-for-ai-assistants": { name: "MCPost", kind: "Email server for AI assistants" },
  "digital-photo-ai": { name: "Digital Photo AI", kind: "Computer vision app" },
  "prompt-engineering-thesis": { name: "Prompt engineering thesis", kind: "LLMs for software" },
  "iot-anti-theft-system": { name: "IoT anti-theft system", kind: "Connected devices" },
  "asn-smart-buisness-landing-page": { name: "ASN Smart Business", kind: "Landing page" },
  "web-and-human-computer-interaction-project": { name: "Web and human-computer interaction", kind: "Web platform" },
  "operative-systems-project": { name: "Operating systems project", kind: "Multi-process simulation" },
};
const DISPLAY_ORDER = Object.keys(PROJECT_LABELS);

export const projectLabel = (title: string) => PROJECT_LABELS[toProjectSlug(title)];

/** Projects ranked in the editor lead, then the curated order, then everything else. */
export const compareProjects = (
  first: { title: string; featuredRank?: number },
  second: { title: string; featuredRank?: number },
) => {
  const position = (title: string) => {
    const index = DISPLAY_ORDER.indexOf(toProjectSlug(title));
    return index < 0 ? DISPLAY_ORDER.length : index;
  };
  return (
    (first.featuredRank || Infinity) === (second.featuredRank || Infinity)
      ? position(first.title) - position(second.title)
      : (first.featuredRank || Infinity) - (second.featuredRank || Infinity)
  );
};
