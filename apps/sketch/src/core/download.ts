/** The file extension for a generated picture. Hosted models often answer with JPEG or WebP. */
export const extension = (image: string) =>
  image.startsWith('data:image/jpeg') ? 'jpg' : image.startsWith('data:image/webp') ? 'webp' : 'png'
