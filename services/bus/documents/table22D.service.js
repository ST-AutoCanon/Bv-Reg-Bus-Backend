
import JSZip from "jszip";

/* -------------------------------------------------------------------------- */
/* XML HELPERS                                                                */
/* -------------------------------------------------------------------------- */

const escapeXml = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");

const decodeXml = (value) =>
  String(value ?? "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");

const stripXml = (xml) =>
  decodeXml(
    String(xml ?? "")
      .replace(/<w:tab\b[^>]*\/>/g, " ")
      .replace(/<w:br\b[^>]*\/>/g, " ")
      .replace(/<w:cr\b[^>]*\/>/g, " ")
      .replace(/<[^>]+>/g, "")
  )
    .replace(/\s+/g, " ")
    .trim();

const normalizeText = (value) =>
  String(value ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

const normalizeClause = (value) =>
  String(value ?? "")
    .replace(/\s+/g, "")
    .replace(/[^a-zA-Z0-9.]/g, "")
    .toUpperCase();

const getClauseNumbers = (value) => {
  const matches = String(value ?? "").match(/\d+(?:\.\d+)*/g);
  return matches ? matches.map(normalizeClause) : [];
};

/* -------------------------------------------------------------------------- */
/* DATA HELPERS                                                               */
/* -------------------------------------------------------------------------- */

const getRawDataObject = (tableData) => {
  if (!tableData || typeof tableData !== "object") return {};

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
  if (typeof value === "string") return value.trim() !== "";
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === "object") return Object.keys(value).length > 0;
  return true;
};

const formatValue = (value) => {
  if (value === null || value === undefined) return "";

  if (typeof value === "boolean") {
    return value ? "Yes" : "No";
  }

  if (Array.isArray(value)) {
    return value.map(formatValue).filter(Boolean).join(", ");
  }

  if (typeof value === "object") {
    if (value.value !== undefined) return formatValue(value.value);
    if (value.label !== undefined) return formatValue(value.label);

    return Object.entries(value)
      .filter(([, item]) => hasValue(item))
      .map(([key, item]) => `${key}: ${formatValue(item)}`)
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
/* FIELD MAPPING                                                              */
/* -------------------------------------------------------------------------- */

const normalizeField = (field) => {
  if (!field || !field.name || !field.clauseNumber) return null;

  const tables = Array.isArray(field.tables)
    ? field.tables
    : field.tables
      ? [field.tables]
      : [];

  return {
    ...field,
    name: String(field.name).trim(),
    clauseNumbers: getClauseNumbers(field.clauseNumber),
    tables: tables.map((item) => String(item).trim().toUpperCase()),
  };
};

const createTable22DClauseFieldMap = (fields = []) => {
  const selectedFields = fields
    .map(normalizeField)
    .filter(Boolean)
    .filter((field) =>
      field.tables.some((table) => /^T22D(?:-\d+)?$/i.test(table))
    );

  const map = new Map();

  console.log("==================================================");
  console.log("[DOCX] Document key: table22D");
  console.log("[DOCX] Field table name: T22D");
  console.log("[DOCX] Selected field count:", selectedFields.length);

  for (const field of selectedFields) {
    for (const clause of field.clauseNumbers) {
      if (map.has(clause)) {
        const existing = map.get(clause);

        if (existing.name !== field.name) {
          console.warn(
            `[DOCX] T22D duplicate clause ${clause}: ` +
            `${existing.name} / ${field.name}`
          );
        }

        continue;
      }

      map.set(clause, field);
    }
  }

  if (!selectedFields.length) {
    console.warn('[DOCX] No field definitions matched table "T22D".');
  }

  console.log(
    "[DOCX] T22D clause mappings:",
    [...map.entries()].map(([clause, field]) => ({
      clause,
      field: field.name,
    }))
  );
  console.log("==================================================");

  return map;
};

/* -------------------------------------------------------------------------- */
/* WORD TABLE HELPERS                                                         */
/* -------------------------------------------------------------------------- */

const getTableRows = (xml) =>
  xml.match(/<w:tr\b[\s\S]*?<\/w:tr>/g) || [];

const getTableCells = (rowXml) =>
  rowXml.match(/<w:tc\b[\s\S]*?<\/w:tc>/g) || [];

const getRowInfo = (rowXml) => {
  const cells = getTableCells(rowXml);

  if (cells.length < 3) return null;

  const clauseText = stripXml(cells[0]);
  const description = stripXml(cells[1]);
  const existingValue = stripXml(cells[cells.length - 1]);

  const clauses = getClauseNumbers(clauseText);

  if (!clauses.length) return null;

  return {
    clause: clauses[0],
    description,
    existingValue,
  };
};

/* -------------------------------------------------------------------------- */
/* VALUE CELL REPLACEMENT                                                     */
/* -------------------------------------------------------------------------- */

const createValueParagraph = (cellXml, value) => {
  const paragraphMatch = cellXml.match(
    /<w:p\b[\s\S]*?<\/w:p>/
  );

  const paragraph = paragraphMatch ? paragraphMatch[0] : "<w:p/>";

  const pPr = paragraph.match(
    /<w:pPr\b[\s\S]*?<\/w:pPr>/
  )?.[0] || "";

  const rPr = paragraph.match(
    /<w:rPr\b[\s\S]*?<\/w:rPr>/
  )?.[0] || "";

  const runs = String(value)
    .split(/\r?\n/)
    .map((line, index) => {
      const lineBreak = index ? "<w:r><w:br/></w:r>" : "";

      return (
        lineBreak +
        `<w:r>${rPr}<w:t xml:space="preserve">${escapeXml(line)}</w:t></w:r>`
      );
    })
    .join("");

  return `<w:p>${pPr}${runs}</w:p>`;
};

const setLastCellValue = (rowXml, value) => {
  const cells = getTableCells(rowXml);

  if (cells.length < 3) return rowXml;

  const lastCell = cells[cells.length - 1];

  const tcPr = lastCell.match(
    /<w:tcPr\b[\s\S]*?<\/w:tcPr>/
  )?.[0] || "";

  const newCell =
    `<w:tc>${tcPr}${createValueParagraph(lastCell, value)}</w:tc>`;

  let index = 0;

  return rowXml.replace(
    /<w:tc\b[\s\S]*?<\/w:tc>/g,
    () => {
      const current = index++;
      return current === cells.length - 1
        ? newCell
        : cells[current];
    }
  );
};

/* -------------------------------------------------------------------------- */
/* PATCH TABLE 22D                                                            */
/* -------------------------------------------------------------------------- */

const patchTable22DDocumentXml = (
  documentXml,
  tableData,
  fields
) => {
  const rawData = getRawDataObject(tableData);
  const clauseFieldMap = createTable22DClauseFieldMap(fields);

  const rows = getTableRows(documentXml);

  let matchedCount = 0;
  let populatedCount = 0;
  let skippedHeadingCount = 0;

  console.log("[DOCX] T22D template rows:", rows.length);

  let updatedXml = documentXml;

  for (let i = rows.length - 1; i >= 0; i--) {
    const rowXml = rows[i];
    const rowInfo = getRowInfo(rowXml);

    if (!rowInfo) continue;

    const { clause, description, existingValue } = rowInfo;
    const field = clauseFieldMap.get(clause);

    if (!field) continue;

    matchedCount++;

    // Preserve section heading rows already present in the template.
    if (
      existingValue &&
      normalizeText(existingValue) === normalizeText(description)
    ) {
      skippedHeadingCount++;
      continue;
    }

    const rawValue = findValueByFieldName(rawData, field.name);

    // Leave existing template values untouched when no submitted value exists.
    if (!hasValue(rawValue)) continue;

    const value = formatFieldValue(rawValue, field);
if (!value) continue;

    const updatedRow = setLastCellValue(rowXml, value);
    const position = updatedXml.lastIndexOf(rowXml);

    if (position === -1) continue;

    updatedXml =
      updatedXml.slice(0, position) +
      updatedRow +
      updatedXml.slice(position + rowXml.length);

    populatedCount++;

    console.log(
      `[DOCX] T22D | Clause ${clause} | ${field.name} | ${value}`
    );
  }

  console.log("==================================================");
  console.log("[DOCX] T22D matched clauses:", matchedCount);
  console.log("[DOCX] T22D skipped headings:", skippedHeadingCount);
  console.log("[DOCX] T22D populated rows:", populatedCount);
  console.log("==================================================");

  return updatedXml;
};

/* -------------------------------------------------------------------------- */
/* MAIN RENDER FUNCTION                                                       */
/* -------------------------------------------------------------------------- */

export const renderTable22DDocx = async ({
  templateBuffer,
  tableData,
  submissionId,
  fields = [],
}) => {
  if (!templateBuffer) {
    throw new Error("[DOCX] Table 22D template buffer is missing.");
  }

  if (!submissionId) {
    throw new Error("[DOCX] Submission ID is missing for Table 22D.");
  }

  console.log("[DOCX] Rendering Table 22D:", submissionId);
  console.log("[DOCX] Field definitions received:", fields.length);

  const zip = await JSZip.loadAsync(templateBuffer);
  const documentFile = zip.file("word/document.xml");

  if (!documentFile) {
    throw new Error("[DOCX] word/document.xml not found in Table 22D.");
  }

  const documentXml = await documentFile.async("string");

  const updatedXml = patchTable22DDocumentXml(
    documentXml,
    tableData,
    fields
  );

  zip.file("word/document.xml", updatedXml);

  return zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });
};

export default renderTable22DDocx;
