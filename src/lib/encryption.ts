import crypto from 'crypto';

// The encryption key should be stored in environment variables as a hex string
const HEX_ENCRYPTION_KEY = process.env.ENCRYPTION_KEY;

// Convert hex key to Buffer for use with crypto functions
function getEncryptionKey(): Buffer | null {
  if (!HEX_ENCRYPTION_KEY) {
    console.warn('Warning: ENCRYPTION_KEY is not set in environment variables');
    return null;
  }

  try {
    // Convert hex string to Buffer
    const keyBuffer = Buffer.from(HEX_ENCRYPTION_KEY, 'hex');

    // Check if the buffer is exactly 32 bytes (256 bits) for AES-256
    if (keyBuffer.length !== 32) {
      console.warn(
        `Warning: ENCRYPTION_KEY must be 32 bytes (64 hex chars) when decoded. Got ${keyBuffer.length} bytes instead.`,
      );
      return null;
    }

    return keyBuffer;
  } catch (error) {
    console.warn('Warning: Failed to decode ENCRYPTION_KEY from hex', error);
    return null;
  }
}

interface EncryptionResult {
  encryptedData: string; // Base64 encoded encrypted data
  iv: string; // Base64 encoded initialization vector
  tag: string; // Base64 encoded authentication tag
}

/**
 * Encrypts data using AES-256-GCM
 * @param data - The plaintext data to encrypt
 * @returns Object containing the encrypted data, IV and authentication tag (all base64 encoded)
 */
export function encrypt(data: string): EncryptionResult {
  const key = getEncryptionKey();

  if (!key) {
    throw new Error('Encryption key is invalid or not set');
  }

  // Generate a random IV for each encryption
  // 12 bytes is the standard AES-GCM nonce size and is the most compatible across implementations
  const iv = crypto.randomBytes(12);

  // Create cipher using AES-256-GCM
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);

  // Encrypt the data
  let encrypted = cipher.update(data, 'utf8', 'base64');
  encrypted += cipher.final('base64');

  // Get the authentication tag
  const tag = cipher.getAuthTag();

  return {
    encryptedData: encrypted,
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
  };
}

/**
 * Decrypts data that was encrypted using AES-256-GCM
 * @param encryptedData - The encrypted data (base64 encoded)
 * @param iv - The initialization vector used for encryption (base64 encoded)
 * @param tag - The authentication tag (base64 encoded)
 * @returns The decrypted plaintext
 */
export function decrypt(encryptedData: string, iv: string, tag: string): string {
  const key = getEncryptionKey();

  if (!key) {
    throw new Error('Encryption key is invalid or not set');
  }

  // Create decipher
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64'));

  // Set authentication tag
  decipher.setAuthTag(Buffer.from(tag, 'base64'));

  // Decrypt the data
  let decrypted = decipher.update(encryptedData, 'base64', 'utf8');
  decrypted += decipher.final('utf8');

  return decrypted;
}
