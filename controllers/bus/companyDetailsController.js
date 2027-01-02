import {
  uploadCompanyDocument,
  getCompanyDocuments,
  deleteCompanyDocument,
  deleteAllCompanyDocuments,
} from "../../services/bus/companyDetailsService.js";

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
| UPLOAD OR REPLACE COMPANY DOCUMENT
|--------------------------------------------------------------------------
| POST /api/company-details/:documentType
| FormData:
|   file: selected file
|--------------------------------------------------------------------------
*/

export const uploadCompanyDocumentController = async (req, res) => {
  try {
    const userId = getAuthenticatedUserId(req);

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    const { documentType } = req.params;

    const companyDetails = await uploadCompanyDocument(
      userId,
      documentType,
      req.file,
    );

    return res.status(200).json({
      success: true,
      message: "Company document uploaded successfully",
      data: companyDetails,
    });
  } catch (error) {
    console.error("Upload Company Document Error:", error);

    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || "Failed to upload company document",
    });
  }
};

/*
|--------------------------------------------------------------------------
| GET ALL COMPANY DOCUMENTS
|--------------------------------------------------------------------------
| GET /api/company-details
|--------------------------------------------------------------------------
*/

export const getCompanyDocumentsController = async (req, res) => {
  try {
    const userId = getAuthenticatedUserId(req);

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    const companyDetails = await getCompanyDocuments(userId);

    return res.status(200).json({
      success: true,
      data: companyDetails,
    });
  } catch (error) {
    console.error("Get Company Documents Error:", error);

    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || "Failed to fetch company documents",
    });
  }
};

/*
|--------------------------------------------------------------------------
| DELETE ONE COMPANY DOCUMENT
|--------------------------------------------------------------------------
| DELETE /api/company-details/:documentType
|--------------------------------------------------------------------------
*/

export const deleteCompanyDocumentController = async (req, res) => {
  try {
    const userId = getAuthenticatedUserId(req);

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    const result = await deleteCompanyDocument(userId, req.params.documentType);

    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error) {
    console.error("Delete Company Document Error:", error);

    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || "Failed to delete company document",
    });
  }
};

/*
|--------------------------------------------------------------------------
| DELETE ALL COMPANY DOCUMENTS
|--------------------------------------------------------------------------
| DELETE /api/company-details
|--------------------------------------------------------------------------
*/

export const deleteAllCompanyDocumentsController = async (req, res) => {
  try {
    const userId = getAuthenticatedUserId(req);

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    const result = await deleteAllCompanyDocuments(userId);

    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error) {
    console.error("Delete All Company Documents Error:", error);

    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message || "Failed to delete company documents",
    });
  }
};
