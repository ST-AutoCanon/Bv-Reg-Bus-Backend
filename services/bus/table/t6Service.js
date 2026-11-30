const T6 = require("../../../mongoSchemas/bus/T6.js").default;

const getTable6BySubmission = async ({ submissionId, userId }) => {
  const table = await T6.findOne({
    submissionId,
    userId,
  }).lean();

  if (!table) {
    return null;
  }

  return {
    tableId: "T6",
    submissionId: table.submissionId,
    completionPercentage: table.completionPercentage,
    status: table.status,
    data: table.data || {},
    createdAt: table.createdAt,
    updatedAt: table.updatedAt,
  };
};

module.exports = {
  getTable6BySubmission,
};
