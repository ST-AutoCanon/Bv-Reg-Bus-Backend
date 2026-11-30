const T22D = require("../../../mongoSchemas/bus/T22D.js").default;

const getTable22DBySubmission = async ({ submissionId, userId }) => {
  const table = await T22D.findOne({
    submissionId,
    userId,
  }).lean();

  if (!table) {
    return null;
  }

  return {
    tableId: "T22D",
    submissionId: table.submissionId,
    completionPercentage: table.completionPercentage,
    status: table.status,
    data: table.data || {},
    createdAt: table.createdAt,
    updatedAt: table.updatedAt,
  };
};

module.exports = {
  getTable22DBySubmission,
};