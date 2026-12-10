import mongoose from "mongoose";
import fs from "fs/promises";
import path from "path";

import Submission from "../../mongoSchemas/bus/Submission.js";
import SealSign from "../../mongoSchemas/bus/sealSign.js";

/*
|--------------------------------------------------------------------------
| CUSTOM ERROR
|--------------------------------------------------------------------------
*/

class ServiceError extends Error {
  constructor(message, statusCode = 400, errors = null) {
    super(message);
    this.name = "ServiceError";
    this.statusCode = statusCode;

    if (errors) {
      this.errors = errors;
    }
  }
}

/*
|--------------------------------------------------------------------------
| AUTHENTICATION CHECK
|--------------------------------------------------------------------------
*/

const validateUser = (userId) => {
  if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
    throw new ServiceError("Authentication required", 401);
  }
};

/*
|--------------------------------------------------------------------------
| VALIDATE OBJECT ID
|--------------------------------------------------------------------------
*/

const validateObjectId = (id, fieldName = "ID") => {
  if (!id || !mongoose.Types.ObjectId.isValid(id)) {
    throw new ServiceError(`Invalid ${fieldName}`, 400);
  }
};

/*
|--------------------------------------------------------------------------
| VALIDATE SUBMISSION OWNERSHIP
|--------------------------------------------------------------------------
*/

const validateSubmission = async (userId, submissionId) => {
  validateObjectId(submissionId, "Submission ID");

  const submission = await Submission.findOne({
    _id: submissionId,
    userId,
  }).select("_id userId");

  if (!submission) {
    throw new ServiceError("Submission not found", 404);
  }

  return submission;
};

/*
|--------------------------------------------------------------------------
| VALIDATE SEAL & SIGN FIELDS
|--------------------------------------------------------------------------
*/

const validateSealSignFields = (body = {}) => {
  const errors = {};

  const allowedFields = [
    "documentNumber",
    "name",
    "designation",
    "manufacturer",
  ];

  for (const field of allowedFields) {
    const value = body[field];

    if (
      value !== undefined &&
      (typeof value !== "string" || value.trim() === "")
    ) {
      errors[field] = `${field} must be a valid string`;
    }
  }

  if (Object.keys(errors).length > 0) {
    throw new ServiceError(
      "Please provide valid Seal & Sign information",
      400,
      errors,
    );
  }
};

/*
|--------------------------------------------------------------------------
| VALIDATE IMAGE
|--------------------------------------------------------------------------
*/

const validateImage = (image) => {
  if (
    image !== null &&
    image !== undefined &&
    (typeof image !== "string" || !image.trim())
  ) {
    throw new ServiceError("Invalid Seal & Sign image", 400);
  }
};

/*
|--------------------------------------------------------------------------
| DELETE IMAGE FROM BACKEND STORAGE
|--------------------------------------------------------------------------
*/

const deleteStoredImage = async (imageUrl) => {
  if (!imageUrl) return;

  try {
    const filename = path.basename(imageUrl);

    if (!filename || filename === "." || filename === "..") {
      return;
    }

    const uploadDirectory = path.resolve(process.cwd(), "uploads", "seal-sign");

    const imagePath = path.join(uploadDirectory, filename);

    await fs.unlink(imagePath);
  } catch (error) {
    if (error.code !== "ENOENT") {
      console.error("Image deletion failed:", error);
    }
  }
};

/*
|--------------------------------------------------------------------------
| CREATE SEAL & SIGN
|--------------------------------------------------------------------------
*/

export const createSealSign = async (
  userId,
  submissionId,
  body = {},
  imageUrl = null,
) => {
  validateUser(userId);

  await validateSubmission(userId, submissionId);

  validateSealSignFields(body);
  validateImage(imageUrl);

  const existingRecord = await SealSign.findOne({
    submissionId,
  });

  if (existingRecord) {
    throw new ServiceError(
      "Seal & Sign record already exists for this submission. Please update the existing record.",
      409,
    );
  }

  try {
    const sealSign = await SealSign.create({
      submissionId,

      documentNumber: body.documentNumber?.trim() || "",
      name: body.name?.trim() || "",
      designation: body.designation?.trim() || "",
      manufacturer: body.manufacturer?.trim() || "",

      image: imageUrl || "",

      uploadedBy: userId,
    });

    return sealSign;
  } catch (error) {
    if (error.code === 11000) {
      throw new ServiceError(
        "Seal & Sign record already exists for this submission.",
        409,
      );
    }

    throw error;
  }
};

/*
|--------------------------------------------------------------------------
| GET SINGLE SEAL & SIGN BY SUBMISSION ID
|--------------------------------------------------------------------------
*/

export const getSealSigns = async (userId, submissionId) => {
  validateUser(userId);

  await validateSubmission(userId, submissionId);

  return SealSign.findOne({
    submissionId,
    uploadedBy: userId,
  }).lean();
};

/*
|--------------------------------------------------------------------------
| GET SINGLE SEAL & SIGN BY RECORD ID
|--------------------------------------------------------------------------
*/

export const getSealSignById = async (userId, id) => {
  validateUser(userId);

  validateObjectId(id, "Seal & Sign ID");

  const sealSign = await SealSign.findOne({
    _id: id,
    uploadedBy: userId,
  }).lean();

  if (!sealSign) {
    throw new ServiceError("Seal & Sign record not found", 404);
  }

  await validateSubmission(userId, sealSign.submissionId);

  return sealSign;
};

/*
|--------------------------------------------------------------------------
| UPDATE SEAL & SIGN
|--------------------------------------------------------------------------
| Only supplied fields are updated.
| Existing image remains unchanged if no new image is uploaded.
| Previous image is deleted after successful database update.
|--------------------------------------------------------------------------
*/

export const updateSealSign = async (
  userId,
  id,
  body = {},
  imageUrl = null,
) => {
  validateUser(userId);

  validateObjectId(id, "Seal & Sign ID");

  const sealSign = await SealSign.findOne({
    _id: id,
    uploadedBy: userId,
  });

  if (!sealSign) {
    throw new ServiceError("Seal & Sign record not found", 404);
  }

  await validateSubmission(userId, sealSign.submissionId);

  validateSealSignFields(body);

  const allowedFields = [
    "documentNumber",
    "name",
    "designation",
    "manufacturer",
  ];

  for (const field of allowedFields) {
    if (body[field] !== undefined) {
      sealSign[field] = body[field].trim();
    }
  }

  let oldImage = null;

  if (imageUrl !== null) {
    validateImage(imageUrl);

    oldImage = sealSign.image;

    sealSign.image = imageUrl;
  }

  await sealSign.save();

  // Delete previous image after successful database update.
  if (oldImage && oldImage !== imageUrl) {
    await deleteStoredImage(oldImage);
  }

  return sealSign;
};

/*
|--------------------------------------------------------------------------
| DELETE SEAL & SIGN
|--------------------------------------------------------------------------
| Deletes database record and associated backend image.
|--------------------------------------------------------------------------
*/

export const deleteSealSign = async (userId, id) => {
  validateUser(userId);

  validateObjectId(id, "Seal & Sign ID");

  const sealSign = await SealSign.findOne({
    _id: id,
    uploadedBy: userId,
  });

  if (!sealSign) {
    throw new ServiceError("Seal & Sign record not found", 404);
  }

  await validateSubmission(userId, sealSign.submissionId);

  const oldImage = sealSign.image;

  await sealSign.deleteOne();

  // Delete associated image after successful record deletion.
  await deleteStoredImage(oldImage);

  return {
    message: "Seal & Sign deleted successfully",
  };
};

/*
|--------------------------------------------------------------------------
| DELETE ONLY SEAL & SIGN IMAGE
|--------------------------------------------------------------------------
| Deletes the image file and clears the image field.
| Preserves the record and all text fields.
|--------------------------------------------------------------------------
*/

export const deleteSealSignImage = async (userId, id) => {
  validateUser(userId);

  validateObjectId(id, "Seal & Sign ID");

  const sealSign = await SealSign.findOne({
    _id: id,
    uploadedBy: userId,
  });

  if (!sealSign) {
    throw new ServiceError("Seal & Sign record not found", 404);
  }

  await validateSubmission(userId, sealSign.submissionId);

  if (!sealSign.image) {
    throw new ServiceError("No image found to delete", 404);
  }

  const oldImage = sealSign.image;

  // Clear only the image field in the database.
  sealSign.image = "";

  await sealSign.save();

  // Delete the old image from backend storage.
  await deleteStoredImage(oldImage);

  return {
    message: "Seal & Signature image deleted successfully",
    data: sealSign,
  };
};
