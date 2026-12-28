import { describe, expect, it } from "vitest";

import { compareProjects, projectLabel, projectSide } from "@/lib/project-sides";

describe("projectSide", () => {
  it("puts machine learning work on the research side", () => {
    expect(projectSide("ai", "FEW SHOTS CLIP ADAPTATION")).toBe("research");
    expect(projectSide("ai", "Forgery detection using adversarial model's sensitivity")).toBe("research");
  });

  it("puts agents and AI products on the software side", () => {
    expect(projectSide("ai", "AUTONOMOUS SOFTWARE AGENTS PROJECT")).toBe("software");
    expect(projectSide("ai", "DIGITAL PHOTO AI")).toBe("software");
  });

  it("treats every non-AI category as software", () => {
    expect(projectSide("webdev", "ASN SMART BUISNESS LANDING PAGE")).toBe("software");
    expect(projectSide("software", "IOT ANTI THEFT SYSTEM")).toBe("software");
  });
});

describe("project lists", () => {
  it("puts editor-ranked projects first, then the curated order, then unknown ones", () => {
    const titles = [
      { title: "Something new" },
      { title: "FEW SHOTS CLIP ADAPTATION" },
      { title: "AUDIO OVERFIT IMPAINTING" },
      { title: "CHORD RECOGNITION", featuredRank: 1 },
    ].sort(compareProjects).map((project) => project.title);
    expect(titles).toEqual([
      "CHORD RECOGNITION",
      "AUDIO OVERFIT IMPAINTING",
      "FEW SHOTS CLIP ADAPTATION",
      "Something new",
    ]);
  });

  it("has no label for projects it does not know", () => {
    expect(projectLabel("Something new")).toBeUndefined();
  });
});
