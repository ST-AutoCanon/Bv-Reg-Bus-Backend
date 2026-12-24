// import JSZip from "jszip";

// const TABLE_PREFIX = "T11";
// const DEBUG = true;

// /* -------------------------------------------------------------------------- */
// /* XML HELPERS                                                                */
// /* -------------------------------------------------------------------------- */

// function decodeXml(value = "") {
//   return String(value)
//     .replace(/&amp;/g, "&")
//     .replace(/&lt;/g, "<")
//     .replace(/&gt;/g, ">")
//     .replace(/&quot;/g, '"')
//     .replace(/&apos;/g, "'")
//     .replace(/&#39;/g, "'")
//     .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
//     .replace(/&#x([0-9a-f]+);/gi, (_, n) =>
//       String.fromCodePoint(parseInt(n, 16)),
//     );
// }

// function escapeXml(value = "") {
//   return String(value)
//     .replace(/&/g, "&amp;")
//     .replace(/</g, "&lt;")
//     .replace(/>/g, "&gt;")
//     .replace(/"/g, "&quot;")
//     .replace(/'/g, "&apos;");
// }

// function normalizeLabel(value = "") {
//   return decodeXml(String(value))
//     .normalize("NFKD")
//     .replace(/[\u0300-\u036f]/g, "")
//     .toLowerCase()
//     .replace(/&/g, " and ")
//     .replace(/\b(vehicle identification number|vin)\b/g, " chassis number ")
//     .replace(/[^a-z0-9]+/g, " ")
//     .replace(/\s+/g, " ")
//     .trim();
// }

// function simplifyLabel(value = "") {
//   return normalizeLabel(value)
//     .replace(/\b(the|of|and|a|an|for|in|on)\b/g, " ")
//     .replace(/\s+/g, " ")
//     .trim();
// }

// function getCellText(cellXml = "") {
//   const text = cellXml
//     .replace(/<w:tab\b[^>]*\/?>/g, " ")
//     .replace(/<w:br\b[^>]*\/?>/g, " ")
//     .replace(/<w:cr\b[^>]*\/?>/g, " ")
//     .replace(/<[^>]+>/g, "");

//   return decodeXml(text).replace(/\s+/g, " ").trim();
// }

// /* -------------------------------------------------------------------------- */
// /* VALUE HELPERS                                                              */
// /* -------------------------------------------------------------------------- */

// function hasValue(value) {
//   if (value === undefined || value === null) return false;

//   if (typeof value === "string") {
//     return value.trim() !== "";
//   }

//   if (Array.isArray(value)) {
//     return value.some(hasValue);
//   }

//   return true;
// }

// function formatValue(value) {
//   if (Array.isArray(value)) {
//     return value.map(formatValue).filter(Boolean).join(", ");
//   }

//   if (value && typeof value === "object") {
//     for (const key of [
//       "value",
//       "answer",
//       "text",
//       "displayValue",
//       "selectedValue",
//     ]) {
//       if (Object.prototype.hasOwnProperty.call(value, key)) {
//         return formatValue(value[key]);
//       }
//     }

//     return "";
//   }

//   if (typeof value === "boolean") {
//     return value ? "Yes" : "No";
//   }

//   return String(value ?? "");
// }

// function formatFieldValue(value, field = {}) {
//   const formattedValue = formatValue(value);

//   if (!formattedValue) {
//     return "";
//   }

//   const prefix = String(field.prefix ?? "");
//   const suffix = String(field.suffix ?? "");

//   const prefixText = prefix
//     ? `${prefix}${/\s$/.test(prefix) ? "" : " "}`
//     : "";

//   const suffixText = suffix
//     ? `${/^\s/.test(suffix) ? "" : " "}${suffix}`
//     : "";

//   return `${prefixText}${formattedValue}${suffixText}`;
// }

// /* -------------------------------------------------------------------------- */
// /* FIND SUBMISSION VALUE                                                      */
// /* -------------------------------------------------------------------------- */

// function findValueByFieldName(data, fieldName, depth = 0) {
//   if (
//     data === null ||
//     data === undefined ||
//     depth > 30 ||
//     typeof data !== "object"
//   ) {
//     return undefined;
//   }

//   const target = String(fieldName).trim().toLowerCase();

//   if (Array.isArray(data)) {
//     for (const item of data) {
//       const found = findValueByFieldName(item, fieldName, depth + 1);

//       if (hasValue(found)) return found;
//     }

//     return undefined;
//   }

//   // First check for an exact field-name match.
//   const key = Object.keys(data).find(
//     (item) => item.trim().toLowerCase() === target,
//   );

//   if (key !== undefined) {
//     const matchedValue = data[key];

//     // Accept primitive values.
//     if (
//       matchedValue === null ||
//       matchedValue === undefined ||
//       typeof matchedValue !== "object"
//     ) {
//       return matchedValue;
//     }

//     // Accept actual wrapped field values.
//     if (Array.isArray(matchedValue)) {
//       return matchedValue;
//     }

//     for (const wrapperKey of [
//       "value",
//       "answer",
//       "text",
//       "displayValue",
//       "selectedValue",
//     ]) {
//       if (Object.prototype.hasOwnProperty.call(matchedValue, wrapperKey)) {
//         return matchedValue[wrapperKey];
//       }
//     }

//     // Do not return metadata objects such as tableId/clauseNumber.
//     return undefined;
//   }

//   // Search nested sections.
//   for (const [nestedKey, nestedValue] of Object.entries(data)) {
//     if (
//       nestedValue &&
//       typeof nestedValue === "object" &&
//       !["tableId", "clauseNumber"].includes(nestedKey)
//     ) {
//       const found = findValueByFieldName(
//         nestedValue,
//         fieldName,
//         depth + 1,
//       );

//       if (hasValue(found)) return found;
//     }
//   }

//   return undefined;
// }

// function getFieldValue(field, tableData) {
//   if (!field?.name) return undefined;

//   const data = tableData?.data ?? tableData;

//   return findValueByFieldName(data, field.name);
// }

// /* -------------------------------------------------------------------------- */
// /* FILTER TABLE 11 FIELDS                                                     */
// /* -------------------------------------------------------------------------- */

// function isTable11Field(field) {
//   if (!Array.isArray(field?.tables)) return false;

//   return field.tables.some((table) => {
//     const normalized = String(table)
//       .toUpperCase()
//       .replace(/[\s_-]/g, "");

//     return normalized === TABLE_PREFIX || normalized.startsWith(TABLE_PREFIX);
//   });
// }

// /* -------------------------------------------------------------------------- */
// /* LABEL ALIASES                                                              */
// /* -------------------------------------------------------------------------- */

// const LABEL_ALIASES = {
//   // Manufacturer name and address
//   "name and address of the vehicle manufacturer": [
//     "name address of the vehicle manufacturer",
//     "name and address of the manufacturer",
//     "name address of the manufacturer",
//     "manufacturer name and address",
//     "nameaddressmanufacture",
//   ],

//   // Basic model
//   "name of the basic model": [
//     "basic model",
//     "basic model name",
//     "name basic model",
//   ],

//   // Variants
//   "name of variants if any": [
//     "name of variants",
//     "variants",
//     "variant name",
//     "variant names",
//   ],

//   // Chassis number embossing location
//   "place of embossing or etching the chassis number chassis number supporting details by drawing or pictures may be provided if necessary":
//     [
//       "place of embossing or etching the chassis number",
//       "place of embossing",
//       "chassis number embossing location",
//       "location of chassis number",
//       "place of chassis number embossing",
//     ],

//   // PIN verification plate
//   "place of pin verification plate supporting details by drawing or pictures may be provided if necessary":
//     [
//       "place of pin verification plate",
//       "pin verification plate location",
//       "location of pin verification plate",
//       "place of pin plate",
//     ],

//   // Local information / importer plate
//   "place of local information importer plate if machine imported supporting details by drawing or pictures may be provided if necessary":
//     [
//       "place of local information importer plate",
//       "place of importer plate",
//       "local information plate location",
//       "importer plate location",
//       "local information importer plate",
//     ],

//   // Month code position
//   "position of the code for month of production in the chassis number": [
//     "position of month code in chassis number",
//     "month code position",
//     "position of code for month of production",
//     "month production code position",
//   ],

//   // Year code position
//   "position of the code for year of production in the chassis number": [
//     "position of year code in chassis number",
//     "year code position",
//     "position of code for year of production",
//     "year production code position",
//   ],

//   // Chassis number height
//   "height of the chassis number chassis number": [
//     "height of chassis number",
//     "chassis number height",
//     "height of vin",
//   ],

//   // Engine / motor number example
//   "example of engine motor no": [
//     "example of engine number",
//     "example of motor number",
//     "engine motor number example",
//     "example engine motor number",
//   ],

//   // Chassis number example
//   "example of chassis no chassis number with month and year of manufacture": [
//     "example of chassis number with month and year of manufacture",
//     "example of chassis number with month year of manufacture",
//     "chassis number example",
//   ],
// };

// /* -------------------------------------------------------------------------- */
// /* GET FIELD LABELS                                                           */
// /* -------------------------------------------------------------------------- */

// function getFieldLabels(field) {
//   const labels = [field?.label, field?.name]
//     .filter(Boolean)
//     .map(normalizeLabel);

//   const simplifiedLabels = labels.map(simplifyLabel);

//   for (const [canonical, aliases] of Object.entries(LABEL_ALIASES)) {
//     const all = [canonical, ...aliases].map(normalizeLabel);
//     const simplifiedAliases = all.map(simplifyLabel);

//     const matched =
//       labels.some((label) => all.includes(label)) ||
//       simplifiedLabels.some((label) => simplifiedAliases.includes(label));

//     if (matched) {
//       labels.push(...all);
//     }
//   }

//   return [...new Set(labels.filter(Boolean))];
// }

// function getTemplateLabelVariants(templateLabel) {
//   const normalized = normalizeLabel(templateLabel);

//   const variants = [normalized, simplifyLabel(normalized)];

//   for (const [canonical, aliases] of Object.entries(LABEL_ALIASES)) {
//     const all = [canonical, ...aliases].map(normalizeLabel);
//     const simplifiedAliases = all.map(simplifyLabel);

//     if (
//       all.includes(normalized) ||
//       simplifiedAliases.includes(simplifyLabel(normalized))
//     ) {
//       variants.push(...all);
//       variants.push(...simplifiedAliases);
//     }
//   }

//   // Remove explanatory text from long template labels.
//   const shortened = normalized
//     .replace(
//       /\bsupporting details by drawing or pictures may be provided if necessary\b/g,
//       "",
//     )
//     .replace(/\s+/g, " ")
//     .trim()
//     .replace(/\s+(if any|if machine imported)$/g, "")
//     .trim();

//   variants.push(shortened);
//   variants.push(simplifyLabel(shortened));

//   return [...new Set(variants.filter(Boolean))];
// }

// /* -------------------------------------------------------------------------- */
// /* MATCH TEMPLATE LABEL WITH FIELD LABEL                                      */
// /* -------------------------------------------------------------------------- */

// function findMatchingField(templateLabel, fields) {
//   const templateVariants = getTemplateLabelVariants(templateLabel);
//   const simplifiedTemplateVariants = templateVariants.map(simplifyLabel);

//   // 1. Exact matching
//   for (const field of fields) {
//     const fieldLabels = getFieldLabels(field);
//     const simplifiedFieldLabels = fieldLabels.map(simplifyLabel);

//     const matched = fieldLabels.some((label) =>
//       templateVariants.includes(label),
//     );

//     const simplifiedMatched = simplifiedFieldLabels.some((label) =>
//       simplifiedTemplateVariants.includes(label),
//     );

//     if (matched || simplifiedMatched) {
//       return field;
//     }
//   }

//   // 2. Partial matching
//   for (const field of fields) {
//     const fieldLabels = getFieldLabels(field);

//     const matched = fieldLabels.some((fieldLabel) => {
//       const normalizedField = simplifyLabel(fieldLabel);

//       if (normalizedField.length < 10) return false;

//       return simplifiedTemplateVariants.some((template) => {
//         if (template.length < 10) return false;

//         return (
//           template.includes(normalizedField) ||
//           normalizedField.includes(template)
//         );
//       });
//     });

//     if (matched) return field;
//   }

//   return undefined;
// }

// /* -------------------------------------------------------------------------- */
// /* DOCX ROW / CELL HELPERS                                                    */
// /* -------------------------------------------------------------------------- */

// function getRows(xml) {
//   return [...xml.matchAll(/<w:tr\b[\s\S]*?<\/w:tr>/g)];
// }

// function getCells(rowXml) {
//   return [...rowXml.matchAll(/<w:tc\b[\s\S]*?<\/w:tc>/g)].map(
//     (match) => match[0],
//   );
// }

// /* -------------------------------------------------------------------------- */
// /* REPLACE CELL VALUE                                                         */
// /* -------------------------------------------------------------------------- */

// function replaceCellText(cellXml, value) {
//   const paragraphMatch = cellXml.match(/<w:p\b[\s\S]*?<\/w:p>/);

//   if (!paragraphMatch) {
//     return cellXml;
//   }

//   const paragraph = paragraphMatch[0];

//   const pPr = paragraph.match(/<w:pPr\b[\s\S]*?<\/w:pPr>/)?.[0] ?? "";

//   const firstRun = paragraph.match(/<w:r\b[\s\S]*?<\/w:r>/)?.[0] ?? "";

//   const rPr = firstRun.match(/<w:rPr\b[\s\S]*?<\/w:rPr>/)?.[0] ?? "";

// const text = escapeXml(String(value ?? ""));
//   const replacement =
//     `<w:p>${pPr}` +
//     `<w:r>${rPr}` +
//     `<w:t xml:space="preserve">${text}</w:t>` +
//     `</w:r></w:p>`;

//   return cellXml.replace(/<w:p\b[\s\S]*?<\/w:p>/, replacement);
// }

// function replaceCellAt(rowXml, cellIndex, value) {
//   const cells = getCells(rowXml);
//   const target = cells[cellIndex];

//   if (!target) return rowXml;

//   const updated = replaceCellText(target, value);
//   const index = rowXml.indexOf(target);

//   if (index < 0) return rowXml;

//   return rowXml.slice(0, index) + updated + rowXml.slice(index + target.length);
// }

// /* -------------------------------------------------------------------------- */
// /* NORMAL LABEL ROWS                                                          */
// /* -------------------------------------------------------------------------- */

// function getFirstLabelCellIndex(cells) {
//   for (let i = 0; i < cells.length; i++) {
//     if (getCellText(cells[i])) {
//       return i;
//     }
//   }

//   return -1;
// }

// function updateLabelledRow(rowXml, fields, tableData) {
//   const cells = getCells(rowXml);

//   if (cells.length < 2) return rowXml;

//   const labelIndex = getFirstLabelCellIndex(cells);

//   if (labelIndex < 0) return rowXml;

//   const templateLabel = getCellText(cells[labelIndex]);

//   const field = findMatchingField(templateLabel, fields);

//   if (!field) {
//     if (DEBUG && templateLabel) {
//       console.log("[DOCX][T11][NO FIELD MATCH]", {
//         templateLabel,
//         normalizedLabel: normalizeLabel(templateLabel),
//         availableFields: fields.map((item) => ({
//           name: item.name,
//           label: item.label,
//           tables: item.tables,
//         })),
//       });
//     }

//     return rowXml;
//   }

//   const value = getFieldValue(field, tableData);

//   if (!hasValue(value)) {
//     if (DEBUG) {
//       console.log("[DOCX][T11][FIELD VALUE EMPTY]", {
//         templateLabel,
//         fieldName: field.name,
//         fieldLabel: field.label,
//       });
//     }

//     return rowXml;
//   }

//   const valueCellIndex = labelIndex + 1;

//   if (!cells[valueCellIndex]) {
//     if (DEBUG) {
//       console.log("[DOCX][T11][VALUE CELL NOT FOUND]", {
//         templateLabel,
//         fieldName: field.name,
//         cellCount: cells.length,
//       });
//     }

//     return rowXml;
//   }

//   if (DEBUG) {
//     console.log("[DOCX][T11][LABEL MATCH]", {
//       templateLabel,
//       fieldName: field.name,
//       fieldLabel: field.label,
//       value: formatValue(value),
//     });
//   }

// const formattedValue = formatFieldValue(value, field);

// return replaceCellAt(rowXml, valueCellIndex, formattedValue);}

// /* -------------------------------------------------------------------------- */
// /* MONTH CODE ROWS                                                            */
// /* -------------------------------------------------------------------------- */

// const MONTHS = [
//   "January",
//   "February",
//   "March",
//   "April",
//   "May",
//   "June",
//   "July",
//   "August",
//   "September",
//   "October",
//   "November",
//   "December",
// ];

// function findMonthField(month, fields) {
//   const candidates = [
//     month,
//     `${month} code`,
//     `code for ${month}`,
//     `${month} month code`,
//     `month code ${month}`,
//   ].map(normalizeLabel);

//   return fields.find((field) =>
//     getFieldLabels(field).some((label) => candidates.includes(label)),
//   );
// }

// function updateMonthRow(rowXml, fields, tableData) {
//   const cells = getCells(rowXml);

//   if (cells.length < 4) return rowXml;

//   const monthLabel = getCellText(cells[0]);

//   const month = MONTHS.find(
//     (item) => normalizeLabel(item) === normalizeLabel(monthLabel),
//   );

//   if (!month) return rowXml;

//   const field = findMonthField(month, fields);

//   if (!field) {
//     if (DEBUG) {
//       console.log("[DOCX][T11][MONTH FIELD NOT FOUND]", {
//         month,
//       });
//     }

//     return rowXml;
//   }

//   const value = getFieldValue(field, tableData);

//   if (!hasValue(value)) {
//     if (DEBUG) {
//       console.log("[DOCX][T11][MONTH VALUE EMPTY]", {
//         month,
//         fieldName: field.name,
//       });
//     }

//     return rowXml;
//   }

//   if (DEBUG) {
//     console.log("[DOCX][T11][MONTH CODE MATCH]", {
//       month,
//       fieldName: field.name,
//       fieldLabel: field.label,
//       value: formatValue(value),
//     });
//   }

//   // Columns: Month | Month Code | Year | Year Code
// const formattedValue = formatFieldValue(value, field);

// return replaceCellAt(rowXml, 1, formattedValue);}

// /* -------------------------------------------------------------------------- */
// /* PATCH DOCUMENT XML                                                         */
// /* -------------------------------------------------------------------------- */

// function patchDocumentXml(documentXml, fields, tableData) {
//   const eligibleFields = fields.filter(isTable11Field);

//   let updatedRows = 0;

//   const updatedXml = documentXml.replace(
//     /<w:tr\b[\s\S]*?<\/w:tr>/g,
//     (rowXml) => {
//       const before = rowXml;

//       let after = updateMonthRow(rowXml, eligibleFields, tableData);

//       if (after === before) {
//         after = updateLabelledRow(rowXml, eligibleFields, tableData);
//       }

//       if (after !== before) {
//         updatedRows++;
//       }

//       return after;
//     },
//   );

//   console.log("[DOCX][T11][SUMMARY]", {
//     totalFields: fields.length,
//     table11Fields: eligibleFields.length,
//     updatedRows,
//   });

//   return updatedXml;
// }

// /* -------------------------------------------------------------------------- */
// /* MAIN RENDER FUNCTION                                                       */
// /* -------------------------------------------------------------------------- */

// export async function renderTable11Docx({
//   templateBuffer,
//   tableData,
//   submissionId,
//   fields = [],
// }) {
//   if (!templateBuffer) {
//     throw new Error("Table 11 templateBuffer is required");
//   }

//   if (!tableData) {
//     throw new Error("Table 11 tableData is required");
//   }

//   if (!Array.isArray(fields)) {
//     throw new Error("Table 11 fields must be an array");
//   }

//   if (DEBUG) {
//     console.log("[DOCX][T11][START]", {
//       submissionId,
//       totalFields: fields.length,
//       table11Fields: fields.filter(isTable11Field).length,
//       hasTableData: Boolean(tableData),
//     });
//   }

//   const zip = await JSZip.loadAsync(templateBuffer);

//   const documentFile = zip.file("word/document.xml");

//   if (!documentFile) {
//     throw new Error("Invalid DOCX: word/document.xml not found");
//   }

//   const documentXml = await documentFile.async("string");

//   const updatedXml = patchDocumentXml(documentXml, fields, tableData);

//   zip.file("word/document.xml", updatedXml);

//   return zip.generateAsync({
//     type: "nodebuffer",
//     compression: "DEFLATE",
//     compressionOptions: {
//       level: 6,
//     },
//   });
// }

// export default renderTable11Docx;



import JSZip from "jszip";

const DEBUG = true;
const SECTION_KEY = "production-month-year";

const MONTHS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];

const YEAR_CODE_FIELDS = [
  "firstYearCode",
  "secondYearCode",
  "thirdYearCode",
  "fourthYearCode",
  "fifthYearCode",
  "sixthYearCode",
  "seventhYearCode",
  "eighthYearCode",
  "ninthYearCode",
  "tenthYearCode",
  "eleventhYearCode",
  "twelfthYearCode",
  "thirteenthYearCode",
  "fourteenthYearCode",
  "fifteenthYearCode",
  "sixteenthYearCode",
  "seventeenthYearCode",
  "eighteenthYearCode",
  "nineteenthYearCode",
  "twentiethYearCode",
  "twentyFirstYearCode",
  "twentySecondYearCode",
  "twentyThirdYearCode",
  "twentyFourthYearCode",
  "twentyFifthYearCode",
  "twentySixthYearCode",
  "twentySeventhYearCode",
  "twentyEighthYearCode",
  "twentyNinthYearCode",
  "thirtiethYearCode",
];

const VDS_SUFFIXES = [
  "Fourth",
  "Fifth",
  "Sixth",
  "Seventh",
  "Eighth",
  "Ninth",
  "Tenth",
  "Eleventh",
];

/* -------------------------------------------------------------------------- */
/* XML HELPERS                                                                */
/* -------------------------------------------------------------------------- */

function escapeXml(value = "") {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function decodeXml(value = "") {
  return String(value)
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([\da-f]+);/gi, (_, n) =>
      String.fromCodePoint(parseInt(n, 16)),
    );
}

function getRows(tableXml = "") {
  return [...tableXml.matchAll(/<w:tr\b[\s\S]*?<\/w:tr>/g)].map(
    (match) => match[0],
  );
}

function getCells(rowXml = "") {
  return [...rowXml.matchAll(/<w:tc\b[\s\S]*?<\/w:tc>/g)].map(
    (match) => match[0],
  );
}

function getCellText(cellXml = "") {
  const text = cellXml
    .replace(/<w:tab\b[^>]*\/?>/g, " ")
    .replace(/<w:br\b[^>]*\/?>/g, " ")
    .replace(/<w:cr\b[^>]*\/?>/g, " ")
    .replace(/<[^>]+>/g, "");

  return decodeXml(text).replace(/\s+/g, " ").trim();
}

function getRowText(rowXml = "") {
  return getCells(rowXml).map(getCellText).join(" | ");
}

/* -------------------------------------------------------------------------- */
/* INPUT DATA NORMALIZATION                                                   */
/* -------------------------------------------------------------------------- */

function unwrapValue(value) {
  if (value === null || value === undefined) return "";

  if (Array.isArray(value)) {
    return value.map(unwrapValue).filter(Boolean).join(", ");
  }

  if (typeof value === "object") {
    for (const key of [
      "value",
      "answer",
      "text",
      "displayValue",
      "selectedValue",
    ]) {
      if (Object.prototype.hasOwnProperty.call(value, key)) {
        return unwrapValue(value[key]);
      }
    }

    return "";
  }

  if (typeof value === "boolean") {
    return value ? "Yes" : "No";
  }

  return String(value).trim();
}

function findSection(data, sectionKey = SECTION_KEY, depth = 0) {
  if (!data || typeof data !== "object" || depth > 30) {
    return null;
  }

  if (
    Object.prototype.hasOwnProperty.call(data, sectionKey) &&
    data[sectionKey] &&
    typeof data[sectionKey] === "object"
  ) {
    return data[sectionKey];
  }

  if (Array.isArray(data)) {
    for (const item of data) {
      const found = findSection(item, sectionKey, depth + 1);
      if (found) return found;
    }

    return null;
  }

  for (const value of Object.values(data)) {
    if (value && typeof value === "object") {
      const found = findSection(value, sectionKey, depth + 1);
      if (found) return found;
    }
  }

  return null;
}

function getProductionData(tableData) {
  const section = findSection(tableData);

  if (section) return section;

  if (tableData && typeof tableData === "object") {
    if (
      Object.prototype.hasOwnProperty.call(tableData, "january") ||
      Object.prototype.hasOwnProperty.call(tableData, "wmiCode")
    ) {
      return tableData;
    }

    if (
      tableData.data &&
      typeof tableData.data === "object" &&
      ("january" in tableData.data || "wmiCode" in tableData.data)
    ) {
      return tableData.data;
    }
  }

  return {};
}

/* -------------------------------------------------------------------------- */
/* MANUFACTURER FIELD VALUE                                                   */
/* -------------------------------------------------------------------------- */

function findNestedFieldValue(data, fieldName, depth = 0) {
  if (
    !data ||
    typeof data !== "object" ||
    depth > 30
  ) {
    return undefined;
  }

  if (Array.isArray(data)) {
    for (const item of data) {
      const found = findNestedFieldValue(
        item,
        fieldName,
        depth + 1,
      );

      if (found !== undefined && hasValue(found)) {
        return found;
      }
    }

    return undefined;
  }

  const matchingKey = Object.keys(data).find(
    (key) => key.toLowerCase() === fieldName.toLowerCase(),
  );

  if (matchingKey !== undefined) {
    return unwrapValue(data[matchingKey]);
  }

  for (const [key, value] of Object.entries(data)) {
    if (
      value &&
      typeof value === "object" &&
      !["tableId", "clauseNumber"].includes(key)
    ) {
      const found = findNestedFieldValue(
        value,
        fieldName,
        depth + 1,
      );

      if (found !== undefined && hasValue(found)) {
        return found;
      }
    }
  }

  return undefined;
}

function getManufacturerValue(tableData, fields = []) {
  const manufacturerField = fields.find(
    (field) =>
      field.name === "nameaddressmanufacture" ||
      field.id === "manufacturer-name-address",
  );

  if (!manufacturerField) {
    console.warn(
      "[DOCX][T11] Manufacturer field definition not found",
    );
    return "";
  }

  const rawValue = findNestedFieldValue(
    tableData?.data ?? tableData,
    manufacturerField.name,
  );

  if (!hasValue(rawValue)) {
    console.warn(
      "[DOCX][T11] Manufacturer value not found",
    );
    return "";
  }

  const prefix = String(manufacturerField.prefix ?? "").trim();
  const value = unwrapValue(rawValue);

  const formattedValue = prefix
    ? `${prefix} ${value}`
    : value;

  if (DEBUG) {
    console.log("[DOCX][T11] Manufacturer mapped", {
      fieldName: manufacturerField.name,
      value: formattedValue,
    });
  }

  return formattedValue;
}


function valueOf(section, key) {
  return unwrapValue(section?.[key]);
}

function hasValue(value) {
  return value !== undefined && value !== null && String(value).trim() !== "";
}

/* -------------------------------------------------------------------------- */
/* WORD CELL REPLACEMENT                                                      */
/* -------------------------------------------------------------------------- */

function replaceCellText(cellXml, value) {
  const text = escapeXml(value ?? "");

  const paragraphMatch = cellXml.match(/<w:p\b[\s\S]*?<\/w:p>/);

  if (!paragraphMatch) {
    const paragraph = `<w:p><w:r><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`;

    return cellXml.replace("</w:tc>", `${paragraph}</w:tc>`);
  }

  const paragraph = paragraphMatch[0];

  const pPr = paragraph.match(/<w:pPr\b[\s\S]*?<\/w:pPr>/)?.[0] ?? "";

  const firstRun = paragraph.match(/<w:r\b[\s\S]*?<\/w:r>/)?.[0] ?? "";

  const rPr = firstRun.match(/<w:rPr\b[\s\S]*?<\/w:rPr>/)?.[0] ?? "";

  const replacement =
    `<w:p>${pPr}<w:r>${rPr}` +
    `<w:t xml:space="preserve">${text}</w:t>` +
    `</w:r></w:p>`;

  return cellXml.replace(/<w:p\b[\s\S]*?<\/w:p>/, replacement);
}


function replaceCellAt(rowXml, cellIndex, value) {
  const cellMatches = [...rowXml.matchAll(/<w:tc\b[\s\S]*?<\/w:tc>/g)];

  const targetCell = cellMatches[cellIndex];

  if (!targetCell) return rowXml;

  const oldCell = targetCell[0];
  const startIndex = targetCell.index;

  const newCell = replaceCellText(oldCell, value);

  return (
    rowXml.slice(0, startIndex) +
    newCell +
    rowXml.slice(startIndex + oldCell.length)
  );
}


function replaceRowCells(rowXml, values) {
  let updated = rowXml;

  for (const [cellIndex, value] of Object.entries(values)) {
    if (value !== undefined && value !== null) {
      updated = replaceCellAt(updated, Number(cellIndex), value);
    }
  }

  return updated;
}

/* -------------------------------------------------------------------------- */
/* MONTH + YEAR TABLE                                                         */
/* -------------------------------------------------------------------------- */

function findMonthName(rowXml) {
  const firstCell = getCells(rowXml)[0];

  if (!firstCell) return "";

  const text = getCellText(firstCell).toLowerCase();

  return MONTHS.includes(text) ? text : "";
}


function patchMonthYearTable(tableXml, section) {
  const rows = getRows(tableXml);

  if (rows.length < 3) return tableXml;

  const headerIndex = rows.findIndex((row) => {
    const text = getRowText(row).toLowerCase();

    return text.includes("month code") && text.includes("year code");
  });

  if (headerIndex < 0) return tableXml;

  const updatedRows = [...rows];

  const yearStart = Number(valueOf(section, "productionStartYear"));

  const hasStartYear = Number.isFinite(yearStart) && yearStart > 0;

  // Month | Month Code | Year | Year Code | Year | Year Code

  for (let offset = 0; offset < 15; offset++) {
    const rowIndex = headerIndex + 1 + offset;

    if (rowIndex >= updatedRows.length) break;

    const cells = getCells(updatedRows[rowIndex]);

    if (cells.length < 6) {
      console.warn(
        `[DOCX][T11] Row ${rowIndex} has ${cells.length} cells. Expected 6.`,
      );
      continue;
    }

    const changes = {};

    // Month and month code: only first 12 rows
    if (offset < 12) {
      const month = findMonthName(updatedRows[rowIndex]);

      if (month) {
        const monthCode = valueOf(section, month);

        if (hasValue(monthCode)) {
          changes[1] = monthCode;
        }
      }
    }

    // First Year column: 2026 to 2040
    const firstYearIndex = offset;
    const firstYearCode = valueOf(section, YEAR_CODE_FIELDS[firstYearIndex]);

    if (hasStartYear) {
      changes[2] = String(yearStart + firstYearIndex);
    }

    if (hasValue(firstYearCode)) {
      changes[3] = firstYearCode;
    }

    // Second Year column: 2041 to 2055
    const secondYearIndex = offset + 15;
    const secondYearCode = valueOf(section, YEAR_CODE_FIELDS[secondYearIndex]);

    if (hasStartYear) {
      changes[4] = String(yearStart + secondYearIndex);
    }

    if (hasValue(secondYearCode)) {
      changes[5] = secondYearCode;
    }

    updatedRows[rowIndex] = replaceRowCells(updatedRows[rowIndex], changes);
  }

  if (DEBUG) {
    console.log("[DOCX][T11] Month/year table mapped", {
      startYear: hasStartYear ? yearStart : null,
      firstYearRange: `${yearStart}-${yearStart + 14}`,
      secondYearRange: `${yearStart + 15}-${yearStart + 29}`,
    });
  }

  return tableXml.replace(rows.join(""), updatedRows.join(""));
}


/* -------------------------------------------------------------------------- */
/* VDS CODE / CHASSIS NUMBER                                                  */
/* -------------------------------------------------------------------------- */


function getVdsCode(section, suffix) {
  // First priority: explicitly entered code
  const explicitValue = valueOf(section, `value${suffix}`);

  if (hasValue(explicitValue)) {
    return explicitValue;
  }

  // Fallback for Diesel
  if (suffix === "Fourth") {
    const type = valueOf(section, "vdsTypeFourth").toLowerCase().trim();

    if (type === "diesel" || type === "disel") {
      return "A";
    }
  }

  return "";
}

function buildChassisNumber(section) {
  // Use manually entered chassis number if available
  const manuallyEntered = valueOf(section, "chassisNumber");

  if (hasValue(manuallyEntered)) {
    return `#${manuallyEntered.replace(/^#+|#+$/g, "")}#`;
  }

  // WMI Code
  const wmiCode = valueOf(section, "wmiCode");

  // VDS characters
  const vdsCode = VDS_SUFFIXES.map((suffix) =>
    getVdsCode(section, suffix),
  ).join("");

  // WMI Extension
  const extension = valueOf(section, "wmiExtensionCode");

  // Production Serial
  const serial = valueOf(section, "serialNumber");

  // Combine all sections
  const chassisNumber = wmiCode + vdsCode + extension + serial;

  return chassisNumber ? `#${chassisNumber}#` : "";
}


// function buildChassisNumber(section) {
//   const manuallyEntered = valueOf(section, "chassisNumber");

//   if (hasValue(manuallyEntered)) {
//     return manuallyEntered.replace(/^#+|#+$/g, "");
//   }

//   const parts = [valueOf(section, "wmiCode")];

//   for (const suffix of VDS_SUFFIXES) {
//     parts.push(getVdsCode(section, suffix));
//   }

//   parts.push(valueOf(section, "wmiExtensionCode"));
//   parts.push(valueOf(section, "serialNumber"));

//   return parts.map((part) => String(part ?? "").trim()).join("");
// }

function patchVdsTable(tableXml, section) {
  const rows = getRows(tableXml);

  if (rows.length < 10) return tableXml;

  const firstRowText = getRowText(rows[0]).toLowerCase();

  if (!firstRowText.includes("wmi code")) {
    return tableXml;
  }

  const updatedRows = [...rows];

  updatedRows[0] = replaceRowCells(updatedRows[0], {
    0: valueOf(section, "wmiCode"),
  });

  VDS_SUFFIXES.forEach((suffix, index) => {
    const rowIndex = index + 1;

    updatedRows[rowIndex] = replaceRowCells(updatedRows[rowIndex], {
      0: getVdsCode(section, suffix),
      1: valueOf(section, `vdsType${suffix}`),
    });
  });

  updatedRows[9] = replaceRowCells(updatedRows[9], {
    0: valueOf(section, "wmiExtensionCode"),
  });

  if (updatedRows[10]) {
    updatedRows[10] = replaceRowCells(updatedRows[10], {
      0: valueOf(section, "serialNumber"),
    });
  }

  if (DEBUG) {
    console.log("[DOCX][T11] WMI/VDS table mapped", {
      wmiCode: valueOf(section, "wmiCode"),
      vdsCodes: VDS_SUFFIXES.map((suffix) => getVdsCode(section, suffix)),
      wmiExtensionCode: valueOf(section, "wmiExtensionCode"),
      serialNumber: valueOf(section, "serialNumber"),
    });
  }

  return tableXml.replace(rows.join(""), updatedRows.join(""));
}

/* -------------------------------------------------------------------------- */
/* MONTH/YEAR POSITIONS AND CHASSIS HEIGHT                                    */
/* -------------------------------------------------------------------------- */

function firstAvailable(section, keys) {
  for (const key of keys) {
    const value = valueOf(section, key);

    if (hasValue(value)) return value;
  }

  return "";
}

function patchPositionAndHeightTable(tableXml, section) {
  const rows = getRows(tableXml);

  if (rows.length < 2) return tableXml;

  const text = rows.map(getRowText).join(" ").toLowerCase();

  if (!text.includes("position of the code for month")) {
    return tableXml;
  }

  const monthPosition = firstAvailable(section, [
    "monthCodePosition",
    "positionOfMonthCode",
    "monthProductionCodePosition",
  ]);

  const yearPosition = firstAvailable(section, [
    "yearCodePosition",
    "positionOfYearCode",
    "yearProductionCodePosition",
  ]);

  const chassisHeight = firstAvailable(section, [
    "chassisNumberHeight",
    "heightOfChassisNumber",
    "chassisHeight",
  ]);

  const updatedRows = [...rows];

  if (hasValue(monthPosition) && updatedRows[0]) {
    updatedRows[0] = replaceCellAt(updatedRows[0], 1, monthPosition);
  }

  if (hasValue(yearPosition) && updatedRows[1]) {
    updatedRows[1] = replaceCellAt(updatedRows[1], 1, yearPosition);
  }

  if (hasValue(chassisHeight) && updatedRows[2]) {
    updatedRows[2] = replaceCellAt(updatedRows[2], 1, chassisHeight);
  }

  return tableXml.replace(rows.join(""), updatedRows.join(""));
}

/* -------------------------------------------------------------------------- */
/* ENGINE NUMBER                                                              */
/* -------------------------------------------------------------------------- */

function replaceParagraphText(paragraphXml, value) {
  const text = escapeXml(value);

  const pPr = paragraphXml.match(/<w:pPr\b[\s\S]*?<\/w:pPr>/)?.[0] ?? "";

  const firstRun = paragraphXml.match(/<w:r\b[\s\S]*?<\/w:r>/)?.[0] ?? "";

  const rPr = firstRun.match(/<w:rPr\b[\s\S]*?<\/w:rPr>/)?.[0] ?? "";

  const replacement =
    `<w:p>${pPr}<w:r>${rPr}` +
    `<w:t xml:space="preserve">${text}</w:t>` +
    `</w:r></w:p>`;

  return paragraphXml.replace(/<w:p\b[\s\S]*?<\/w:p>/, replacement);
}

function patchEngineNumberParagraph(documentXml, section) {
  const engineNumber = firstAvailable(section, [
    "engineMotorNumber",
    "engineNumber",
    "motorNumber",
    "exampleEngineMotorNumber",
  ]);

  if (!hasValue(engineNumber)) return documentXml;

  return documentXml.replace(
    /(<w:p\b[\s\S]*?Example of Engine\/Motor No\.[\s\S]*?<\/w:p>)(\s*<w:p\b[\s\S]*?<\/w:p>)/i,
    (match, labelParagraph, valueParagraph) =>
      labelParagraph + replaceParagraphText(valueParagraph, engineNumber),
  );
}



/* -------------------------------------------------------------------------- */
/* MANUFACTURER NAME AND ADDRESS                                              */
/* -------------------------------------------------------------------------- */

function patchManufacturerTable(tableXml, manufacturerValue) {
  if (!hasValue(manufacturerValue)) {
    return tableXml;
  }

  const rows = getRows(tableXml);
  const updatedRows = [...rows];

  let changed = false;

  for (let rowIndex = 0; rowIndex < rows.length; rowIndex++) {
    const cells = getCells(rows[rowIndex]);

    if (cells.length < 2) continue;

    const rowText = getRowText(rows[rowIndex])
      .toLowerCase()
      .replace(/&/g, "and")
      .replace(/[^a-z0-9]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    const isManufacturerRow =
      rowText.includes("manufacturer") &&
      rowText.includes("address");

    if (!isManufacturerRow) continue;

    // Find the cell containing the manufacturer label.
    const labelIndex = cells.findIndex((cell) => {
      const cellText = getCellText(cell)
        .toLowerCase()
        .replace(/&/g, "and")
        .replace(/[^a-z0-9]+/g, " ")
        .replace(/\s+/g, " ")
        .trim();

      return (
        cellText.includes("manufacturer") &&
        cellText.includes("address")
      );
    });

    if (labelIndex < 0) continue;

    // The value is placed in the cell immediately after the label.
    const valueCellIndex = labelIndex + 1;

    if (!cells[valueCellIndex]) {
      console.warn(
        "[DOCX][T11] Manufacturer value cell not found",
      );
      continue;
    }

    updatedRows[rowIndex] = replaceCellAt(
      updatedRows[rowIndex],
      valueCellIndex,
      manufacturerValue,
    );

    changed = true;

    if (DEBUG) {
      console.log("[DOCX][T11] Manufacturer row updated", {
        rowIndex,
        labelIndex,
        valueCellIndex,
        manufacturerValue,
      });
    }

    break;
  }

  if (!changed && DEBUG) {
    console.warn(
      "[DOCX][T11] Manufacturer label row not found in template",
    );
  }

  return changed
    ? tableXml.replace(rows.join(""), updatedRows.join(""))
    : tableXml;
}


/* -------------------------------------------------------------------------- */
/* DOCUMENT PATCHER                                                           */
/* -------------------------------------------------------------------------- */




/* -------------------------------------------------------------------------- */
/* CHASSIS NUMBER PLACEHOLDER REPLACEMENT                                     */
/* -------------------------------------------------------------------------- */

function patchChassisNumberParagraph(documentXml, chassisNumber) {
  if (!hasValue(chassisNumber)) {
    return documentXml;
  }

  let replaced = false;

  const updatedXml = documentXml.replace(
    /<w:p\b[\s\S]*?<\/w:p>/g,
    (paragraphXml) => {
      if (
        !paragraphXml.includes("Example of Chassis No.") ||
        !paragraphXml.includes("##")
      ) {
        return paragraphXml;
      }

      const updatedParagraph = paragraphXml.replace(
        /<w:t([^>]*)>([\s\S]*?)<\/w:t>/g,
        (match, attributes, content) => {
          if (replaced) return match;

          const decodedContent = decodeXml(content);

          if (!decodedContent.includes("##")) {
            return match;
          }

          replaced = true;

          const updatedText = decodedContent.replace(
            /##/g,
            chassisNumber
          );

          return `<w:t${attributes}>${escapeXml(updatedText)}</w:t>`;
        }
      );

      return updatedParagraph;
    }
  );

  if (DEBUG) {
    console.log("[DOCX][T11][CHASSIS PLACEHOLDER]", {
      replaced,
      chassisNumber,
    });
  }

  if (!replaced) {
    console.warn(
      "[DOCX][T11] Chassis number placeholder ## was not found"
    );
  }

  return updatedXml;
}


function patchDocumentXml(documentXml, section, tableData, fields = []) {
  let patchedXml = documentXml;

  const manufacturerValue = getManufacturerValue(tableData, fields);

  patchedXml = patchedXml.replace(/<w:tbl\b[\s\S]*?<\/w:tbl>/g, (tableXml) => {
    const tableText = tableXml.toLowerCase();

    // Manufacturer mapping
    if (tableText.includes("manufacturer") && tableText.includes("address")) {
      tableXml = patchManufacturerTable(tableXml, manufacturerValue);
    }

    // Month and year mapping
    if (tableText.includes("month code") && tableText.includes("year code")) {
      return patchMonthYearTable(tableXml, section);
    }

    // Month/year positions and chassis height
    if (tableText.includes("position of the code for month")) {
      return patchPositionAndHeightTable(tableXml, section);
    }

    // WMI and VDS mapping
    if (tableText.includes("wmi code")) {
      return patchVdsTable(tableXml, section);
    }

    return tableXml;
  });

  const chassisNumber = buildChassisNumber(section);

  // if (hasValue(chassisNumber)) {
  //   const markedNumber = `#${chassisNumber.replace(/^#+|#+$/g, "")}#`;

  //   patchedXml = patchedXml.replace(
  //     /<w:t([^>]*)>##<\/w:t>/,
  //     `<w:t$1>${escapeXml(markedNumber)}</w:t>`,
  //   );
  // }


const markedNumber = hasValue(chassisNumber)
  ? `#${chassisNumber.replace(/^#+|#+$/g, "")}#`
  : "";

patchedXml = patchChassisNumberParagraph(patchedXml, markedNumber);

  patchedXml = patchEngineNumberParagraph(patchedXml, section);

  if (DEBUG) {
    console.log(
      "[DOCX][T11] Generated chassis number",
      chassisNumber || "(not generated)",
    );
  }

  return patchedXml;
}


/* -------------------------------------------------------------------------- */
/* MAIN SERVICE FUNCTION                                                      */
/* -------------------------------------------------------------------------- */

export async function renderTable11Docx({
  templateBuffer,
  tableData,
  submissionId,
  fields = [],
}) {
  if (!templateBuffer) {
    throw new Error("Table 11 templateBuffer is required");
  }

  if (!tableData) {
    throw new Error("Table 11 tableData is required");
  }

  if (!Array.isArray(fields)) {
    throw new Error("Table 11 fields must be an array");
  }

  const section = getProductionData(tableData);

  if (!Object.keys(section).length) {
    throw new Error(
      `Table 11 data section '${SECTION_KEY}' was not found. Pass tableData containing that section.`,
    );
  }

  if (DEBUG) {
    console.log("[DOCX][T11][START]", {
      submissionId,
      receivedFieldDefinitions: fields.length,
      sectionKey: SECTION_KEY,
      sectionKeys: Object.keys(section).length,
      monthValues: MONTHS.filter((key) => hasValue(valueOf(section, key)))
        .length,
      yearCodeValues: YEAR_CODE_FIELDS.filter((key) =>
        hasValue(valueOf(section, key)),
      ).length,
    });
  }

  const zip = await JSZip.loadAsync(templateBuffer);

  const documentFile = zip.file("word/document.xml");

  if (!documentFile) {
    throw new Error("Invalid DOCX: word/document.xml not found");
  }

  const documentXml = await documentFile.async("string");

const updatedXml = patchDocumentXml(documentXml, section, tableData, fields);

  zip.file("word/document.xml", updatedXml);

  return zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: {
      level: 6,
    },
  });
}

export default renderTable11Docx;
