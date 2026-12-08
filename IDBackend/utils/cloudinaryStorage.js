import { pipeline } from 'node:stream';

// Multer's storage interface keeps the same file metadata consumed by the routes.
export class CloudinaryStorage {
  constructor({ cloudinary, params, includeUploadMetadata = false }) {
    this.cloudinary = cloudinary;
    this.params = params;
    this.includeUploadMetadata = includeUploadMetadata;
  }

  _handleFile(_request, file, callback) {
    let finished = false;
    const complete = (error, upload) => {
      if (finished) return;
      finished = true;
      if (error) return callback(error);
      if (!upload?.secure_url || !upload.public_id) return callback(new Error('Image upload returned incomplete metadata.'));
      callback(null, { path: upload.secure_url, size: upload.bytes, filename: upload.public_id, ...(this.includeUploadMetadata ? {uploadMetadata: upload} : {}) });
    };

    try {
      const destination = this.cloudinary.uploader.upload_stream(this.params, complete);
      pipeline(file.stream, destination, error => {
        if (error) complete(error);
      });
    } catch (error) {
      complete(error);
    }
  }

  _removeFile(_request, file, callback) {
    this.cloudinary.uploader.destroy(file.filename, { invalidate: true }, callback);
  }
}
