export interface CloudinaryUploadResult {
  secureUrl: string;
  resourceType: 'image' | 'video' | 'raw';
  format?: string;
  duration?: number;
  width?: number;
  height?: number;
}

export function uploadToCloudinary(
  file: File,
  cloudName: string,
  uploadPreset: string,
  folder: string,
  resourceType: 'image' | 'video' | 'auto' = 'auto',
  onProgress?: (percent: number) => void
): Promise<CloudinaryUploadResult> {
  return new Promise((resolve, reject) => {
    const cleanCloudName = cloudName.trim();
    const cleanPreset = uploadPreset.trim();
    const cleanFolder = folder.trim();

    if (!cleanCloudName || !cleanPreset) {
      reject(new Error('يرجى إدخال Cloud Name و Upload Preset أولاً في إعدادات Cloudinary.'));
      return;
    }

    const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cleanCloudName)}/${resourceType}/upload`;
    const formData = new FormData();
    formData.append('file', file);
    formData.append('upload_preset', cleanPreset);
    if (cleanFolder) {
      formData.append('folder', cleanFolder);
    }

    const xhr = new XMLHttpRequest();
    xhr.open('POST', endpoint, true);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        const pct = Math.round((event.loaded / event.total) * 100);
        onProgress(pct);
      }
    };

    xhr.onload = () => {
      try {
        const data = JSON.parse(xhr.responseText);
        if (xhr.status >= 200 && xhr.status < 300 && data.secure_url) {
          resolve({
            secureUrl: data.secure_url,
            resourceType: data.resource_type || 'image',
            format: data.format,
            duration: data.duration,
            width: data.width,
            height: data.height,
          });
        } else {
          const msg = data?.error?.message || `فشل الرفع إلى Cloudinary (${xhr.status})`;
          reject(new Error(msg));
        }
      } catch {
        reject(new Error('تعذر قراءة استجابة Cloudinary. تأكد من Cloud Name و Upload Preset.'));
      }
    };

    xhr.onerror = () => {
      reject(new Error('حدث خطأ في الاتصال أثناء الرفع إلى Cloudinary.'));
    };

    xhr.send(formData);
  });
}
