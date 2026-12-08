import fs from "node:fs/promises";
import path from "node:path";

import SealSign from "../../mongoSchemas/bus/sealSign.js";
import Field from "../../data/config/fields.json" with { type: "json" };

import { TABLE_MODELS } from "../../config/tableModels.js";

import {
  getTableDocument,
  getAllTableDocuments,
} from "../../config/tableDocument.js";

import { generateDocument } from "../../services/bus/documents/document.service.js";

/* -------------------------------------------------------------------------- */
/* GET AUTH USER ID                                                           */
/* -------------------------------------------------------------------------- */

const getUserId = (req) => {
  return (
    req.userId ||
    req.user?._id ||
    req.user?.id ||
    req.user?.userId ||
    req.auth?.userId ||
    req.auth?.id
  );
};

/* -------------------------------------------------------------------------- */
/* GET TABLE MODEL                                                            */
/* -------------------------------------------------------------------------- */

const getTableModel = (modelKey) => {
  const Model = TABLE_MODELS[modelKey];

  if (!Model) {
    const error = new Error(`Table model is not configured for "${modelKey}".`);

    error.statusCode = 500;
    throw error;
  }

  return Model;
};

/* -------------------------------------------------------------------------- */
/* GET TABLE DATA FOR SELECTED SUBMISSION                                     */
/* -------------------------------------------------------------------------- */

const getTableDataForSubmission = async ({
  modelKey,
  submissionId,
  userId,
}) => {
  const Model = getTableModel(modelKey);

  return Model.findOne({
    submissionId,
    userId,
  }).lean();
};

/* -------------------------------------------------------------------------- */
/* GET SEAL & SIGN DATA                                                       */
/* -------------------------------------------------------------------------- */

const getSealSignForSubmission = async ({ submissionId, userId }) => {
  console.log("[DOCX][SEALSIGN] Looking up Seal & Sign record.");

  const sealSign = await SealSign.findOne({
    submissionId,
    uploadedBy: userId,
  }).lean();

  console.log("[DOCX][SEALSIGN] Lookup result:", {
    found: Boolean(sealSign),
    hasDocumentNumber: Boolean(sealSign?.documentNumber),
    hasName: Boolean(sealSign?.name),
    hasDesignation: Boolean(sealSign?.designation),
    hasImage: Boolean(sealSign?.image),
  });

  if (!sealSign) {
    return {
      sealSign: null,
      sealSignImageBuffer: null,
    };
  }

  let sealSignImageBuffer = null;

  if (sealSign.image) {
    const imageUrlPath = String(sealSign.image).split("?")[0];
    const filename = path.basename(imageUrlPath);

    // IMPORTANT:
    // This directory must match the actual Multer upload destination
    // used when the Seal & Sign image is uploaded.
    const imagePath = path.resolve(
      process.cwd(),
      "uploads",
      "seal-sign",
      filename,
    );

    try {
      sealSignImageBuffer = await fs.readFile(imagePath);

      console.log("[DOCX][SEALSIGN] Signature image loaded:", {
        filename,
        size: sealSignImageBuffer.length,
      });
    } catch (error) {
      console.warn("[DOCX][SEALSIGN] Could not read signature image:", {
        filename,
        message: error.message,
      });
    }
  }

  return {
    sealSign,
    sealSignImageBuffer,
  };
};

/* -------------------------------------------------------------------------- */
/* GET FIELD DEFINITIONS                                                      */
/* -------------------------------------------------------------------------- */

const getFieldDefinitions = () => {
  let fields = Field;

  if (Field && !Array.isArray(Field) && Array.isArray(Field.fields)) {
    fields = Field.fields;
  }

  if (!Array.isArray(fields)) {
    const error = new Error(
      "Invalid fields.json format. Expected an array of field definitions.",
    );

    error.statusCode = 500;
    throw error;
  }

  return fields.filter(
    (field) =>
      field && typeof field === "object" && field.name && field.clauseNumber,
  );
};

/* -------------------------------------------------------------------------- */
/* NORMALIZE TABLE IDENTIFIER                                                 */
/* -------------------------------------------------------------------------- */

const normalizeTableIdentifier = (value) => {
  return String(value ?? "")
    .trim()
    .toUpperCase()
    .replace(/-\d+$/, "");
};

/* -------------------------------------------------------------------------- */
/* GET FIELD TABLE NAME                                                       */
/* -------------------------------------------------------------------------- */

const getFieldTableName = (document) => {
  return normalizeTableIdentifier(document.fieldTableName || document.modelKey);
};

/* -------------------------------------------------------------------------- */
/* GET FIELDS FOR DOCUMENT                                                    */
/* -------------------------------------------------------------------------- */

const getFieldsForTable = (fields, fieldTableName) => {
  const normalizedTableName = normalizeTableIdentifier(fieldTableName);

  return fields.filter((field) => {
    if (!Array.isArray(field.tables)) {
      return false;
    }

    return field.tables.some((table) => {
      const normalizedFieldTable = normalizeTableIdentifier(table);

      return normalizedFieldTable === normalizedTableName;
    });
  });
};

/* -------------------------------------------------------------------------- */
/* GET DOCUMENT CONFIGURATION                                                 */
/* -------------------------------------------------------------------------- */

const getValidatedTableDocument = (documentKey) => {
  const document = getTableDocument(documentKey);

  if (!document) {
    const error = new Error(
      `Document configuration not found for "${documentKey}".`,
    );

    error.statusCode = 404;
    throw error;
  }

  if (!document.modelKey) {
    const error = new Error(
      `modelKey is missing from document "${documentKey}".`,
    );

    error.statusCode = 500;
    throw error;
  }

  getTableModel(document.modelKey);

  return document;
};

/* -------------------------------------------------------------------------- */
/* GENERATE ONE DOCX DOCUMENT                                                 */
/* -------------------------------------------------------------------------- */

const generateTableDocument = async ({
  document,
  tableData,
  submissionId,
  fields,
  sealSign = null,
  sealSignImageBuffer = null,
}) => {
  const fieldTableName = getFieldTableName(document);

  const tableFields = getFieldsForTable(fields, fieldTableName);

  console.log("==================================================");
  console.log(`[DOCX] Document key: ${document.key}`);
  console.log(`[DOCX] Model key: ${document.modelKey}`);
  console.log(`[DOCX] Field table name: ${fieldTableName}`);
  console.log(`[DOCX] Selected field count: ${tableFields.length}`);
  console.log("[DOCX] Seal & Sign data:", {
    hasSealSignRecord: Boolean(sealSign),
    hasDocumentNumber: Boolean(sealSign?.documentNumber),
    hasName: Boolean(sealSign?.name),
    hasDesignation: Boolean(sealSign?.designation),
    hasSignatureImage: Boolean(sealSignImageBuffer),
  });
  console.log("==================================================");

  if (tableFields.length === 0) {
    console.warn(
      `[DOCX] No field definitions matched table "${fieldTableName}".`,
    );
  }

  const templateBuffer = await fs.readFile(document.template);

  // Pass Seal & Sign data to EVERY document type.
  const outputBuffer = await generateDocument({
    documentType: fieldTableName,
    templateBuffer,
    tableData,
    submissionId,
    fields: tableFields,
    sealSign,
    sealSignImageBuffer,
  });

  return outputBuffer;
};

/* -------------------------------------------------------------------------- */
/* CREATE SAFE DOWNLOAD FILENAME                                              */
/* -------------------------------------------------------------------------- */

const createDownloadFilename = (fileName) => {
  return String(fileName || "document.docx")
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, "_")
    .trim();
};

/* -------------------------------------------------------------------------- */
/* SET DOCX DOWNLOAD HEADERS                                                  */
/* -------------------------------------------------------------------------- */

const setDocxDownloadHeaders = (res, fileName, buffer) => {
  const safeFileName = createDownloadFilename(fileName);

  res.setHeader(
    "Content-Type",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  );

  res.setHeader(
    "Content-Disposition",
    `attachment; filename="${safeFileName}"; filename*=UTF-8''${encodeURIComponent(
      safeFileName,
    )}`,
  );

  res.setHeader("Content-Length", buffer.length);
};

/* -------------------------------------------------------------------------- */
/* GET TABLE DOCUMENT STATUSES                                                */
/* -------------------------------------------------------------------------- */

export const getTableDocumentStatuses = async (req, res) => {
  try {
    const submissionId = req.params.id;
    const userId = getUserId(req);

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Authentication required.",
      });
    }

    if (!submissionId) {
      return res.status(400).json({
        success: false,
        message: "Submission ID is required.",
      });
    }

    const documents = await Promise.all(
      getAllTableDocuments().map(async (document) => {
        const tableData = await getTableDataForSubmission({
          modelKey: document.modelKey,
          submissionId,
          userId,
        });

        return {
          key: document.key,
          modelKey: document.modelKey,
          fieldTableName: getFieldTableName(document),
          label: document.label,
          fileName: document.fileName,
          exists: Boolean(tableData),
          status: tableData?.status || "not_started",
          completionPercentage: tableData?.completionPercentage ?? 0,
        };
      }),
    );

    return res.status(200).json({
      success: true,
      submissionId,
      data: documents,
    });
  } catch (error) {
    console.error("Get table document statuses error:", error.message);

    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || "Failed to get table document statuses.",
    });
  }
};

/* -------------------------------------------------------------------------- */
/* DOWNLOAD ONE TABLE DOCUMENT                                               */
/* -------------------------------------------------------------------------- */

/**
 * Route examples:
 *
 * GET /api/bus-documents/:id/documents/table2
 * GET /api/bus-documents/:id/documents/table3
 * GET /api/bus-documents/:id/documents/table22Part1
 *
 * Only the selected document is generated.
 * Seal & Sign is applied to every generated table document.
 */

export const downloadTableDocument = async (req, res) => {
  try {
    const submissionId = req.params.id;
    const documentKey = req.params.tableName;
    const userId = getUserId(req);

    /* ---------------------------------------------------------------------- */
    /* AUTHENTICATION                                                         */
    /* ---------------------------------------------------------------------- */

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Authentication required.",
      });
    }

    /* ---------------------------------------------------------------------- */
    /* SUBMISSION ID                                                          */
    /* ---------------------------------------------------------------------- */

    if (!submissionId) {
      return res.status(400).json({
        success: false,
        message: "Submission ID is required.",
      });
    }

    /* ---------------------------------------------------------------------- */
    /* DOCUMENT KEY                                                           */
    /* ---------------------------------------------------------------------- */

    if (!documentKey) {
      return res.status(400).json({
        success: false,
        message: "Document key is required.",
      });
    }

    /* ---------------------------------------------------------------------- */
    /* VALIDATE SELECTED DOCUMENT                                             */
    /* ---------------------------------------------------------------------- */

    const document = getValidatedTableDocument(documentKey);

    /* ---------------------------------------------------------------------- */
    /* GET SELECTED SUBMISSION DATA                                           */
    /* ---------------------------------------------------------------------- */

    const tableData = await getTableDataForSubmission({
      modelKey: document.modelKey,
      submissionId,
      userId,
    });

    if (!tableData) {
      return res.status(404).json({
        success: false,
        message: `${document.label} data was not found for this submission.`,
      });
    }

    /* ---------------------------------------------------------------------- */
    /* LOAD FIELD DEFINITIONS                                                 */
    /* ---------------------------------------------------------------------- */

    const fields = getFieldDefinitions();

    /* ---------------------------------------------------------------------- */
    /* GET SEAL & SIGN DATA FOR EVERY TABLE DOCUMENT                          */
    /* ---------------------------------------------------------------------- */

    const { sealSign, sealSignImageBuffer } = await getSealSignForSubmission({
      submissionId,
      userId,
    });

    /* ---------------------------------------------------------------------- */
    /* GENERATE SELECTED DOCX                                                 */
    /* ---------------------------------------------------------------------- */

    const outputBuffer = await generateTableDocument({
      document,
      tableData,
      submissionId,
      fields,
      sealSign,
      sealSignImageBuffer,
    });

    /* ---------------------------------------------------------------------- */
    /* DOWNLOAD                                                               */
    /* ---------------------------------------------------------------------- */

    const downloadFileName = document.fileName || `${document.key}.docx`;

    setDocxDownloadHeaders(res, downloadFileName, outputBuffer);

    return res.send(outputBuffer);
  } catch (error) {
    console.error("Download table document error:", error);

    if (res.headersSent) {
      return res.end();
    }

    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || "Failed to download table document.",
    });
  }
};