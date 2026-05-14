const sharp = require("sharp");
const { v2: cloudinary } = require("cloudinary");

const CLOUDINARY_ENABLED = Boolean(
  process.env.CLOUDINARY_CLOUD_NAME &&
    process.env.CLOUDINARY_API_KEY &&
    process.env.CLOUDINARY_API_SECRET,
);
const FALLBACK_UPLOAD_BASE_URL = process.env.UPLOAD_BASE_URL || "https://storage.example.com";

if (CLOUDINARY_ENABLED) {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
  });
}

function base64ToBuffer(imageUri) {
  if (!imageUri) throw new Error("imageUri is required");
  const raw = imageUri.startsWith("data:") ? imageUri.split(",")[1] || "" : imageUri;
  return Buffer.from(raw, "base64");
}

async function compressImage(imageUri) {
  const input = base64ToBuffer(imageUri);
  return sharp(input).rotate().jpeg({ quality: 72, mozjpeg: true }).toBuffer();
}

async function uploadTaskPhoto({ taskId, workerId, imageUri }) {
  const compressedBuffer = await compressImage(imageUri);

  if (!CLOUDINARY_ENABLED) {
    return {
      url: `${FALLBACK_UPLOAD_BASE_URL.replace(/\/+$/, "")}/farm/tasks/${taskId}/workers/${workerId || "unknown"}/${Date.now()}.jpg`,
      provider: "mock-cdn",
      bytes: compressedBuffer.length,
    };
  }

  const dataUri = `data:image/jpeg;base64,${compressedBuffer.toString("base64")}`;
  const uploadResult = await cloudinary.uploader.upload(dataUri, {
    folder: `farm/tasks/${taskId}`,
    public_id: `${workerId || "worker"}-${Date.now()}`,
    resource_type: "image",
    overwrite: false,
  });

  return {
    url: uploadResult.secure_url,
    provider: "cloudinary",
    bytes: compressedBuffer.length,
  };
}

module.exports = {
  uploadTaskPhoto,
};
