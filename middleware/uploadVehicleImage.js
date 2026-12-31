
const multer = require("multer");
const path = require("path");
const fs = require("fs");

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    let uploadDir;

    if (file.fieldname === "vehicleImage") {
      uploadDir = path.join(__dirname, "../uploads/vehicleimage");
    } else if (file.fieldname === "profilePhoto") {
      uploadDir = path.join(__dirname, "../uploads/profile");
    } else {
      return cb(new Error("Invalid image field"));
    }

    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }

    cb(null, uploadDir);
  },

  filename: (req, file, cb) => {
    const prefix =
      file.fieldname === "profilePhoto" ? "profile" : "vehicle";

    const uniqueName =
      `${prefix}-${Date.now()}-${Math.round(Math.random() * 1e9)}` +
      path.extname(file.originalname).toLowerCase();

    cb(null, uniqueName);
  },
});

const fileFilter = (req, file, cb) => {
  const allowedTypes = ["image/jpeg", "image/png", "image/webp"];

  if (allowedTypes.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new Error("Only JPG, PNG, and WEBP images are allowed"));
  }
};

const uploadVehicleImage = multer({
  storage,
  fileFilter,
  limits: {
    files: 2,
    fileSize: 5 * 1024 * 1024,
  },
});

module.exports = uploadVehicleImage;
