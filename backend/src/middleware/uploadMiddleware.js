import multer from 'multer';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export const MAX_AUDIO_BYTES = 4 * 1024 * 1024; // 4 MB

const AUDIO_MIME_ALIASES = Object.freeze({
  'audio/mp4': 'audio/mp4',
  'audio/m4a': 'audio/m4a',
  'audio/x-m4a': 'audio/m4a',
  'audio/aac': 'audio/aac',
  'audio/x-aac': 'audio/aac',
  'audio/mpeg': 'audio/mpeg',
  'audio/mp3': 'audio/mp3',
  'audio/wav': 'audio/wav',
  'audio/x-wav': 'audio/wav',
  'audio/wave': 'audio/wav',
  'audio/webm': 'audio/webm',
  'audio/ogg': 'audio/ogg',
  'audio/flac': 'audio/flac',
  'audio/aiff': 'audio/aiff',
});

export const ALLOWED_AUDIO_TYPES = Object.freeze([
  'audio/mp4',
  'audio/m4a',
  'audio/aac',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/webm',
  'audio/ogg',
  'audio/flac',
  'audio/aiff',
]);

/**
 * Strips MIME parameters (such as ';codecs=opus') and maps common client aliases
 * onto the canonical Gemini-supported audio MIME type, or returns null if unsupported.
 */
export const normalizeAudioMimeType = (mimeType) => {
  const baseMime = String(mimeType || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  return AUDIO_MIME_ALIASES[baseMime] || null;
};

/**
 * Shared Multer memory-storage uploader for garment images and outfit feedback photos.
 */
export const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_IMAGE_BYTES,
  },
  fileFilter: (req, file, cb) => {
    if (ALLOWED_IMAGE_TYPES.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Only JPEG, PNG, and WebP images are allowed'));
    }
  },
});

/**
 * Ephemeral Multer memory-storage uploader for short voice clips.
 * Keeps audio solely in RAM, caps size at 4 MB, and enforces supported audio MIME types.
 */
export const audioUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_AUDIO_BYTES,
    files: 1,
  },
  fileFilter: (req, file, cb) => {
    if (normalizeAudioMimeType(file?.mimetype)) {
      cb(null, true);
    } else {
      const error = new Error(
        'Unsupported audio format. Allowed formats: M4A, MP4, AAC, MP3, WAV, WebM, OGG, FLAC, AIFF.'
      );
      error.statusCode = 415;
      error.code = 'UNSUPPORTED_AUDIO_MIME';
      cb(error);
    }
  },
});

