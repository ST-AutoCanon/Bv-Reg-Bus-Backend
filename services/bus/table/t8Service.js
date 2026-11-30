const T8 = require("../../../mongoSchemas/bus/T8.js").default;

const getTable8BySubmission = async ({ submissionId, userId }) => {
  const table = await T8.findOne({
    submissionId,
    userId,
  }).lean();

  if (!table) {
    return null;
  }

  return {
    tableId: "T8",
    submissionId: table.submissionId,
    completionPercentage: table.completionPercentage,
    status: table.status,
    data: table.data || {},
    createdAt: table.createdAt,
    updatedAt: table.updatedAt,
  };
};

module.exports = {
  getTable8BySubmission,
};
