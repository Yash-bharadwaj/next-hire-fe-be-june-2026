import path from "path";

/** Where uploaded files are kept when they aren't on S3. */
export const uploadsRoot = process.env.UPLOADS_DIR || path.join(__dirname, "../../uploads");
