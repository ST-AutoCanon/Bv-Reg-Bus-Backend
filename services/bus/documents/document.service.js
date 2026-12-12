import JSZip from "jszip";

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


import { patchSealSignFooters } from "./sealSignFooter.service.js";

/* -------------------------------------------------------------------------- */
/* DOCUMENT RENDERER REGISTRY                                                 */
/* -------------------------------------------------------------------------- */

const documentRenderers = new Map([
  ["T2", renderTable2Docx],
  ["T3", renderTable3Docx],
  ["T5", renderTable5Docx],
  ["T6", renderTable6Docx],
  ["T7C", renderTable7CDocx],
  ["T8", renderTable8Docx],
  ["T11", renderTable11Docx],
  ["T22P1", renderTable22Part1Docx],
  ["T22P2", renderTable22Part2Docx],
  ["T13",renderTable13Docx],
  ["T22B",renderTable22BDocx],
  ["T22C",renderTable22CDocx],
  ["T22D",renderTable22DDocx],

]);

/* -------------------------------------------------------------------------- */
/* NORMALIZE DOCUMENT TYPE                                                    */
/* -------------------------------------------------------------------------- */

const normalizeDocumentType = (value) =>
  String(value ?? "")
    .trim()
    .toUpperCase();

/* -------------------------------------------------------------------------- */
/* REGISTER DOCUMENT RENDERER                                                 */
/* -------------------------------------------------------------------------- */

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

export const generateDocument = async ({
  documentType,
  templateBuffer,
  tableData,
  submissionId,
  fields = [],
  sealSign = null,
  sealSignImageBuffer = null,
}) => {
  const normalizedType = normalizeDocumentType(documentType);

  console.log("\n========== DOCUMENT GENERATION STARTED ==========");

  console.log("[DOCX] Incoming generateDocument data:", {
    documentType: normalizedType,
    submissionId: String(submissionId ?? ""),
    hasTemplateBuffer: Boolean(templateBuffer),
    templateBufferSize: templateBuffer?.length ?? 0,
    hasTableData: Boolean(tableData),
    fieldsCount: Array.isArray(fields) ? fields.length : 0,

    hasSealSignRecord: Boolean(sealSign),
    sealSignKeys: sealSign
      ? Object.keys(
          typeof sealSign.toObject === "function"
            ? sealSign.toObject()
            : sealSign,
        )
      : [],

    hasDocumentNumber: Boolean(sealSign?.documentNumber),
    hasManufacturer: Boolean(sealSign?.manufacturer),
    hasName: Boolean(sealSign?.name),
    hasDesignation: Boolean(sealSign?.designation),
    hasSealSignImageBuffer: Boolean(sealSignImageBuffer),
    sealSignImageSize: sealSignImageBuffer?.length ?? 0,
  });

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

  /* ------------------------------------------------------------------------ */
  /* STEP 1: GENERATE ORIGINAL TABLE DOCUMENT                                 */
  /* ------------------------------------------------------------------------ */

  console.log(`[DOCX] Step 1: Running renderer for ${normalizedType}...`);

  const generatedBuffer = await renderer({
    templateBuffer,
    tableData,
    submissionId,
    fields,
  });

  if (!generatedBuffer) {
    throw new Error(
      `Renderer for ${normalizedType} did not return a DOCX buffer.`,
    );
  }

  console.log("[DOCX] Renderer completed:", {
    documentType: normalizedType,
    isBuffer: Buffer.isBuffer(generatedBuffer),
    outputSize: generatedBuffer.length,
  });

  /* ------------------------------------------------------------------------ */
  /* STEP 2: LOAD GENERATED DOCX                                              */
  /* ------------------------------------------------------------------------ */

  console.log("[DOCX] Step 2: Loading generated DOCX into JSZip...");

  const zip = await JSZip.loadAsync(generatedBuffer);

  console.log("[DOCX] DOCX loaded. Relevant files:", {
    hasDocumentXml: Boolean(zip.file("word/document.xml")),
    hasDocumentRelationships: Boolean(zip.file("word/_rels/document.xml.rels")),
    hasContentTypes: Boolean(zip.file("[Content_Types].xml")),
    footerFiles: Object.keys(zip.files).filter((fileName) =>
      /^word\/footer[^/]*\.xml$/i.test(fileName),
    ),
  });

  /* ------------------------------------------------------------------------ */
  /* STEP 3: APPLY SHARED SEAL & SIGN FOOTER                                  */
  /* ------------------------------------------------------------------------ */

  console.log("[DOCX] Step 3: Applying shared Seal & Sign footer...");

  const footerResult = await patchSealSignFooters({
    zip,
    sealSign,
    sealSignImageBuffer,
  });

  console.log("[DOCX] Seal & Sign footer result:", footerResult);

  /* ------------------------------------------------------------------------ */
  /* STEP 4: GENERATE FINAL DOCX                                              */
  /* ------------------------------------------------------------------------ */

  console.log("[DOCX] Step 4: Generating final DOCX buffer...");

  const finalBuffer = await zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: {
      level: 6,
    },
  });

  console.log("[DOCX] Final document generated successfully:", {
    documentType: normalizedType,
    finalSize: finalBuffer.length,
    footerProcessingSuccess: footerResult?.success,
    discoveredFooters: footerResult?.discoveredFooters,
    updatedFooters: footerResult?.updatedFooters,
  });

  console.log("========== DOCUMENT GENERATION COMPLETED ==========\n");

  return finalBuffer;
};

/* -------------------------------------------------------------------------- */
/* GET REGISTERED DOCUMENT TYPES                                              */
/* -------------------------------------------------------------------------- */

export const getRegisteredDocumentTypes = () => {
  return Array.from(documentRenderers.keys());
};
