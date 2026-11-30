const T5 = require("../../../mongoSchemas/bus/T5.js").default;

const getTable5BySubmission = async ({ submissionId, userId }) => {
  const table = await T5.findOne({
    submissionId,
    userId,
  }).lean();

  if (!table) {
    return null;
  }

  return {
    tableId: "T5",
    submissionId: table.submissionId,
    completionPercentage: table.completionPercentage,
    status: table.status,
    data: table.data || {},
    createdAt: table.createdAt,
    updatedAt: table.updatedAt,
  };
};

module.exports = {
  getTable5BySubmission,
};
