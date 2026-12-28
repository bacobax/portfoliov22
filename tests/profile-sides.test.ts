import { describe, expect, it } from "vitest";

import { degreeName, degreeSide, experienceSide, tidyCase } from "@/lib/profile-sides";

describe("experienceSide", () => {
  it("keeps pure research on the blue side", () => {
    expect(experienceSide({ title: "Research Intern", tags: ["Generative AI", "Computer Vision"] })).toBe("research");
  });
  it("puts roles that ship software on the orange side", () => {
    expect(experienceSide({ title: "Research Intern", tags: ["LLMs", "Next.js"] })).toBe("software");
    expect(experienceSide({ title: "External consultant", tags: ["Web Dev", "IOT"] })).toBe("software");
    expect(experienceSide({ title: "New role", tags: [] })).toBe("software");
  });
});

describe("tidyCase", () => {
  it("only touches text stored in capitals", () => {
    expect(tidyCase("EXTERNAL CONSULTANT")).toBe("External Consultant");
    expect(tidyCase("Research Intern, ÉTS")).toBe("Research Intern, ÉTS");
  });
});

describe("degrees", () => {
  it("pairs the master's with research and the bachelor's with software", () => {
    expect(degreeSide("MASTER DEGREE ARTIFICIAL INTELLIGENCE SYSTEMS")).toBe("research");
    expect(degreeSide("BACHELOR’S DEGREE COMPUTER SCIENCE")).toBe("software");
  });
  it("tidies stored names and leaves unusual ones alone", () => {
    expect(degreeName("MASTER DEGREE ARTIFICIAL INTELLIGENCE SYSTEMS")).toBe("Master’s in Artificial Intelligence Systems");
    expect(degreeName("BACHELOR’S DEGREE COMPUTER SCIENCE")).toBe("Bachelor’s in Computer Science");
    expect(degreeName("Master's degree in AI Systems")).toBe("Master’s in AI Systems");
    expect(degreeName("ITIS (Technical High-School) - Robotics")).toBe("ITIS (Technical High-School) - Robotics");
  });
});
