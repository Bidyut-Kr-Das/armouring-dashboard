// Invoice photos of drum material arrivals (guide of 23-Dec-26, 7.5): in the private Vercel Blob store as the factory
// photos are (lib/factory/photos.ts), opened only through /api/purchase/drum/invoice, which checks Purchase access. The
// path is stored on the receipt, never the store's own address.
import { PHOTO_MAX_BYTES, PHOTO_TYPES, photoInfo } from "../factory/photos.ts";

export const INVOICE_PREFIX = "purchase/drum-invoice/";
export const isInvoicePath = (pathname: string) => /^purchase\/drum-invoice\/[\w.-]+$/.test(pathname);

/** The photo is in the store, under the invoice folder, a picture of an allowed type and size. */
export async function invoicePhotoOk(pathname: string) {
  if (!isInvoicePath(pathname)) return false;
  const info = await photoInfo(pathname);
  return !!info && info.size <= PHOTO_MAX_BYTES && (PHOTO_TYPES as readonly string[]).includes(info.contentType);
}
