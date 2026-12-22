import "server-only";
import {
  CopyObjectCommand,
  DeleteObjectCommand,
  DeleteObjectsCommand,
  ListObjectsV2Command,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

/*
 * Private Cloudflare R2 bucket, reached through its S3-compatible API.
 * Credentials are read only here, on the server, at request time, so builds
 * pass without them:
 *   R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET
 * They never reach the browser. For uploads the server signs a short-lived
 * URL that allows a single PUT of one object; the bucket itself stays private.
 */

function config() {
  const accountId = process.env.R2_ACCOUNT_ID?.trim();
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
  const bucket = process.env.R2_BUCKET?.trim();
  if (!accountId || !accessKeyId || !secretAccessKey || !bucket) return null;
  return { accountId, accessKeyId, secretAccessKey, bucket };
}

export function isR2Configured() {
  return config() !== null;
}

/** Thrown while the R2 environment variables aren't set. */
export class R2NotConfiguredError extends Error {
  constructor() {
    super("File storage (Cloudflare R2) isn't set up yet.");
    this.name = "R2NotConfiguredError";
  }
}

function client() {
  const c = config();
  if (!c) throw new R2NotConfiguredError();
  const s3 = new S3Client({
    region: "auto",
    endpoint: `https://${c.accountId}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: c.accessKeyId, secretAccessKey: c.secretAccessKey },
    // Don't add checksum headers the browser's presigned PUT wouldn't send.
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
  return { s3, bucket: c.bucket };
}

/** A URL that lets the browser PUT exactly this object, valid for `expiresIn` seconds. */
export async function presignUpload(key: string, contentType: string, expiresIn = 900) {
  const { s3, bucket } = client();
  return getSignedUrl(s3, new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: contentType }), { expiresIn });
}

/** Size and type of an object, or null if it doesn't exist. */
export async function headObject(key: string) {
  const { s3, bucket } = client();
  try {
    const r = await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
    return { size: r.ContentLength ?? 0, contentType: r.ContentType ?? "" };
  } catch (err) {
    if (err instanceof S3ServiceException && (err.$metadata.httpStatusCode === 404 || err.name === "NotFound")) return null;
    throw err;
  }
}

export async function getObjectBytes(key: string): Promise<Uint8Array> {
  const { s3, bucket } = client();
  const r = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  if (!r.Body) throw new Error("Empty object body");
  return r.Body.transformToByteArray();
}

/** Deleting a missing object is not an error. */
export async function deleteObject(key: string) {
  const { s3, bucket } = client();
  await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
}

/** Writes an object from the server. `metadata` becomes x-amz-meta-* headers (read by Cloudflare AI Search). */
export async function putObject(key: string, body: string | Uint8Array, contentType: string, metadata?: Record<string, string>) {
  const { s3, bucket } = client();
  await s3.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: contentType, Metadata: metadata }));
}

/** Replaces an object's custom metadata in place (R2 copies the object onto itself). */
export async function setObjectMetadata(key: string, contentType: string, metadata: Record<string, string>) {
  const { s3, bucket } = client();
  await s3.send(
    new CopyObjectCommand({
      Bucket: bucket,
      Key: key,
      CopySource: `${bucket}/${key.split("/").map(encodeURIComponent).join("/")}`,
      MetadataDirective: "REPLACE",
      ContentType: contentType,
      Metadata: metadata,
    }),
  );
}

/** Deletes every object whose key starts with `prefix` (e.g. a resource's folder). */
export async function deletePrefix(prefix: string) {
  if (!prefix.endsWith("/")) throw new Error("deletePrefix needs a folder (ending in /)");
  const { s3, bucket } = client();
  let token: string | undefined;
  do {
    const page = await s3.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken: token }));
    const keys = (page.Contents ?? []).flatMap((o) => (o.Key ? [{ Key: o.Key }] : []));
    if (keys.length) await s3.send(new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: keys, Quiet: true } }));
    token = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (token);
}

/** A URL that lets the browser view this one object inline, valid for `expiresIn` seconds. */
export async function presignDownload(key: string, contentType: string, fileName: string, expiresIn = 300, attachment = false) {
  const { s3, bucket } = client();
  const safe = fileName.replace(/[^\w.\- ]+/g, "_");
  return getSignedUrl(
    s3,
    new GetObjectCommand({
      Bucket: bucket,
      Key: key,
      ResponseContentType: contentType,
      ResponseContentDisposition: `${attachment ? "attachment" : "inline"}; filename="${safe}"`,
    }),
    { expiresIn },
  );
}
