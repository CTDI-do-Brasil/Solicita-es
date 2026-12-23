import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand, HeadBucketCommand, CreateBucketCommand } from '@aws-sdk/client-s3';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Configurações do MinIO S3 (via variáveis de ambiente, sem credenciais hardcoded)
const endpoint = process.env.MINIO_ENDPOINT || process.env.S3_ENDPOINT || 'http://localhost:9000';
const port = process.env.MINIO_PORT ? parseInt(process.env.MINIO_PORT, 10) : undefined;
const useSSL = process.env.MINIO_USE_SSL === 'true';
const accessKeyId = process.env.MINIO_ACCESS_KEY || process.env.S3_ACCESS_KEY || '';
const secretAccessKey = process.env.MINIO_SECRET_KEY || process.env.S3_SECRET_KEY || '';
const bucketName = process.env.MINIO_BUCKET || process.env.S3_BUCKET || 'notas-fiscais';

function buildMinioEndpoint(): string {
  let ep = endpoint;
  if (!ep.startsWith('http://') && !ep.startsWith('https://')) {
    ep = (useSSL ? 'https://' : 'http://') + ep;
  }
  if (port && !ep.includes(`:${port}`)) {
    try {
      const u = new URL(ep);
      u.port = String(port);
      return u.toString();
    } catch {
      return `${ep}:${port}`;
    }
  }
  return ep;
}

const s3Client = new S3Client({
  endpoint: buildMinioEndpoint(),
  region: 'us-east-1',
  credentials: {
    accessKeyId,
    secretAccessKey,
  },
  forcePathStyle: true, // Essencial para MinIO
});

// Pasta de contingência local se o MinIO estiver indisponível no ambiente de dev
const localUploadsDir = path.resolve(__dirname, '../public/uploads/invoices');
if (!fs.existsSync(localUploadsDir)) {
  fs.mkdirSync(localUploadsDir, { recursive: true });
}

const EXTENSION_CONTENT_TYPES: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.xml': 'application/xml',
  '.csv': 'text/csv',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

function inferContentTypeFromName(filename: string): string {
  const ext = path.extname(filename).toLowerCase();
  return EXTENSION_CONTENT_TYPES[ext] || 'application/octet-stream';
}

function resolveSafeLocalPath(key: string): string {
  if (!key.startsWith('local:')) {
    throw new Error('Chave de arquivo local inválida.');
  }
  const rawName = key.slice('local:'.length);
  if (
    !rawName ||
    rawName.includes('\0') ||
    rawName.includes('/') ||
    rawName.includes('\\') ||
    rawName.includes('..') ||
    path.basename(rawName) !== rawName
  ) {
    throw new Error('Nome de arquivo inválido.');
  }
  const resolved = path.resolve(localUploadsDir, rawName);
  const expectedPrefix = localUploadsDir.endsWith(path.sep)
    ? localUploadsDir
    : localUploadsDir + path.sep;
  if (!resolved.startsWith(expectedPrefix)) {
    throw new Error('Caminho de arquivo fora do diretório permitido.');
  }
  return resolved;
}

function validateS3Key(key: string): string {
  if (
    !key ||
    typeof key !== 'string' ||
    key.includes('\0') ||
    key.includes('..') ||
    key.includes('\\') ||
    !key.startsWith('invoices/')
  ) {
    throw new Error('Chave de objeto S3/MinIO inválida.');
  }
  return key;
}

let bucketEnsured = false;
async function ensureBucket() {
  if (bucketEnsured) return;
  try {
    await s3Client.send(new HeadBucketCommand({ Bucket: bucketName }));
    bucketEnsured = true;
  } catch {
    try {
      await s3Client.send(new CreateBucketCommand({ Bucket: bucketName }));
      bucketEnsured = true;
      console.log(`[MinIO] Bucket '${bucketName}' verificado/criado com sucesso.`);
    } catch (createErr: any) {
      console.warn(`[MinIO] Aviso ao verificar/criar bucket '${bucketName}':`, createErr.message);
    }
  }
}

export async function uploadToMinio(
  fileBuffer: Buffer,
  originalFilename: string,
  contentType: string,
  requestId: string
): Promise<{ key: string; url: string; size: number }> {
  const safeRequestId = String(requestId || 'unknown').replace(/[^a-zA-Z0-9_-]/g, '_');
  const sanitizedName = path.basename(originalFilename).replace(/[^a-zA-Z0-9._-]/g, '_');
  const safeContentType = inferContentTypeFromName(sanitizedName) !== 'application/octet-stream'
    ? inferContentTypeFromName(sanitizedName)
    : (contentType || 'application/octet-stream');
  const key = `invoices/${safeRequestId}/${Date.now()}_${sanitizedName}`;

  try {
    await ensureBucket();
    await s3Client.send(new PutObjectCommand({
      Bucket: bucketName,
      Key: key,
      Body: fileBuffer,
      ContentType: safeContentType,
    }));
    console.log(`[MinIO] Arquivo enviado com sucesso ao MinIO: ${key} (${fileBuffer.length} bytes)`);
    return {
      key,
      url: `/api/invoices/file?key=${encodeURIComponent(key)}&name=${encodeURIComponent(originalFilename)}`,
      size: fileBuffer.length,
    };
  } catch (err: any) {
    console.warn(`[MinIO] MinIO inacessível no momento (${err.message}). Armazenando em contingência local.`);
    const localFilename = `${Date.now()}_${sanitizedName}`;
    const localFilePath = resolveSafeLocalPath(`local:${localFilename}`);
    fs.writeFileSync(localFilePath, fileBuffer);
    return {
      key: `local:${localFilename}`,
      url: `/api/invoices/file?key=${encodeURIComponent(`local:${localFilename}`)}&name=${encodeURIComponent(originalFilename)}`,
      size: fileBuffer.length,
    };
  }
}

export async function getFromMinio(key: string): Promise<{ stream?: any; buffer?: Buffer; contentType?: string }> {
  if (typeof key !== 'string' || !key) {
    throw new Error('Chave do arquivo inválida.');
  }

  if (key.startsWith('local:')) {
    const localFilePath = resolveSafeLocalPath(key);
    if (fs.existsSync(localFilePath)) {
      const buffer = fs.readFileSync(localFilePath);
      return {
        buffer,
        contentType: inferContentTypeFromName(localFilePath),
      };
    }
    throw new Error('Arquivo de contingência local não encontrado.');
  }

  const safeKey = validateS3Key(key);
  try {
    const res = await s3Client.send(new GetObjectCommand({
      Bucket: bucketName,
      Key: safeKey,
    }));
    return {
      stream: res.Body,
      contentType: res.ContentType,
    };
  } catch (err: any) {
    console.error(`[MinIO] Erro ao recuperar arquivo ${safeKey}:`, err.message);
    throw err;
  }
}

export async function deleteFromMinio(key: string): Promise<boolean> {
  if (typeof key !== 'string' || !key) {
    return false;
  }

  if (key.startsWith('local:')) {
    const localFilePath = resolveSafeLocalPath(key);
    if (fs.existsSync(localFilePath)) {
      fs.unlinkSync(localFilePath);
    }
    return true;
  }

  const safeKey = validateS3Key(key);
  try {
    await s3Client.send(new DeleteObjectCommand({
      Bucket: bucketName,
      Key: safeKey,
    }));
    return true;
  } catch (err: any) {
    console.error(`[MinIO] Erro ao remover arquivo ${safeKey}:`, err.message);
    return false;
  }
}
