import imageCompression from 'browser-image-compression';

export async function compressDriverPhoto(file: File): Promise<File> {
  const options = {
    maxSizeMB: 0.18, // Hard cap under 180 KB for 4G/Edge highways
    maxWidthOrHeight: 1280, // Crisp enough to read Bolt Seal & POD stamps
    useWebWorker: true,
    fileType: 'image/jpeg',
  };
  return await imageCompression(file, options);
}

export async function fileToCompressedDataUrl(file: File): Promise<{
  dataUrl: string;
  sizeKb: number;
}> {
  const compressed = await compressDriverPhoto(file);
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to read compressed photo'));
    reader.readAsDataURL(compressed);
  });
  return {
    dataUrl,
    sizeKb: Math.round(compressed.size / 1024),
  };
}
