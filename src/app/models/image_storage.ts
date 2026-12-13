import { supabase } from '../../lib/supabase';

function dataUriToArrayBuffer(dataUri: string): { bytes: ArrayBuffer; mimeType: string; extension: string } {
  const match = /^data:([^;]+);base64,(.+)$/.exec(dataUri);
  if (!match) throw new Error('Selected image is not a valid local image data URI.');
  const mimeType = match[1] || 'image/jpeg';
  const binary = globalThis.atob(match[2]);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  const extension = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
  return { bytes: bytes.buffer, mimeType, extension };
}

export async function uploadSelectedImageAsync(
  selectedUri: string,
  folder: 'profile' | 'providers' | 'products',
  ownerId: string,
): Promise<string> {
  if (!selectedUri) return '';
  if (/^https?:\/\//i.test(selectedUri)) return selectedUri;
  if (!supabase) throw new Error('Supabase is not configured.');

  const { bytes, mimeType, extension } = dataUriToArrayBuffer(selectedUri);
  const unique = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${extension}`;
  const path = `${folder}/${ownerId}/${unique}`;
  const { data, error } = await supabase.storage
    .from('app-images')
    .upload(path, bytes, { contentType: mimeType, cacheControl: '3600', upsert: false });
  if (error || !data) throw new Error(`Unable to upload image (${error?.message ?? 'No upload result'}).`);

  const { data: publicUrl } = supabase.storage.from('app-images').getPublicUrl(data.path);
  if (!publicUrl.publicUrl) throw new Error('Uploaded image URL could not be created.');
  return publicUrl.publicUrl;
}
