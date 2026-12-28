import type { ProjectSide } from "@/lib/project-sides";

const SOFTWARE_WORK = /\b(web|next|react|node|rest|iot|firmware|full.?stack|backend|frontend|langchain|devops)\b/i;
const RESEARCH_ROLE = /\b(research|researcher|phd|scientist)\b/i;

/** Blue or orange for a role: research work that ships no software is blue, the rest is orange. */
export const experienceSide = (entry: { title: string; tags: string[] }): ProjectSide =>
  RESEARCH_ROLE.test(entry.title) && !entry.tags.some((tag) => SOFTWARE_WORK.test(tag))
    ? "research"
    : "software";

/** The master's belongs to machine learning, everything before it to software. */
export const degreeSide = (degree: string): ProjectSide =>
  /\b(master|msc|phd|doctora)/i.test(degree) ? "research" : "software";

/** Stored names in capitals are shown as "Francesco Bassignana"; anything mixed-case is left as written. */
export const tidyCase = (text: string) =>
  text === text.toUpperCase()
    ? text.toLowerCase().replace(/(^|[\s-])\p{L}/gu, (start) => start.toUpperCase())
    : text;

/** "MASTER DEGREE ARTIFICIAL INTELLIGENCE SYSTEMS" reads as "Master’s in Artificial Intelligence Systems". */
export const degreeName = (degree: string) => {
  const match = degree.trim().match(/^(master|bachelor)(?:[’']?s)?\s+degree\s+(?:in\s+)?(.+)$/i);
  return match ? `${tidyCase(match[1].toUpperCase())}’s in ${tidyCase(match[2])}` : degree.trim();
};
