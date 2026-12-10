import {
  createSealSign,
  getSealSigns,
  getSealSignById,
  updateSealSign,
  deleteSealSign,
  deleteSealSignImage,
} from "../../services/bus/sealSignService.js";

/*
|--------------------------------------------------------------------------
| AUTHENTICATED USER HELPER
|--------------------------------------------------------------------------
*/

const getAuthenticatedUserId = (req) => {
  const user = req.user;

  const userId =
    req.userId ?? user?.userId ?? user?._id ?? user?.id ?? user?.sub;

  return userId ? String(userId).trim() : null;
};

/*
|--------------------------------------------------------------------------
| GET PUBLIC IMAGE URL
|--------------------------------------------------------------------------
| Store the public URL instead of the absolute filesystem path.
|--------------------------------------------------------------------------
*/

const getImageUrl = (req) => {
  if (!req.file) {
    return null;
  }

  // return `/uploads/seal-sign/${req.file.filename}`;
    return `/sealSignUploads/${req.file.filename}`;
};

/*
|--------------------------------------------------------------------------
| CREATE SEAL & SIGN
|--------------------------------------------------------------------------
| POST /api/bus/seal-sign/submission/:submissionId
|--------------------------------------------------------------------------
*/

export const createSealSignController = async (req, res) => {
  try {
    const userId = getAuthenticatedUserId(req);

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    const { submissionId } = req.params;

    const imageUrl = getImageUrl(req);

    const sealSign = await createSealSign(
      userId,
      submissionId,
      req.body,
      imageUrl,
    );

    return res.status(201).json({
      success: true,
      message: "Seal & Sign uploaded successfully",
      data: sealSign,
    });
  } catch (error) {
    console.error("Create Seal & Sign Error:", error);

    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || "Failed to upload Seal & Sign",
      ...(error.errors && { errors: error.errors }),
    });
  }
};

/*
|--------------------------------------------------------------------------
| GET SINGLE SEAL & SIGN BY SUBMISSION ID
|--------------------------------------------------------------------------
| GET /api/bus/seal-sign/submission/:submissionId
|--------------------------------------------------------------------------
*/

export const getSealSignsController = async (req, res) => {
  try {
    const userId = getAuthenticatedUserId(req);

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    const { submissionId } = req.params;

    const sealSign = await getSealSigns(userId, submissionId);

    return res.status(200).json({
      success: true,
      data: sealSign,
    });
  } catch (error) {
    console.error("Get Seal & Sign Error:", error);

    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || "Failed to fetch Seal & Sign",
    });
  }
};

/*
|--------------------------------------------------------------------------
| GET SINGLE SEAL & SIGN BY ID
|--------------------------------------------------------------------------
| GET /api/bus/seal-sign/:id
|--------------------------------------------------------------------------
*/

export const getSealSignByIdController = async (req, res) => {
  try {
    const userId = getAuthenticatedUserId(req);

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    const sealSign = await getSealSignById(userId, req.params.id);

    return res.status(200).json({
      success: true,
      data: sealSign,
    });
  } catch (error) {
    console.error("Get Seal & Sign By ID Error:", error);

    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || "Failed to fetch Seal & Sign",
    });
  }
};

/*
|--------------------------------------------------------------------------
| UPDATE SEAL & SIGN
|--------------------------------------------------------------------------
| PUT /api/bus/seal-sign/:id
|--------------------------------------------------------------------------
*/

export const updateSealSignController = async (req, res) => {
  try {
    const userId = getAuthenticatedUserId(req);

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    const imageUrl = getImageUrl(req);

    const sealSign = await updateSealSign(
      userId,
      req.params.id,
      req.body,
      imageUrl,
    );

    return res.status(200).json({
      success: true,
      message: "Seal & Sign updated successfully",
      data: sealSign,
    });
  } catch (error) {
    console.error("Update Seal & Sign Error:", error);

    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || "Failed to update Seal & Sign",
      ...(error.errors && { errors: error.errors }),
    });
  }
};

/*
|--------------------------------------------------------------------------
| DELETE SEAL & SIGN
|--------------------------------------------------------------------------
| DELETE /api/bus/seal-sign/:id
|--------------------------------------------------------------------------
*/

export const deleteSealSignController = async (req, res) => {
  try {
    const userId = getAuthenticatedUserId(req);

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    const result = await deleteSealSign(userId, req.params.id);

    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error) {
    console.error("Delete Seal & Sign Error:", error);

    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || "Failed to delete Seal & Sign",
    });
  }
};

/*
|--------------------------------------------------------------------------
| DELETE ONLY SEAL & SIGN IMAGE
|--------------------------------------------------------------------------
| DELETE /api/bus/seal-sign/:id/image
|--------------------------------------------------------------------------
*/

export const deleteSealSignImageController = async (req, res) => {
  try {
    const userId = getAuthenticatedUserId(req);

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    const result = await deleteSealSignImage(userId, req.params.id);

    return res.status(200).json({
      success: true,
      message: "Seal & Signature image deleted successfully",
      data: result,
    });
  } catch (error) {
    console.error("Delete Seal & Sign Image Error:", error);

    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || "Failed to delete Seal & Signature image",
    });
  }
};
