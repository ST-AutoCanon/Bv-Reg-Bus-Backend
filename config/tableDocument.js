import path from "node:path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/*
|--------------------------------------------------------------------------
| TEMPLATE DIRECTORY
|--------------------------------------------------------------------------
|
| Backend structure:
|
| config/
|   tableDocument.js
|
| templates/
|   bus/
|     Table 2.docx
|     Table 3.docx
|     Table 5.docx
|     ...
|
*/

const TEMPLATE_DIR = path.resolve(__dirname, "../templates/bus");

/*
|--------------------------------------------------------------------------
| TABLE DOCUMENT CONFIGURATION
|--------------------------------------------------------------------------
|
| key:
|   Unique document identifier.
|
| modelKey:
|   Key used to retrieve the Mongoose model.
|
| modelName:
|   Mongoose model name for reference.
|
| fieldTableName:
|   Exact identifier used in fields.json.
|
| template:
|   DOCX template file.
|
| fileName:
|   Generated document filename.
|
| NOTE:
|   fieldTableName must match your fields.json "tables" value.
|   Update it if your fields.json uses identifiers such as
|   "T2-2", "T2-3", etc.
|
*/

export const TABLE_DOCUMENTS = {
  /* ---------------------------------------------------------------------- */
  /* TABLE 2                                                                 */
  /* ---------------------------------------------------------------------- */

  table2: {
    key: "table2",

    modelKey: "table2",
    modelName: "Table2",

    fieldTableName: "T2",

    label: "Table 2",

    template: path.resolve(TEMPLATE_DIR, "Table 2.docx"),

    fileName: "Table 2.docx",
  },

  /* ---------------------------------------------------------------------- */
  /* TABLE 3                                                                 */
  /* ---------------------------------------------------------------------- */

  table3: {
    key: "table3",

    modelKey: "table3",
    modelName: "Table3",

    fieldTableName: "T3",

    label: "Table 3",

    template: path.resolve(TEMPLATE_DIR, "Table 3.docx"),

    fileName: "Table 3.docx",
  },

  /* ---------------------------------------------------------------------- */
  /* TABLE 5                                                                 */
  /* ---------------------------------------------------------------------- */

  table5: {
    key: "table5",

    modelKey: "table5",
    modelName: "Table5",

    fieldTableName: "T5",

    label: "Table 5",

    template: path.resolve(TEMPLATE_DIR, "Table 5.docx"),

    fileName: "Table 5.docx",
  },

  /* ---------------------------------------------------------------------- */
  /* TABLE 6                                                                 */
  /* ---------------------------------------------------------------------- */

  table6: {
    key: "table6",

    modelKey: "table6",
    modelName: "Table6",

    fieldTableName: "T6",

    label: "Table 6",

    template: path.resolve(TEMPLATE_DIR, "Table 6.docx"),

    fileName: "Table 6.docx",
  },

  /* ---------------------------------------------------------------------- */
  /* TABLE 8                                                                 */
  /* ---------------------------------------------------------------------- */

  table8: {
    key: "table8",

    modelKey: "table8",
    modelName: "Table8",

    fieldTableName: "T8",

    label: "Table 8",

    template: path.resolve(TEMPLATE_DIR, "Table 8.docx"),

    fileName: "Table 8.docx",
  },

  /* ---------------------------------------------------------------------- */
  /* TABLE 11                                                                */
  /* ---------------------------------------------------------------------- */

  table11: {
    key: "table11",

    modelKey: "table11",
    modelName: "Table11",

    fieldTableName: "T11",

    label: "Table 11",

    template: path.resolve(TEMPLATE_DIR, "Table 11.docx"),

    fileName: "Table 11.docx",
  },

  /* ---------------------------------------------------------------------- */
  /* TABLE 13                                                                */
  /* ---------------------------------------------------------------------- */

  table13: {
    key: "table13",

    modelKey: "table13",
    modelName: "Table13",

    fieldTableName: "T13",

    label: "Table 13",

    template: path.resolve(TEMPLATE_DIR, "Table 13.docx"),

    fileName: "Table 13.docx",
  },

  /* ---------------------------------------------------------------------- */
  /* TABLE 22 - PART 1                                                       */
  /* ---------------------------------------------------------------------- */

  table22Part1: {
    key: "table22Part1",

    modelKey: "table22",
    modelName: "Table22",

    fieldTableName: "T22P1",

    label: "Table 22 (Part 1)",

    template: path.resolve(TEMPLATE_DIR, "Table 22 (Part 1).docx"),

    fileName: "Table 22 (Part 1).docx",
  },

  /* ---------------------------------------------------------------------- */
  /* TABLE 22 - PART 2                                                       */
  /* ---------------------------------------------------------------------- */

  table22Part2: {
    key: "table22Part2",

    modelKey: "table22",
    modelName: "Table22",

    fieldTableName: "T22P2",

    label: "Table 22 (Part 2)",

    template: path.resolve(TEMPLATE_DIR, "Table 22 (Part 2).docx"),

    fileName: "Table 22 (Part 2).docx",
  },

  /* ---------------------------------------------------------------------- */
  /* TABLE 22B                                                               */
  /* ---------------------------------------------------------------------- */

  table22B: {
    key: "table22B",

    modelKey: "table22B",
    modelName: "Table22B",

    fieldTableName: "T22B",

    label: "Table 22B",

    template: path.resolve(TEMPLATE_DIR, "Table 22B.docx"),

    fileName: "Table 22B.docx",
  },

  /* ---------------------------------------------------------------------- */
  /* TABLE 22C                                                               */
  /* ---------------------------------------------------------------------- */

  table22C: {
    key: "table22C",

    modelKey: "table22C",
    modelName: "Table22C",

    fieldTableName: "T22C",

    label: "Table 22C",

    template: path.resolve(TEMPLATE_DIR, "Table 22C.docx"),

    fileName: "Table 22C.docx",
  },

  /* ---------------------------------------------------------------------- */
  /* TABLE 22D                                                               */
  /* ---------------------------------------------------------------------- */

  table22D: {
    key: "table22D",

    modelKey: "table22D",
    modelName: "Table22D",

    fieldTableName: "T22D",

    label: "Table 22D",

    template: path.resolve(TEMPLATE_DIR, "Table 22D.docx"),

    fileName: "Table 22D.docx",
  },

  /* ---------------------------------------------------------------------- */
  /* TABLE 7C                                                                */
  /* ---------------------------------------------------------------------- */

  table7C: {
    key: "table7C",

    modelKey: "table7C",
    modelName: "Table7C",

    fieldTableName: "T7C",

    label: "Table 7C",

    template: path.resolve(TEMPLATE_DIR, "Table 7C.docx"),

    fileName: "Table 7C.docx",
  },
};

/* -------------------------------------------------------------------------- */
/* GET ONE DOCUMENT                                                           */
/* -------------------------------------------------------------------------- */

export const getTableDocument = (documentKey) => {
  const document = TABLE_DOCUMENTS[documentKey];

  if (!document) {
    const error = new Error(`Unsupported table document: ${documentKey}`);

    error.statusCode = 400;

    throw error;
  }

  return document;
};

/* -------------------------------------------------------------------------- */
/* GET ALL DOCUMENTS                                                         */
/* -------------------------------------------------------------------------- */

export const getAllTableDocuments = () => {
  return Object.values(TABLE_DOCUMENTS);
};

/* -------------------------------------------------------------------------- */
/* CHECK DOCUMENT SUPPORT                                                     */
/* -------------------------------------------------------------------------- */

export const isSupportedTableDocument = (documentKey) => {
  return Object.prototype.hasOwnProperty.call(TABLE_DOCUMENTS, documentKey);
};

/* -------------------------------------------------------------------------- */
/* GET DOCUMENTS FOR MODEL                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Returns all document templates that use the same model.
 *
 * Example:
 *
 * getDocumentsForModel("table22")
 *
 * Returns:
 * - Table 22 Part 1
 * - Table 22 Part 2
 */

export const getDocumentsForModel = (modelKey) => {
  return getAllTableDocuments().filter(
    (document) => document.modelKey === modelKey,
  );
};