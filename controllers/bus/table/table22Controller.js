const mongoose = require("mongoose");

const {
  getTable22BySubmission,
} = require("../../../services/bus/table/t22Service");

const getAuthenticatedUserId = (req) => {
  const user = req.user;

  if (!user) return null;

  const userId =
    user.userId ||
    user._id ||
    user.id ||
    user.sub ||
    user.user?.userId ||
    user.user?._id ||
    user.user?.id;

  return userId ? String(userId) : null;
};

exports.getTable22 = async (req, res) => {
  try {
    const { submissionId } = req.params;

    const userId = getAuthenticatedUserId(req);

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Authentication required.",
      });
    }

    if (
      !mongoose.isValidObjectId(submissionId) ||
      !mongoose.isValidObjectId(userId)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid submission ID or user ID.",
      });
    }

    const table22 = await getTable22BySubmission({
      submissionId: new mongoose.Types.ObjectId(submissionId),
      userId: new mongoose.Types.ObjectId(userId),
    });

    if (!table22) {
      return res.status(404).json({
        success: false,
        message: "Table 22 data not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Table 22 data fetched successfully.",
      data: table22,
    });
  } catch (error) {
    console.error("Error fetching Table 22:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch Table 22 data.",
      error: process.env.NODE_ENV === "development" ? error.message : undefined,
    });
  }
};
