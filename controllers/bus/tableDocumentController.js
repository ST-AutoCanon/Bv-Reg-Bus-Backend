// import fs from "node:fs/promises";

// import Field from "../../data/config/fields.json" with { type: "json" };

// import { TABLE_MODELS } from "../../config/tableModels.js";

// import {
//   getTableDocument,
//   getAllTableDocuments,
// } from "../../config/tableDocument.js";

// import { renderTableDocx } from "../../services/bus/docTableService.js";

// /* -------------------------------------------------------------------------- */
// /* GET AUTH USER ID                                                           */
// /* -------------------------------------------------------------------------- */

// const getUserId = (req) => {
//   return (
//     req.userId ||
//     req.user?._id ||
//     req.user?.id ||
//     req.user?.userId ||
//     req.auth?.userId ||
//     req.auth?.id
//   );
// };

// /* -------------------------------------------------------------------------- */
// /* GET TABLE MODEL                                                            */
// /* -------------------------------------------------------------------------- */

// const getTableModel = (modelKey) => {
//   const Model = TABLE_MODELS[modelKey];

//   if (!Model) {
//     const error = new Error(`Table model is not configured for "${modelKey}".`);

//     error.statusCode = 500;
//     throw error;
//   }

//   return Model;
// };

// /* -------------------------------------------------------------------------- */
// /* GET TABLE DATA FOR SELECTED SUBMISSION                                     */
// /* -------------------------------------------------------------------------- */

// const getTableDataForSubmission = async ({
//   modelKey,
//   submissionId,
//   userId,
// }) => {
//   const Model = getTableModel(modelKey);

//   return Model.findOne({
//     submissionId,
//     userId,
//   }).lean();
// };

// /* -------------------------------------------------------------------------- */
// /* GET FIELD DEFINITIONS                                                      */
// /* -------------------------------------------------------------------------- */

// const getFieldDefinitions = () => {
//   let fields = Field;

//   if (Field && !Array.isArray(Field) && Array.isArray(Field.fields)) {
//     fields = Field.fields;
//   }

//   if (!Array.isArray(fields)) {
//     const error = new Error(
//       "Invalid fields.json format. Expected an array of field definitions.",
//     );

//     error.statusCode = 500;
//     throw error;
//   }

//   return fields.filter(
//     (field) =>
//       field && typeof field === "object" && field.name && field.clauseNumber,
//   );
// };

// /* -------------------------------------------------------------------------- */
// /* GET FIELD TABLE NAME                                                       */
// /* -------------------------------------------------------------------------- */

// const getFieldTableName = (document) => {
//   return document.fieldTableName || document.modelKey;
// };

// /* -------------------------------------------------------------------------- */
// /* GET FIELDS FOR DOCUMENT                                                    */
// /* -------------------------------------------------------------------------- */

// // const getFieldsForTable = (fields, fieldTableName) => {
// //   return fields.filter((field) => {
// //     if (!Array.isArray(field.tables)) {
// //       return false;
// //     }

// //     return field.tables.includes(fieldTableName);
// //   });
// // };

// const normalizeTableIdentifier = (value) => {
//   return String(value || "")
//     .trim()
//     .toUpperCase()
//     .replace(/-\d+$/, "");
// };

// const getFieldsForTable = (fields, fieldTableName) => {
//   const normalizedTableName = normalizeTableIdentifier(fieldTableName);

//   return fields.filter((field) => {
//     if (!Array.isArray(field.tables)) {
//       return false;
//     }

//     return field.tables.some((table) => {
//       const normalizedFieldTable = normalizeTableIdentifier(table);

//       return normalizedFieldTable === normalizedTableName;
//     });
//   });
// };

// /* -------------------------------------------------------------------------- */
// /* GET DOCUMENT CONFIGURATION                                                 */
// /* -------------------------------------------------------------------------- */

// const getValidatedTableDocument = (documentKey) => {
//   const document = getTableDocument(documentKey);

//   if (!document.modelKey) {
//     const error = new Error(
//       `modelKey is missing from document "${documentKey}".`,
//     );

//     error.statusCode = 500;
//     throw error;
//   }

//   getTableModel(document.modelKey);

//   return document;
// };

// /* -------------------------------------------------------------------------- */
// /* GENERATE ONE DOCX DOCUMENT                                                 */
// /* -------------------------------------------------------------------------- */

// const generateTableDocument = async ({
//   document,
//   tableData,
//   submissionId,
//   fields,
// }) => {
//   const fieldTableName = getFieldTableName(document);

//   const tableFields = getFieldsForTable(fields, fieldTableName);

//   console.log("==================================================");
//   console.log(`[DOCX] Document key: ${document.key}`);
//   console.log(`[DOCX] Model key: ${document.modelKey}`);
//   console.log(`[DOCX] Field table name: ${fieldTableName}`);
//   console.log(`[DOCX] Field count: ${tableFields.length}`);
//   console.log("==================================================");

//   const templateBuffer = await fs.readFile(document.template);

//   const outputBuffer = await renderTableDocx({
//     templateBuffer,
//     tableName: fieldTableName,
//     tableData,
//     submissionId,
//     fields: tableFields,
//   });

//   return outputBuffer;
// };

// /* -------------------------------------------------------------------------- */
// /* CREATE SAFE DOWNLOAD FILENAME                                               */
// /* -------------------------------------------------------------------------- */

// const createDownloadFilename = (fileName) => {
//   return String(fileName || "document.docx")
//     .replace(/[<>:"/\\|?*\x00-\x1F]/g, "_")
//     .trim();
// };

// /* -------------------------------------------------------------------------- */
// /* SET DOCX DOWNLOAD HEADERS                                                  */
// /* -------------------------------------------------------------------------- */

// const setDocxDownloadHeaders = (res, fileName, buffer) => {
//   const safeFileName = createDownloadFilename(fileName);

//   res.setHeader(
//     "Content-Type",
//     "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
//   );

//   res.setHeader(
//     "Content-Disposition",
//     `attachment; filename="${safeFileName}"; filename*=UTF-8''${encodeURIComponent(
//       safeFileName,
//     )}`,
//   );

//   res.setHeader("Content-Length", buffer.length);
// };

// /* -------------------------------------------------------------------------- */
// /* GET TABLE DOCUMENT STATUSES                                                */
// /* -------------------------------------------------------------------------- */

// export const getTableDocumentStatuses = async (req, res) => {
//   try {
//     const submissionId = req.params.id;
//     const userId = getUserId(req);

//     if (!userId) {
//       return res.status(401).json({
//         success: false,
//         message: "Authentication required.",
//       });
//     }

//     if (!submissionId) {
//       return res.status(400).json({
//         success: false,
//         message: "Submission ID is required.",
//       });
//     }

//     const documents = await Promise.all(
//       getAllTableDocuments().map(async (document) => {
//         const tableData = await getTableDataForSubmission({
//           modelKey: document.modelKey,
//           submissionId,
//           userId,
//         });

//         return {
//           key: document.key,
//           modelKey: document.modelKey,
//           label: document.label,
//           fileName: document.fileName,
//           exists: Boolean(tableData),
//           status: tableData?.status || "not_started",
//           completionPercentage: tableData?.completionPercentage ?? 0,
//         };
//       }),
//     );

//     return res.status(200).json({
//       success: true,
//       submissionId,
//       data: documents,
//     });
//   } catch (error) {
//     console.error("Get table document statuses error:", error);

//     return res.status(error.statusCode || 500).json({
//       success: false,
//       message: error.message || "Failed to get table document statuses.",
//     });
//   }
// };

// /* -------------------------------------------------------------------------- */
// /* DOWNLOAD ONE TABLE DOCUMENT                                                */
// /* -------------------------------------------------------------------------- */

// /**
//  * Route example:
//  *
//  * GET /api/bus-documents/:id/documents/:tableName
//  *
//  * Example document keys:
//  *
//  * table2
//  * table3
//  * table22Part1
//  * table22Part2
//  *
//  * Only the selected document is generated and downloaded.
//  */

// export const downloadTableDocument = async (req, res) => {
//   try {
//     const submissionId = req.params.id;
//     const documentKey = req.params.tableName;
//     const userId = getUserId(req);

//     /* Authentication */

//     if (!userId) {
//       return res.status(401).json({
//         success: false,
//         message: "Authentication required.",
//       });
//     }

//     /* Submission ID */

//     if (!submissionId) {
//       return res.status(400).json({
//         success: false,
//         message: "Submission ID is required.",
//       });
//     }

//     /* Document key */

//     if (!documentKey) {
//       return res.status(400).json({
//         success: false,
//         message: "Document key is required.",
//       });
//     }

//     /* Validate selected document */

//     const document = getValidatedTableDocument(documentKey);

//     /* Fetch selected submission's table data */

//     const tableData = await getTableDataForSubmission({
//       modelKey: document.modelKey,
//       submissionId,
//       userId,
//     });

//     if (!tableData) {
//       return res.status(404).json({
//         success: false,
//         message: `${document.label} data was not found for this submission.`,
//       });
//     }

//     /* Load field definitions */

//     const fields = getFieldDefinitions();

//     /* Generate only the selected DOCX */

//     const outputBuffer = await generateTableDocument({
//       document,
//       tableData,
//       submissionId,
//       fields,
//     });

//     /* Use configured Word filename */

//     const downloadFileName = document.fileName || `${document.key}.docx`;

//     setDocxDownloadHeaders(res, downloadFileName, outputBuffer);

//     return res.send(outputBuffer);
//   } catch (error) {
//     console.error("Download table document error:", error);

//     return res.status(error.statusCode || 500).json({
//       success: false,
//       message: error.message || "Failed to download table document.",
//     });
//   }
// };




import fs from "node:fs/promises";

import Field from "../../data/config/fields.json" with { type: "json" };

import { TABLE_MODELS } from "../../config/tableModels.js";

import {
  getTableDocument,
  getAllTableDocuments,
} from "../../config/tableDocument.js";

// import { renderTableDocx } from "../../services/bus/docTableService.js";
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

/**
 * Group numbered table sections under their main table.
 *
 * T2     -> T2
 * T2-2   -> T2
 * T2-3   -> T2
 * T2-4   -> T2
 *
 * T3-1   -> T3
 * T7C-1  -> T7C
 * T22-02 -> T22
 *
 * This allows the initial T2 document to include all T2-* fields.
 */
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

/**
 * Select fields belonging to the requested main table.
 *
 * For T2:
 *
 * tables: ["T2"]       -> included
 * tables: ["T2-2"]     -> included
 * tables: ["T2-3"]     -> included
 * tables: ["T2-4"]     -> included
 * tables: ["T3-1"]     -> excluded
 * tables: ["T7C-1"]    -> excluded
 */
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
}) => {
  const fieldTableName = getFieldTableName(document);

  const tableFields = getFieldsForTable(fields, fieldTableName);

  console.log("==================================================");
  console.log(`[DOCX] Document key: ${document.key}`);
  console.log(`[DOCX] Model key: ${document.modelKey}`);
  console.log(`[DOCX] Field table name: ${fieldTableName}`);
  console.log(`[DOCX] Selected field count: ${tableFields.length}`);
  console.log("==================================================");

  if (tableFields.length === 0) {
    console.warn(
      `[DOCX] No field definitions matched table "${fieldTableName}".`,
    );
  }

  const templateBuffer = await fs.readFile(document.template);

const outputBuffer = await generateDocument({
  documentType: fieldTableName,
  templateBuffer,
  tableData,
  submissionId,
  fields: tableFields,
});

  return outputBuffer;
};

/* -------------------------------------------------------------------------- */
/* CREATE SAFE DOWNLOAD FILENAME                                               */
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
/* DOWNLOAD ONE TABLE DOCUMENT                                                */
/* -------------------------------------------------------------------------- */

/**
 * Route example:
 *
 * GET /api/bus-documents/:id/documents/:tableName
 *
 * Examples:
 *
 * /api/bus-documents/123/documents/table2
 * /api/bus-documents/123/documents/table3
 * /api/bus-documents/123/documents/table22Part1
 *
 * Only the selected document is generated.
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
    /* GENERATE SELECTED DOCX                                                 */
    /* ---------------------------------------------------------------------- */

    const outputBuffer = await generateTableDocument({
      document,
      tableData,
      submissionId,
      fields,
    });

    /* ---------------------------------------------------------------------- */
    /* DOWNLOAD                                                               */
    /* ---------------------------------------------------------------------- */

    const downloadFileName = document.fileName || `${document.key}.docx`;

    setDocxDownloadHeaders(res, downloadFileName, outputBuffer);

    return res.send(outputBuffer);
  } catch (error) {
    console.error("Download table document error:", error.message);

    if (res.headersSent) {
      return res.end();
    }

    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || "Failed to download table document.",
    });
  }
};
