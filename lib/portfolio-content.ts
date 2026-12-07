import {
  cloneDefaultContent,
  persistedPortfolioContentSchema,
  type PersistedPortfolioContent,
  type PortfolioContent,
  withDefaultCustomColor,
} from "@/lib/default-content";
import { loadProjectDocument, loadProjectImage } from "@/lib/cloudinary";
import { loadHubPortfolio } from "@/lib/content-hub-db";
import { getDb } from "@/lib/mongodb";
import type { Document } from "mongodb";

const COLLECTION_NAME = "portfolio_content";
const DOCUMENT_ID = "portfolio_content";

const hydrateProjectImages = async (
  content: PersistedPortfolioContent,
): Promise<PersistedPortfolioContent> => {
  const hydratedCategories = await Promise.all(
    content.projectCategories.map(async (category) => {
      const projects = await Promise.all(
        category.projects.map(async (project) => {
          let hydratedProject = project;

          if (project.image) {
            const hydratedImage = await loadProjectImage(project.image);
            hydratedProject = hydratedImage
              ? { ...hydratedProject, image: hydratedImage }
              : { ...hydratedProject, image: undefined };
          }

          if (project.document) {
            const hydratedDocument = await loadProjectDocument(
              project.document,
            );
            hydratedProject = hydratedDocument
              ? { ...hydratedProject, document: hydratedDocument }
              : { ...hydratedProject, document: undefined };
          }

          return hydratedProject;
        }),
      );

      return { ...category, projects };
    }),
  );

  return {
    ...content,
    projectCategories: hydratedCategories,
  };
};

export async function loadPortfolioContent(): Promise<PortfolioContent> {
  try {
    const hubPortfolio = await loadHubPortfolio();
    if (hubPortfolio) {
      const hydratedContent = await hydrateProjectImages(
        hubPortfolio as PersistedPortfolioContent,
      );
      return withDefaultCustomColor(hydratedContent);
    }

    const db = await getDb();
    const document = await db
      .collection<{ _id: string } & Document>(COLLECTION_NAME)
      .findOne({ _id: DOCUMENT_ID });

    if (!document) {
      return cloneDefaultContent();
    }

    const {
      _id: _ignoredId,
      customColor: legacyCustomColor,
      ...rest
    } = document;
    const parsed = persistedPortfolioContentSchema.safeParse(rest);

    if (!parsed.success) {
      return cloneDefaultContent();
    }

    const hydratedContent = await hydrateProjectImages(
      parsed.data as PersistedPortfolioContent,
    );
    return withDefaultCustomColor(hydratedContent, legacyCustomColor);
  } catch (error) {
    console.error("Failed to load portfolio content", error);
    return cloneDefaultContent();
  }
}
