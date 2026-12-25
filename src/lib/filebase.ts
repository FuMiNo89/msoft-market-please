import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { Env } from './types';

export function getFilebaseClient(env: Env): S3Client {
  return new S3Client({
    endpoint: env.FILEBASE_ENDPOINT || 'https://s3.filebase.io',
    region: 'auto',
    credentials: {
      accessKeyId: env.FILEBASE_ACCESS_KEY,
      secretAccessKey: env.FILEBASE_SECRET_KEY,
    },
  });
}

export async function uploadFile(
  env: Env,
  key: string,
  body: ArrayBuffer | Uint8Array,
  contentType?: string
): Promise<void> {
  const client = getFilebaseClient(env);
  await client.send(
    new PutObjectCommand({
      Bucket: env.FILEBASE_BUCKET,
      Key: key,
      Body: body,
      ContentType: contentType,
    })
  );
}

export async function deleteFile(env: Env, key: string): Promise<void> {
  const client = getFilebaseClient(env);
  await client.send(
    new DeleteObjectCommand({
      Bucket: env.FILEBASE_BUCKET,
      Key: key,
    })
  );
}

export async function getDownloadUrl(
  env: Env,
  key: string,
  expiresInSeconds = 3600
): Promise<string> {
  const client = getFilebaseClient(env);
  const command = new GetObjectCommand({
    Bucket: env.FILEBASE_BUCKET,
    Key: key,
  });
  return await getSignedUrl(client, command, { expiresIn: expiresInSeconds });
}
