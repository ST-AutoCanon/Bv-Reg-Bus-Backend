import mongoose from "mongoose";
import fs from "fs/promises";
import path from "path";

import CompanyDetails from "../../mongoSchemas/bus/CompanyDetails.js";

class ServiceError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = "ServiceError";
    this.statusCode = statusCode;
  }
}

const allowedDocumentTypes = [
  "pan",
  "tan",
  "gst",
  "tin",
  "msme",
  "wmi",
  "companyRegistration",
  "plantAccreditation",
  "other",
];

const validateUser = (userId) => {
  if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
    throw new ServiceError("Authentication required", 401);
  }
};

const validateDocumentType = (documentType) => {
  if (!allowedDocumentTypes.includes(documentType)) {
    throw new ServiceError("Invalid document type", 400);
  }
};

const deleteStoredFile = async (filename) => {
  if (!filename) return;

  try {
    // Only use the filename, never a client-provided filesystem path.
    const safeFilename = path.basename(filename);

    if (!safeFilename || safeFilename === "." || safeFilename === "..") {
      return;
    }

    const filePath = path.join(
      process.cwd(),
      "uploads",
      "company-documents",
      safeFilename,
    );

    await fs.unlink(filePath);
  } catch (error) {
    if (error.code !== "ENOENT") {
      console.error("Company document deletion failed:", error);
    }
  }
};

/*
|--------------------------------------------------------------------------
| UPLOAD OR REPLACE ONE COMPANY DOCUMENT
|--------------------------------------------------------------------------
*/

export const uploadCompanyDocument = async (userId, documentType, file) => {
  validateUser(userId);
  validateDocumentType(documentType);

  if (!file) {
    throw new ServiceError("Please select a document to upload", 400);
  }

  let companyDetails;

  try {
    companyDetails = await CompanyDetails.findOne({ userId });

    if (!companyDetails) {
      companyDetails = new CompanyDetails({
        userId,
        documents: {},
      });
    }

    const previousDocument = companyDetails.documents?.[documentType];

    companyDetails.documents[documentType] = {
      originalName: file.originalname,
      filename: file.filename,
      url: `/companyDocumentUploads/${file.filename}`,
      mimeType: file.mimetype,
      fileSize: file.size,
      uploadedAt: new Date(),
    };

    await companyDetails.save();

    // Delete the old file only after the database update succeeds.
    if (
      previousDocument?.filename &&
      previousDocument.filename !== file.filename
    ) {
      await deleteStoredFile(previousDocument.filename);
    }

    return companyDetails;
  } catch (error) {
    // Remove the newly uploaded file if saving the record failed.
    await deleteStoredFile(file.filename);
    throw error;
  }
};

/*
|--------------------------------------------------------------------------
| GET ALL COMPANY DOCUMENTS FOR LOGGED-IN USER
|--------------------------------------------------------------------------
*/

export const getCompanyDocuments = async (userId) => {
  validateUser(userId);

  const companyDetails = await CompanyDetails.findOne({ userId }).lean();

  if (!companyDetails) {
    return {
      documents: {},
    };
  }

  return companyDetails;
};

/*
|--------------------------------------------------------------------------
| DELETE ONE COMPANY DOCUMENT
|--------------------------------------------------------------------------
*/

export const deleteCompanyDocument = async (userId, documentType) => {
  validateUser(userId);
  validateDocumentType(documentType);

  const companyDetails = await CompanyDetails.findOne({ userId });

  if (!companyDetails) {
    throw new ServiceError("Company documents not found", 404);
  }

  const document = companyDetails.documents?.[documentType];

  if (!document) {
    throw new ServiceError("Document not found", 404);
  }

  companyDetails.documents[documentType] = null;

  await companyDetails.save();

  await deleteStoredFile(document.filename);

  return {
    message: "Company document deleted successfully",
    data: companyDetails,
  };
};

/*
|--------------------------------------------------------------------------
| DELETE ALL COMPANY DOCUMENTS
|--------------------------------------------------------------------------
*/

export const deleteAllCompanyDocuments = async (userId) => {
  validateUser(userId);

  const companyDetails = await CompanyDetails.findOne({ userId });

  if (!companyDetails) {
    throw new ServiceError("Company documents not found", 404);
  }

  const filenames = Object.values(
    companyDetails.documents?.toObject?.() || companyDetails.documents || {},
  )
    .filter(Boolean)
    .map((document) => document.filename)
    .filter(Boolean);

  for (const documentType of allowedDocumentTypes) {
    companyDetails.documents[documentType] = null;
  }

  await companyDetails.save();

  await Promise.all(filenames.map(deleteStoredFile));

  return {
    message: "All company documents deleted successfully",
    data: companyDetails,
  };
};
