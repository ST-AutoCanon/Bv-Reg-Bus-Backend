const T13 = require("../../../mongoSchemas/bus/T13.js").default;

const getTable13BySubmission = async ({ submissionId, userId }) => {
  const table = await T13.findOne({
    submissionId,
    userId,
  }).lean();

  if (!table) {
    return null;
  }

  return {
    tableId: "T13",
    submissionId: table.submissionId,
    completionPercentage: table.completionPercentage,
    status: table.status,
    data: table.data || {},
    createdAt: table.createdAt,
    updatedAt: table.updatedAt,
  };
};

module.exports = {
  getTable13BySubmission,
};
