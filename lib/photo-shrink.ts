// A phone's photo made smaller (and JPEG) in the browser before it is uploaded: quicker on a weak signal, well within
// the reader's limit, and under the size a server route takes. Browser only.
export async function shrinkPhoto(file: File, maxSide = 2000): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * k);
    canvas.height = Math.round(bmp.height * k);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    return await new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error("no image"))), "image/jpeg", 0.85));
  } catch {
    if (["image/jpeg", "image/png", "image/webp"].includes(file.type)) return file;
    throw new Error(`${file.name} is not a photo this phone can open.`);
  }
}
