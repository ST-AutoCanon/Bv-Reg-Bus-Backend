import { renderTable2Docx } from "./table2.service.js";
import { renderTable3Docx } from "./table3.service.js";
import { renderTable22Part1Docx } from "./table22_part1_service.js";
import { renderTable22Part2Docx } from "./table22_part2_service.js";
import { renderTable5Docx } from "./table5.service.js";
import { renderTable6Docx } from "./table6.service.js";
import { renderTable11Docx } from "./table11.service.js";
import { renderTable7CDocx } from "./table7c.service.js";
import { renderTable8Docx } from "./table8.service.js";
import { renderTable13Docx } from "./table13.service.js";
import {renderTable22BDocx} from "./table22B.service.js";
import {renderTable22CDocx} from "./table22C.service.js";
import {renderTable22DDocx} from "./table22D.service.js";
/* -------------------------------------------------------------------------- */
/* DOCUMENT RENDERER REGISTRY                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Registered document types:
 *
 * T2    - Table 2
 * T3    - Table 3
 * T22P1 - Table 22 Part 1
 * T22P2 - Table 22 Part 2
 * T5    - Table 5
 * T6    - Table 6
 * T11   - Table 11
 * T7C   - Table 7C
 */
const documentRenderers = new Map([
  ["T2", renderTable2Docx],
  ["T3", renderTable3Docx],
  ["T5", renderTable5Docx],
  ["T6", renderTable6Docx],
  ["T7C", renderTable7CDocx],
  ["T11", renderTable11Docx],
  ["T22P1", renderTable22Part1Docx],
  ["T22P2", renderTable22Part2Docx],
  ["T8",renderTable8Docx],
  ["T13",renderTable13Docx],
  ["T22B",renderTable22BDocx],
  ["T22C",renderTable22CDocx],
  ["T22D",renderTable22DDocx],
]);

/* -------------------------------------------------------------------------- */
/* NORMALIZE DOCUMENT TYPE                                                    */
/* -------------------------------------------------------------------------- */

const normalizeDocumentType = (value) => {
  return String(value ?? "")
    .trim()
    .toUpperCase();
};

/* -------------------------------------------------------------------------- */
/* REGISTER DOCUMENT RENDERER                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Dynamically register another document renderer.
 *
 * Example:
 *
 * registerDocumentRenderer("T4", renderTable4Docx);
 */
export const registerDocumentRenderer = (documentType, renderer) => {
  const normalizedType = normalizeDocumentType(documentType);

  if (!normalizedType) {
    throw new Error("Document type is required to register a renderer.");
  }

  if (typeof renderer !== "function") {
    throw new Error(`Renderer for ${normalizedType} must be a function.`);
  }

  documentRenderers.set(normalizedType, renderer);
};

/* -------------------------------------------------------------------------- */
/* GENERATE DOCUMENT                                                          */
/* -------------------------------------------------------------------------- */

/**
 * Main service used by the controller.
 *
 * Example:
 *
 * const buffer = await generateDocument({
 *   documentType: "T22P1",
 *   templateBuffer,
 *   tableData,
 *   submissionId,
 *   fields,
 * });
 */
export const generateDocument = async ({
  documentType,
  templateBuffer,
  tableData,
  submissionId,
  fields = [],
}) => {
  const normalizedType = normalizeDocumentType(documentType);

  if (!normalizedType) {
    throw new Error("Document type is required.");
  }

  const renderer = documentRenderers.get(normalizedType);

  if (!renderer) {
    throw new Error(`No DOCX renderer registered for ${normalizedType}.`);
  }

  if (!templateBuffer) {
    throw new Error("DOCX template buffer is required.");
  }

  return renderer({
    templateBuffer,
    tableData,
    submissionId,
    fields,
  });
};

/* -------------------------------------------------------------------------- */
/* GET REGISTERED DOCUMENT TYPES                                              */
/* -------------------------------------------------------------------------- */

export const getRegisteredDocumentTypes = () => {
  return Array.from(documentRenderers.keys());
};
