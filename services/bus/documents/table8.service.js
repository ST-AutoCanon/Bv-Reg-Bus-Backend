
import JSZip from "jszip";

/* -------------------------------------------------------------------------- */
/* CONFIGURATION                                                              */
/* -------------------------------------------------------------------------- */

const TABLE_PREFIX = "T8";

const COLUMN = {
  MANUFACTURER: 2,
  TAC_BIS: 3,
};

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
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, code) =>
      String.fromCodePoint(Number(code)),
    )
    .replace(/&#x([0-9a-f]+);/gi, (_, code) =>
      String.fromCodePoint(parseInt(code, 16)),
    );
};

const normalizeText = (value) => {
  return decodeXml(String(value ?? ""))
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
};

const stripXml = (xml) => {
  return decodeXml(
    String(xml ?? "")
      .replace(/<w:tab\b[^>]*\/?>/g, " ")
      .replace(/<w:br\b[^>]*\/?>/g, "\n")
      .replace(/<[^>]+>/g, ""),
  ).trim();
};

/* -------------------------------------------------------------------------- */
/* DOCX TABLE PARSING                                                         */
/* -------------------------------------------------------------------------- */

const getTables = (documentXml) => {
  return [...String(documentXml).matchAll(/<w:tbl\b[\s\S]*?<\/w:tbl>/g)];
};

const getRows = (tableXml) => {
  return [...String(tableXml).matchAll(/<w:tr\b[\s\S]*?<\/w:tr>/g)];
};

const getCells = (rowXml) => {
  return [...String(rowXml).matchAll(/<w:tc\b[\s\S]*?<\/w:tc>/g)];
};

const getCellText = (cellXml) => {
  return normalizeText(stripXml(cellXml));
};

/* -------------------------------------------------------------------------- */
/* TABLE DATA                                                                 */
/* -------------------------------------------------------------------------- */

const getRawDataObject = (tableData) => {
  if (
    tableData?.data &&
    typeof tableData.data === "object" &&
    !Array.isArray(tableData.data)
  ) {
    return tableData.data;
  }

  return {};
};

/* -------------------------------------------------------------------------- */
/* VALUE HELPERS                                                              */
/* -------------------------------------------------------------------------- */

const hasValue = (value) => {
  if (value === undefined || value === null) {
    return false;
  }

  if (typeof value === "string") {
    return value.trim() !== "";
  }

  if (Array.isArray(value)) {
    return value.length > 0;
  }

  return true;
};

const formatValue = (value) => {
  if (value === undefined || value === null) {
    return "";
  }

  if (typeof value === "boolean") {
    return value ? "Yes" : "No";
  }

  if (Array.isArray(value)) {
    return value.map(formatValue).filter(Boolean).join(", ");
  }

  if (typeof value === "object") {
    return Object.entries(value)
      .map(([key, item]) => {
        const formatted = formatValue(item);
        return formatted ? `${key}: ${formatted}` : "";
      })
      .filter(Boolean)
      .join(", ");
  }

  return String(value);
};

/* -------------------------------------------------------------------------- */
/* FIND FIELD VALUE                                                           */
/* -------------------------------------------------------------------------- */

const findValueByFieldName = (object, fieldName) => {
  if (
    object === null ||
    object === undefined ||
    !fieldName ||
    typeof object !== "object"
  ) {
    return undefined;
  }

  const target = String(fieldName).trim().toLowerCase();

  if (Array.isArray(object)) {
    for (const item of object) {
      const found = findValueByFieldName(item, fieldName);

      if (found !== undefined) {
        return found;
      }
    }

    return undefined;
  }

  // Direct or case-insensitive key lookup.
  // Search matching field names, but do not return metadata objects.
for (const [key, value] of Object.entries(object)) {
  if (String(key).trim().toLowerCase() === target) {
    if (
      value === null ||
      value === undefined ||
      typeof value !== "object"
    ) {
      return value;
    }

    if (Array.isArray(value)) {
      return value;
    }
  }
}
  // Recursive lookup.
  for (const value of Object.values(object)) {
    const found = findValueByFieldName(value, fieldName);

    if (found !== undefined) {
      return found;
    }
  }

  return undefined;
};

const getFieldValue = (data, field) => {
  if (!field?.name) {
    return undefined;
  }

  // If a subcategory is specified, search only inside that subcategory.
  if (field.subCategoryId) {
    const categoryData = data?.[field.subCategoryId];

    if (!categoryData) {
      return undefined;
    }

    return findValueByFieldName(categoryData, field.name);
  }

  // Global fallback only when no subcategory is specified.
  return findValueByFieldName(data, field.name);
};

/* -------------------------------------------------------------------------- */
/* FIELD DEFINITIONS                                                          */
/* -------------------------------------------------------------------------- */

const getTable8Identifier = (value) => {
  const identifier = String(value ?? "").trim().toUpperCase();

  if (!identifier.startsWith(`${TABLE_PREFIX}-`)) {
    return "";
  }

  return identifier;
};

const getTable8Fields = (fields = []) => {
  if (!Array.isArray(fields)) {
    return [];
  }

  return fields.filter((field) => {
    if (!field || !field.name || !Array.isArray(field.tables)) {
      return false;
    }

    return field.tables.some((table) =>
      getTable8Identifier(table),
    );
  });
};

/* -------------------------------------------------------------------------- */
/* BUILD TABLE 8 FIELD MAP                                                    */
/* -------------------------------------------------------------------------- */

/**
 * The template's first row is the header.
 *
 * T8-1 -> template row 1 (Tyres)
 * T8-2 -> template row 2 (Front)
 * T8-3 -> template row 3 (Rear)
 * T8-4 -> template row 4 (Spare wheel)
 * T8-59 -> template row 59 (Wheel Rims)
 *
 * The template row indexes are zero-based.
 */

const createTable8FieldMap = (fields = []) => {
  const map = new Map();

  for (const field of getTable8Fields(fields)) {
    for (const table of field.tables) {
      const identifier = getTable8Identifier(table);

      if (!identifier) {
        continue;
      }

      if (!map.has(identifier)) {
        map.set(identifier, []);
      }

      const existing = map.get(identifier);

      if (!existing.some((item) => item.name === field.name)) {
        existing.push(field);
      }
    }
  }

  console.log(
    "[DOCX] T8 field mappings:",
    Array.from(map.entries()).map(([table, mappedFields]) => ({
      table,
      fields: mappedFields.map((field) => field.name),
    })),
  );

  return map;
};

/* -------------------------------------------------------------------------- */
/* FIELD VALUE WITH PREFIX                                                    */
/* -------------------------------------------------------------------------- */

const getFormattedFieldValue = (data, field) => {
  const value = getFieldValue(data, field);

  if (!hasValue(value)) {
    return "";
  }

  const formatted = formatValue(value);

  if (!formatted) {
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

  return `${prefixText}${formatted}${suffixText}`;
};

/* -------------------------------------------------------------------------- */
/* WHEEL RIM FIELD LABELS                                                     */
/* -------------------------------------------------------------------------- */

const getWheelRimPosition = (fieldName) => {
  const name = String(fieldName ?? "").toLowerCase();

  if (name.includes("front")) {
    return "Front";
  }

  if (name.includes("rear")) {
    return "Rear";
  }

  if (name.includes("spare")) {
    return "Spare";
  }

  return "";
};

const formatWheelRimLines = ({
  fields,
  data,
  columnType,
}) => {
  const lines = [];

  for (const field of fields) {
    const name = String(field.name ?? "").toLowerCase();

    const isManufacturerField = name.endsWith("make");
    const isBisField = name.endsWith("bislicense");

    if (columnType === "manufacturer" && !isManufacturerField) {
      continue;
    }

    if (columnType === "identification" && !isBisField) {
      continue;
    }

    const value = getFormattedFieldValue(data, field);

    if (!value) {
      continue;
    }

    const position = getWheelRimPosition(field.name);
    const label = position ? `${position}: ` : "";

    lines.push(`${label}${value}`);
  }

  return lines;
};

/* -------------------------------------------------------------------------- */
/* GET VALUES FOR A TABLE 8 ROW                                               */
/* -------------------------------------------------------------------------- */

const getRowValues = ({
  tableIdentifier,
  fieldMap,
  data,
}) => {
  const fields = fieldMap.get(tableIdentifier) || [];

  if (!fields.length) {
    return null;
  }

  // Special handling for Wheel Rims.
  // All six wheel-rim fields use T8-59.
  if (tableIdentifier === "T8-59") {
    return {
      manufacturer: formatWheelRimLines({
        fields,
        data,
        columnType: "manufacturer",
      }),
      identification: formatWheelRimLines({
        fields,
        data,
        columnType: "identification",
      }),
    };
  }

  // Tyre rows: Make goes into manufacturer column.
  // Identification goes into TAC / BIS column.
  const manufacturer = [];
  const identification = [];

  for (const field of fields) {
    const name = String(field.name ?? "").toLowerCase();
    const value = getFormattedFieldValue(data, field);

    if (!value) {
      continue;
    }

    if (name === "tyremake") {
      manufacturer.push(value);
    } else if (name === "tyreidentification") {
      identification.push(value);
    }
  }

  return {
    manufacturer,
    identification,
  };
};

/* -------------------------------------------------------------------------- */
/* CREATE FORMATTED WORD PARAGRAPHS                                           */
/* -------------------------------------------------------------------------- */

const createParagraphs = (existingParagraph, values) => {
  const pPrMatch = existingParagraph?.match(
    /<w:pPr\b[\s\S]*?<\/w:pPr>/,
  );

  const pPr = pPrMatch?.[0] || "";

  const runMatch = existingParagraph?.match(
    /<w:r\b[\s\S]*?<\/w:r>/,
  );

  let rPr = "";

  if (runMatch) {
    const rPrMatch = runMatch[0].match(
      /<w:rPr\b[\s\S]*?<\/w:rPr>/,
    );

    rPr = rPrMatch?.[0] || "";
  }

  const paragraphs = values.map((value) => {
    return `
      <w:p>
        ${pPr}
        <w:r>
          ${rPr}
          <w:t xml:space="preserve">${escapeXml(value)}</w:t>
        </w:r>
      </w:p>
    `.replace(/>\s+</g, "><");
  });

  // Word cells should contain at least one paragraph.
  if (!paragraphs.length) {
    return `
      <w:p>
        ${pPr}
      </w:p>
    `.replace(/>\s+</g, "><");
  }

  return paragraphs.join("");
};

/* -------------------------------------------------------------------------- */
/* UPDATE CELL VALUE                                                          */
/* -------------------------------------------------------------------------- */

const setCellValues = (cellXml, values) => {
  const openingTagMatch = cellXml.match(/^<w:tc\b[^>]*>/);

  if (!openingTagMatch) {
    return cellXml;
  }

  const openingTag = openingTagMatch[0];

  const tcPrMatch = cellXml.match(
    /<w:tcPr\b[\s\S]*?<\/w:tcPr>/,
  );

  const tcPr = tcPrMatch?.[0] || "";

  const paragraphMatch = cellXml.match(
    /<w:p\b[\s\S]*?<\/w:p>/,
  );

  const existingParagraph = paragraphMatch?.[0] || "";

  const newParagraphs = createParagraphs(
    existingParagraph,
    values,
  );

  return `${openingTag}${tcPr}${newParagraphs}</w:tc>`;
};

/* -------------------------------------------------------------------------- */
/* UPDATE SPECIFIC CELL IN ROW                                                */
/* -------------------------------------------------------------------------- */

const setRowCellValues = (rowXml, cellIndex, values) => {
  const cells = getCells(rowXml);

  if (!cells[cellIndex]) {
    console.warn(
      `[DOCX] T8 | Cell index ${cellIndex} not found.`,
    );

    return rowXml;
  }

  const cellXml = cells[cellIndex][0];

  const updatedCell = setCellValues(cellXml, values);

  const cellPosition = rowXml.indexOf(cellXml);

  if (cellPosition === -1) {
    return rowXml;
  }

  return (
    rowXml.slice(0, cellPosition) +
    updatedCell +
    rowXml.slice(cellPosition + cellXml.length)
  );
};

/* -------------------------------------------------------------------------- */
/* PATCH TABLE 8 XML                                                          */
/* -------------------------------------------------------------------------- */

const patchTable8DocumentXml = ({
  documentXml,
  tableData,
  fields,
}) => {
  const tables = getTables(documentXml);

  if (!tables.length) {
    throw new Error("T8 template does not contain a Word table.");
  }

  // The first table is the main Table 8 table.
  const mainTable = tables[0][0];
  const mainTablePosition = tables[0].index;

  const rows = getRows(mainTable);

  if (rows.length < 60) {
    throw new Error(
      `Invalid T8 template. Expected at least 60 rows, found ${rows.length}.`,
    );
  }

  const data = getRawDataObject(tableData);
  const fieldMap = createTable8FieldMap(fields);

  let updatedTable = mainTable;
  let updatedRows = 0;

  // Only process rows that have corresponding T8 identifiers.
  for (const [tableIdentifier] of fieldMap.entries()) {
    const match = tableIdentifier.match(/^T8-(\d+)$/);

    if (!match) {
      continue;
    }

    const rowIndex = Number(match[1]);

    if (!Number.isInteger(rowIndex) || rowIndex <= 0) {
      continue;
    }

    const rowMatch = rows[rowIndex];

    if (!rowMatch) {
      console.warn(
        `[DOCX] T8 | Template row ${rowIndex} not found for ${tableIdentifier}.`,
      );

      continue;
    }

    const rowXml = rowMatch[0];
    const cells = getCells(rowXml);

    if (cells.length < 6) {
      console.warn(
        `[DOCX] T8 | ${tableIdentifier} has ${cells.length} cells. Expected 6.`,
      );

      continue;
    }

    const values = getRowValues({
      tableIdentifier,
      fieldMap,
      data,
    });

    if (!values) {
      continue;
    }

    const manufacturerValues = values.manufacturer || [];
    const identificationValues = values.identification || [];

    if (
      !manufacturerValues.length &&
      !identificationValues.length
    ) {
      continue;
    }

    let updatedRow = rowXml;

// Always update both mapped cells.
// Empty arrays will clear existing template content.
updatedRow = setRowCellValues(
  updatedRow,
  COLUMN.MANUFACTURER,
  manufacturerValues
);

updatedRow = setRowCellValues(
  updatedRow,
  COLUMN.TAC_BIS,
  identificationValues
);

if (updatedRow === rowXml) {
  continue;
}

    const rowPosition = updatedTable.indexOf(rowXml);

    if (rowPosition === -1) {
      continue;
    }

    updatedTable =
      updatedTable.slice(0, rowPosition) +
      updatedRow +
      updatedTable.slice(rowPosition + rowXml.length);

    updatedRows++;

    console.log(
      `[DOCX] T8 | ${tableIdentifier} | ` +
        `Manufacturer: ${manufacturerValues.join(" | ")} | ` +
        `Identification: ${identificationValues.join(" | ")}`,
    );
  }

  console.log(`[DOCX] T8 | Total rows populated: ${updatedRows}`);

  return (
    documentXml.slice(0, mainTablePosition) +
    updatedTable +
    documentXml.slice(mainTablePosition + mainTable.length)
  );
};

/* -------------------------------------------------------------------------- */
/* RENDER TABLE 8 DOCX                                                        */
/* -------------------------------------------------------------------------- */

export const renderTable8Docx = async ({
  templateBuffer,
  tableData,
  submissionId,
  fields = [],
}) => {
  if (!templateBuffer) {
    throw new Error("T8 DOCX template is missing.");
  }

  if (!tableData) {
    throw new Error("No T8 data found for this submission.");
  }

  if (!submissionId) {
    throw new Error("Submission ID is required.");
  }

  if (!Array.isArray(fields)) {
    throw new Error("T8 field definitions must be an array.");
  }

  // Validate submission ownership when submissionId exists.
  if (
    tableData.submissionId &&
    String(tableData.submissionId) !== String(submissionId)
  ) {
    throw new Error(
      `T8 data does not belong to submission ${submissionId}.`,
    );
  }

  const zip = await JSZip.loadAsync(templateBuffer);

  const documentFile = zip.file("word/document.xml");

  if (!documentFile) {
    throw new Error(
      "Invalid T8 DOCX template: word/document.xml not found.",
    );
  }

  const documentXml = await documentFile.async("string");

  const updatedDocumentXml = patchTable8DocumentXml({
    documentXml,
    tableData,
    fields,
  });

  // Replace only document.xml. All other DOCX files remain unchanged.
  zip.file("word/document.xml", updatedDocumentXml);

  return zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: {
      level: 6,
    },
  });
};
