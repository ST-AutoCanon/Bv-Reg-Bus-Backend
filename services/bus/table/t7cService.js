const T7C = require("../../../mongoSchemas/bus/T7C.js").default;

const getTable7CBySubmission = async ({ submissionId, userId }) => {
  const table = await T7C.findOne({
    submissionId,
    userId,
  }).lean();

  if (!table) {
    return null;
  }

  return {
    tableId: "T7C",
    submissionId: table.submissionId,
    completionPercentage: table.completionPercentage,
    status: table.status,
    data: table.data || {},
    createdAt: table.createdAt,
    updatedAt: table.updatedAt,
  };
};

module.exports = {
  getTable7CBySubmission,
};
