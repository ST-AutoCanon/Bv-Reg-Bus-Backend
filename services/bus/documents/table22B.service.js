
import JSZip from "jszip";

/* -------------------------------------------------------------------------- */
/* XML HELPERS                                                                */
/* -------------------------------------------------------------------------- */

const escapeXml = (value) => {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
};

const decodeXml = (value) => {
  return String(value ?? "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
};

const normalizeText = (value) => {
  return decodeXml(value)
    .replace(/<[^>]*>/g, "")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
};

const normalizeClauseNumber = (value) => {
  return String(value ?? "")
    .replace(/\s+/g, "")
    .replace(/[^a-zA-Z0-9.]/g, "")
    .toUpperCase();
};

const getClauseNumbers = (value) => {
  const text = String(value ?? "");
  const matches = text.match(/[A-Z]*\d+(?:\.\d+)*/gi);

  return matches
    ? matches.map(normalizeClauseNumber).filter(Boolean)
    : [];
};

const stripXml = (xml) => {
  return decodeXml(
    String(xml ?? "")
      .replace(/<w:tab\b[^>]*\/>/g, " ")
      .replace(/<w:br\b[^>]*\/>/g, " ")
      .replace(/<w:cr\b[^>]*\/>/g, " ")
      .replace(/<[^>]+>/g, "")
  ).replace(/\s+/g, " ").trim();
};

/* -------------------------------------------------------------------------- */
/* TABLE DATA HELPERS                                                         */
/* -------------------------------------------------------------------------- */

const getRawDataObject = (tableData) => {
  if (!tableData) return {};

  if (
    tableData.data &&
    typeof tableData.data === "object" &&
    !Array.isArray(tableData.data)
  ) {
    return tableData.data;
  }

  return tableData;
};

const hasValue = (value) => {
  if (value === null || value === undefined) return false;

  if (typeof value === "string") {
    return value.trim() !== "";
  }

  if (Array.isArray(value)) {
    return value.length > 0;
  }

  if (typeof value === "object") {
    return Object.keys(value).length > 0;
  }

  return true;
};

const formatValue = (value) => {
  if (value === null || value === undefined) return "";

  if (typeof value === "boolean") {
    return value ? "Yes" : "No";
  }

  if (Array.isArray(value)) {
    return value
      .map(formatValue)
      .filter(Boolean)
      .join(", ");
  }

  if (typeof value === "object") {
    if (value.value !== undefined) {
      return formatValue(value.value);
    }

    if (value.label !== undefined) {
      return formatValue(value.label);
    }

    return Object.entries(value)
      .map(([key, item]) => {
        if (!hasValue(item)) return "";
        return `${key}: ${formatValue(item)}`;
      })
      .filter(Boolean)
      .join(", ");
  }

  return String(value);
};

const formatFieldValue = (value, field = {}) => {
  const formattedValue = formatValue(value);

  if (!formattedValue) {
    return "";
  }

  const prefix = String(field.prefix ?? "");
  const suffix = String(field.suffix ?? "");

  const prefixText = prefix
    ? `${prefix}${/\s$/.test(prefix) ? "" : " "}`
    : "";

  const suffixText = suffix
    ? `${/^\s/.test(suffix) ? "" : " "}${suffix}`
    : "";

  return `${prefixText}${formattedValue}${suffixText}`;
};

/* -------------------------------------------------------------------------- */
/* RECURSIVE FIELD VALUE LOOKUP                                                */
/* -------------------------------------------------------------------------- */

const findValueByFieldName = (object, fieldName) => {
  if (!object || typeof object !== "object" || !fieldName) {
    return undefined;
  }

  if (
    Object.prototype.hasOwnProperty.call(object, fieldName) &&
    hasValue(object[fieldName])
  ) {
    return object[fieldName];
  }

  for (const value of Object.values(object)) {
    if (value && typeof value === "object") {
      const result = findValueByFieldName(value, fieldName);

      if (result !== undefined && hasValue(result)) {
        return result;
      }
    }
  }

  return undefined;
};

/* -------------------------------------------------------------------------- */
/* FIELD DEFINITION NORMALIZATION                                              */
/* -------------------------------------------------------------------------- */

const normalizeFieldDefinition = (field) => {
  if (!field || typeof field !== "object") return null;

  const clauseNumbers = getClauseNumbers(field.clauseNumber);

  if (!clauseNumbers.length || !field.name) {
    return null;
  }

  const tables = Array.isArray(field.tables)
    ? field.tables
    : field.tables
      ? [field.tables]
      : [];

  return {
    ...field,
    name: String(field.name).trim(),
    label: String(field.label ?? field.name).trim(),
    clauseNumbers,
    tables: tables.map((table) =>
      String(table).trim().toUpperCase()
    ),
  };
};

/* -------------------------------------------------------------------------- */
/* TABLE 22B FIELD MAP                                                         */
/* -------------------------------------------------------------------------- */

const isTable22BField = (field) => {
  return field.tables.some((table) => {
    return /^T22B(?:-\d+)?$/i.test(table);
  });
};

const createTable22BClauseFieldMap = (fields = []) => {
  const map = new Map();

  const selectedFields = fields
    .map(normalizeFieldDefinition)
    .filter(Boolean)
    .filter(isTable22BField);

  console.log("==================================================");
  console.log("[DOCX] Table key: table22B");
  console.log("[DOCX] Field table name: T22B");
  console.log("[DOCX] Selected field count:", selectedFields.length);

  if (!selectedFields.length) {
    console.warn('[DOCX] No field definitions matched table "T22B".');
    console.log("==================================================");
    return map;
  }

  for (const field of selectedFields) {
    for (const clause of field.clauseNumbers) {
      if (map.has(clause)) {
        const existing = map.get(clause);

        if (existing.name !== field.name) {
          console.warn(
            `[DOCX] Duplicate clause ${clause}: ` +
            `${existing.name} / ${field.name}`
          );
        }

        continue;
      }

      map.set(clause, field);
    }
  }

  console.log(
    "[DOCX] T22B clause mappings:",
    Array.from(map.entries()).map(([clause, field]) => ({
      clause,
      field: field.name,
    }))
  );

  console.log("==================================================");

  return map;
};

/* -------------------------------------------------------------------------- */
/* GET FIELD VALUE                                                             */
/* -------------------------------------------------------------------------- */

const getValueForClause = (clause, clauseFieldMap, rawData) => {
  const field = clauseFieldMap.get(clause);

  if (!field) return "";

  const value = findValueByFieldName(rawData, field.name);

  if (!hasValue(value)) return "";

  return formatFieldValue(value, field);
};

/* -------------------------------------------------------------------------- */
/* WORD XML ROW HELPERS                                                        */
/* -------------------------------------------------------------------------- */

const getTableRows = (documentXml) => {
  return documentXml.match(/<w:tr\b[\s\S]*?<\/w:tr>/g) || [];
};

const getTableCells = (rowXml) => {
  return rowXml.match(/<w:tc\b[\s\S]*?<\/w:tc>/g) || [];
};

const getCellText = (cellXml) => {
  return stripXml(cellXml);
};

const getRowInfo = (rowXml) => {
  const cells = getTableCells(rowXml);

  if (cells.length < 3) {
    return null;
  }

  const clauseText = getCellText(cells[0]);
  const description = getCellText(cells[1]);
  const existingValue = getCellText(cells[cells.length - 1]);

  const clauses = getClauseNumbers(clauseText);

  if (!clauses.length) {
    return null;
  }

  return {
    cells,
    clause: clauses[0],
    description,
    existingValue,
  };
};

/* -------------------------------------------------------------------------- */
/* REPLACE VALUE IN LAST CELL                                                  */
/* -------------------------------------------------------------------------- */

const createValueParagraph = (cellXml, value) => {
  const paragraphMatch = cellXml.match(
    /<w:p\b[\s\S]*?<\/w:p>/
  );

  const existingParagraph = paragraphMatch
    ? paragraphMatch[0]
    : "<w:p/>";

  const pPrMatch = existingParagraph.match(
    /<w:pPr\b[\s\S]*?<\/w:pPr>/
  );

  const rPrMatch = existingParagraph.match(
    /<w:rPr\b[\s\S]*?<\/w:rPr>/
  );

  const pPr = pPrMatch ? pPrMatch[0] : "";
  const rPr = rPrMatch ? rPrMatch[0] : "";

  const lines = String(value).split(/\r?\n/);

  const runs = lines
    .map((line, index) => {
      const breakXml =
        index > 0 ? "<w:r><w:br/></w:r>" : "";

      return (
        breakXml +
        `<w:r>${rPr}<w:t xml:space="preserve">${escapeXml(line)}</w:t></w:r>`
      );
    })
    .join("");

  return `<w:p>${pPr}${runs}</w:p>`;
};

const setLastCellValue = (rowXml, value) => {
  const cells = getTableCells(rowXml);

  if (cells.length < 3) {
    return rowXml;
  }

  const lastCell = cells[cells.length - 1];

  const tcPrMatch = lastCell.match(
    /<w:tcPr\b[\s\S]*?<\/w:tcPr>/
  );

  const tcPr = tcPrMatch ? tcPrMatch[0] : "";

  const newParagraph = createValueParagraph(lastCell, value);

  const newCell = `<w:tc>${tcPr}${newParagraph}</w:tc>`;

  const cellIndex = cells.length - 1;
  let currentIndex = 0;

  return rowXml.replace(
    /<w:tc\b[\s\S]*?<\/w:tc>/g,
    (match) => {
      if (currentIndex === cellIndex) {
        currentIndex++;
        return newCell;
      }

      currentIndex++;
      return match;
    }
  );
};

/* -------------------------------------------------------------------------- */
/* PATCH TABLE 22B DOCUMENT XML                                                */
/* -------------------------------------------------------------------------- */

const patchTable22BDocumentXml = (
  documentXml,
  tableData,
  fields
) => {
  const rawData = getRawDataObject(tableData);
  const clauseFieldMap = createTable22BClauseFieldMap(fields);

  let populatedCount = 0;
  let matchedCount = 0;
  let skippedHeadingCount = 0;

  const rows = getTableRows(documentXml);

  console.log("[DOCX] T22B template rows:", rows.length);

  // Process from bottom to top to avoid changing earlier offsets.
  let patchedXml = documentXml;

  for (let i = rows.length - 1; i >= 0; i--) {
    const rowXml = rows[i];
    const rowInfo = getRowInfo(rowXml);

    if (!rowInfo) continue;

    const { clause, description, existingValue } = rowInfo;

    const field = clauseFieldMap.get(clause);

    if (!field) continue;

    matchedCount++;

    // Section heading rows already contain their description in the
    // value column. Do not overwrite them.
    if (
      existingValue &&
      normalizeText(existingValue) === normalizeText(description)
    ) {
      skippedHeadingCount++;
      continue;
    }

    const value = getValueForClause(
      clause,
      clauseFieldMap,
      rawData
    );

    if (!hasValue(value)) continue;

    const updatedRow = setLastCellValue(rowXml, value);

    if (updatedRow === rowXml) continue;

    const rowPosition = patchedXml.lastIndexOf(rowXml);

    if (rowPosition === -1) continue;

    patchedXml =
      patchedXml.slice(0, rowPosition) +
      updatedRow +
      patchedXml.slice(rowPosition + rowXml.length);

    populatedCount++;

    console.log(
      `[DOCX] T22B | Clause ${clause} | ${field.name} | ${value}`
    );
  }

  console.log("==================================================");
  console.log("[DOCX] T22B matched clauses:", matchedCount);
  console.log("[DOCX] T22B skipped section headings:", skippedHeadingCount);
  console.log("[DOCX] T22B populated rows:", populatedCount);
  console.log("==================================================");

  return patchedXml;
};

/* -------------------------------------------------------------------------- */
/* MAIN RENDER FUNCTION                                                       */
/* -------------------------------------------------------------------------- */

export const renderTable22BDocx = async ({
  templateBuffer,
  tableData,
  submissionId,
  fields = [],
}) => {
  if (!templateBuffer) {
    throw new Error("[DOCX] Table 22B template buffer is missing.");
  }

  if (!submissionId) {
    throw new Error("[DOCX] Submission ID is missing for Table 22B.");
  }

  console.log("==================================================");
  console.log("[DOCX] Rendering Table 22B");
  console.log("[DOCX] Submission ID:", submissionId);
  console.log("[DOCX] Field definitions received:", fields.length);
  console.log("==================================================");

  const zip = await JSZip.loadAsync(templateBuffer);

  const documentFile = zip.file("word/document.xml");

  if (!documentFile) {
    throw new Error(
      "[DOCX] word/document.xml not found in Table 22B template."
    );
  }

  const documentXml = await documentFile.async("string");

  const updatedXml = patchTable22BDocumentXml(
    documentXml,
    tableData,
    fields
  );

  zip.file("word/document.xml", updatedXml);

  return await zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: {
      level: 6,
    },
  });
};

export default renderTable22BDocx;
