import { error } from "@sveltejs/kit";
import {
  legalDocuments,
  loadLegalDocument,
} from "#lib/server/legal-documents.ts";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = ({ params }) => {
  const document = params.document ? loadLegalDocument(params.document) : null;
  if (params.document && !document) error(404, "Policy not found.");
  return {
    document,
    storagePolicy: params.document === "privacy",
    documents: legalDocuments.map(({ slug, title }) => ({ slug, title })),
  };
};
