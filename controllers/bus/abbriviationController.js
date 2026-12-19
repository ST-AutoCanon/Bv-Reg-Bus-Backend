const fs = require("fs");
const path = require("path");

const abbreviationFilePath = path.join(
  __dirname,
  "../../data/config/abbrivation.json",
);


/*
|--------------------------------------------------------------------------
| READ ABBREVIATION DATA
|--------------------------------------------------------------------------
*/

const getAbbreviationData = () => {
  const fileContent = fs.readFileSync(abbreviationFilePath, "utf8");
  return JSON.parse(fileContent);
};

/*
|--------------------------------------------------------------------------
| GET ALL ABBREVIATIONS
|--------------------------------------------------------------------------
| GET /api/bus/abbreviations
|--------------------------------------------------------------------------
*/

exports.getAbbreviationsController = async (req, res) => {
  try {
    const abbreviationData = getAbbreviationData();

    return res.status(200).json({
      success: true,
      message: "Abbreviation data fetched successfully",
      data: abbreviationData,
    });
  } catch (error) {
    console.error("Get Abbreviations Error:", error);

    return res.status(500).json({
      success: false,
      message: error.message || "Failed to fetch abbreviation data",
    });
  }
};

/*
|--------------------------------------------------------------------------
| GET ABBREVIATIONS BY CATEGORY
|--------------------------------------------------------------------------
| GET /api/bus/abbreviations/:category
|--------------------------------------------------------------------------
*/

exports.getAbbreviationsByCategoryController = async (req, res) => {
  try {
    const { category } = req.params;

    const allowedCategories = ["abbreviations", "units", "technical_codes"];

    if (!allowedCategories.includes(category)) {
      return res.status(400).json({
        success: false,
        message: "Invalid abbreviation category",
      });
    }

    const abbreviationData = getAbbreviationData();
    const categoryData = abbreviationData[category];

    if (!categoryData) {
      return res.status(404).json({
        success: false,
        message: "Abbreviation category not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Abbreviation data fetched successfully",
      data: categoryData,
    });
  } catch (error) {
    console.error("Get Abbreviations By Category Error:", error);

    return res.status(500).json({
      success: false,
      message: error.message || "Failed to fetch abbreviation data",
    });
  }
};
