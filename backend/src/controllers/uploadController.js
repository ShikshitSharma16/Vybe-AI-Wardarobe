import cloudinary from '../config/cloudinary.js';
import { imageUpload } from '../middleware/uploadMiddleware.js';

export const uploadGarmentImage = (req, res) => {
  imageUpload.single('image')(req, res, async (error) => {
    if (error) {
      return res.status(400).json({
        success: false,
        message: error.message,
      });
    }

    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: 'Please select an image',
      });
    }

    try {
      const result = await new Promise((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
          {
            folder: 'vybe/garments',
            resource_type: 'image',
          },
          (uploadError, uploadResult) => {
            if (uploadError) {
              reject(uploadError);
            } else {
              resolve(uploadResult);
            }
          }
        );

        stream.end(req.file.buffer);
      });

      res.status(201).json({
        success: true,
        message: 'Image uploaded successfully!',
        imageUrl: result.secure_url,
      });
    } catch (uploadError) {
      const statusCode = uploadError.http_code || uploadError.statusCode;
      const errorCode = uploadError.code;
      const errorMessage = uploadError.message || '';
      const isAuthenticationError =
        statusCode === 401 ||
        statusCode === 403 ||
        /auth|api key|signature|credential/i.test(errorMessage);
      const isConnectivityError =
        /ECONN|ENOTFOUND|ETIMEDOUT|network|socket/i.test(
          `${errorCode || ''} ${errorMessage}`
        );

      console.error('Cloudinary upload failed', {
        category: isAuthenticationError
          ? 'authentication'
          : isConnectivityError
            ? 'connectivity'
            : 'other',
        statusCode: statusCode || 'not provided',
        errorCode: errorCode || 'not provided',
      });

      return res.status(500).json({
        success: false,
        message: 'Image upload failed',
      });
    }
  });
};

