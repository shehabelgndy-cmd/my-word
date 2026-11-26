import React, { useCallback, useEffect, useState } from 'react';
import {
  X,
  Upload,
  Image as ImageIcon,
  Film,
  Music,
  Cloud,
  Settings,
  Trash2,
  ArrowUp,
  ArrowDown,
  LogOut,
  Check,
  Eye,
  EyeOff,
  Edit3,
  Plus,
  Loader2,
  Play,
  Pause,
  Lock,
} from 'lucide-react';
import { uploadToCloudinary } from '../utils/cloudinary';
import type {
  AspectRatioType,
  CloudinaryConfig,
  MediaType,
  MomentItem,
  SiteSettings,
  SongItem,
} from '../types';

interface AdminDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  adminToken: string | null;
  onTokenChange: (token: string | null) => void;
  onDataChanged: () => void;
  initialSettings: SiteSettings;
}

type AdminTab = 'moments' | 'songs' | 'cloudinary' | 'settings';

export const AdminDrawer: React.FC<AdminDrawerProps> = ({
  isOpen,
  onClose,
  adminToken,
  onTokenChange,
  onDataChanged,
  initialSettings,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('moments');
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Auth status & login state
  const [statusLoading, setStatusLoading] = useState(false);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // Admin workspace data
  const [moments, setMoments] = useState<MomentItem[]>([]);
  const [songs, setSongs] = useState<SongItem[]>([]);
  const [cloudConfig, setCloudConfig] = useState<CloudinaryConfig>({
    cloudName: '',
    uploadPreset: '',
    folder: 'our-story',
  });
  const [settingsForm, setSettingsForm] = useState<SiteSettings>(initialSettings);

  // Saving flags
  const [savingCloud, setSavingCloud] = useState(false);
  const [savingMoment, setSavingMoment] = useState(false);
  const [savingSong, setSavingSong] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);

  // Moment upload / add state
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaUrlInput, setMediaUrlInput] = useState('');
  const [mediaTypeInput, setMediaTypeInput] = useState<MediaType>('image');
  const [aspectInput, setAspectInput] = useState<AspectRatioType>('portrait');
  const [captionInput, setCaptionInput] = useState('');
  const [hintInput, setHintInput] = useState('');
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);

  // Moment inline edit state
  const [editingMomentId, setEditingMomentId] = useState<string | null>(null);
  const [editCaption, setEditCaption] = useState('');
  const [editHint, setEditHint] = useState('');
  const [editAspect, setEditAspect] = useState<AspectRatioType>('portrait');

  // Song upload / add state
  const [songFile, setSongFile] = useState<File | null>(null);
  const [songUrlInput, setSongUrlInput] = useState('');
  const [songTitleInput, setSongTitleInput] = useState('');
  const [songArtistInput, setSongArtistInput] = useState('');
  const [songUploadProgress, setSongUploadProgress] = useState<number | null>(null);
  const [previewAudioUrl, setPreviewAudioUrl] = useState<string | null>(null);

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    setStatusMessage({ type, text });
    window.setTimeout(() => {
      setStatusMessage((curr) => (curr?.text === text ? null : curr));
    }, 4500);
  }, []);

  const authHeaders = useCallback(
    (token: string) => ({
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    }),
    []
  );

  const loadAdminState = useCallback(
    async (token: string) => {
      try {
        const res = await fetch('/api/admin/state', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.status === 401) {
          onTokenChange(null);
          return;
        }
        if (!res.ok) throw new Error('تعذر تحميل بيانات لوحة التحكم.');
        const data = await res.json();
        setMoments(Array.isArray(data.moments) ? data.moments : []);
        setSongs(Array.isArray(data.songs) ? data.songs : []);
        if (data.settings) setSettingsForm(data.settings);
        if (data.cloudinaryConfig) setCloudConfig(data.cloudinaryConfig);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'حدث خطأ أثناء التحميل.';
        showToast('error', msg);
      }
    },
    [onTokenChange, showToast]
  );

  // Check admin auth status when full-screen panel opens
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;

    const checkStatus = async () => {
      setStatusLoading(true);
      try {
        const headers: Record<string, string> = {};
        if (adminToken) headers.Authorization = `Bearer ${adminToken}`;
        const res = await fetch('/api/admin/status', { headers });
        if (!res.ok) throw new Error('تعذر الاتصال بالخادم.');
        const data = await res.json();
        if (cancelled) return;
        setNeedsSetup(Boolean(data.needsSetup));
        if (data.authenticated && adminToken) {
          await loadAdminState(adminToken);
        } else if (!data.authenticated && adminToken) {
          onTokenChange(null);
        }
      } catch (err) {
        if (!cancelled) {
          showToast('error', err instanceof Error ? err.message : 'خطأ في الاتصال.');
        }
      } finally {
        if (!cancelled) setStatusLoading(false);
      }
    };

    checkStatus();
    return () => {
      cancelled = true;
    };
  }, [isOpen, adminToken, loadAdminState, onTokenChange, showToast]);

  // Close on Escape
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwordInput.trim()) return;
    setAuthSubmitting(true);
    try {
      const endpoint = needsSetup ? '/api/admin/setup' : '/api/admin/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: passwordInput.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast('error', data?.error || 'كلمة المرور غير صحيحة.');
        return;
      }
      setPasswordInput('');
      setNeedsSetup(false);
      onTokenChange(data.token);
      await loadAdminState(data.token);
    } catch {
      showToast('error', 'تعذر التحقق من كلمة المرور.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogout = () => {
    onTokenChange(null);
    setPasswordInput('');
    setMoments([]);
    setSongs([]);
  };

  const handleSaveCloudinary = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setSavingCloud(true);
    try {
      const res = await fetch('/api/admin/cloudinary', {
        method: 'PUT',
        headers: authHeaders(adminToken),
        body: JSON.stringify(cloudConfig),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast('error', data?.error || 'فشل حفظ إعدادات Cloudinary.');
        return;
      }
      setCloudConfig(data.cloudinaryConfig);
      showToast('success', 'تم حفظ إعدادات Cloudinary بنجاح.');
    } catch {
      showToast('error', 'حدث خطأ أثناء الحفظ.');
    } finally {
      setSavingCloud(false);
    }
  };

  const handleMediaFileSelect = (file: File | null) => {
    if (!file) return;
    setMediaFile(file);
    setMediaTypeInput(file.type.startsWith('video/') ? 'video' : 'image');
  };

  const handleAddMoment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;

    let finalUrl = mediaUrlInput.trim();
    let finalType: MediaType = mediaTypeInput;
    setSavingMoment(true);

    try {
      if (mediaFile) {
        if (!cloudConfig.cloudName.trim() || !cloudConfig.uploadPreset.trim()) {
          showToast('error', 'أدخل Cloud Name و Upload Preset أولاً من تبويب Cloudinary.');
          setActiveTab('cloudinary');
          setSavingMoment(false);
          return;
        }
        setUploadProgress(0);
        const res = await uploadToCloudinary(
          mediaFile,
          cloudConfig.cloudName,
          cloudConfig.uploadPreset,
          cloudConfig.folder,
          mediaFile.type.startsWith('video/') ? 'video' : 'image',
          (pct) => setUploadProgress(pct)
        );
        finalUrl = res.secureUrl;
        finalType = res.resourceType === 'video' ? 'video' : 'image';
      }

      if (!finalUrl) {
        showToast('error', 'يرجى اختيار ملف للرفع أو وضع رابط Cloudinary.');
        setSavingMoment(false);
        return;
      }

      const apiRes = await fetch('/api/admin/moments', {
        method: 'POST',
        headers: authHeaders(adminToken),
        body: JSON.stringify({
          mediaUrl: finalUrl,
          mediaType: finalType,
          aspectRatio: aspectInput,
          caption: captionInput.trim(),
          hint: hintInput.trim(),
        }),
      });
      const data = await apiRes.json();
      if (!apiRes.ok) {
        showToast('error', data?.error || 'تعذر حفظ الذكرى.');
        return;
      }

      setMediaFile(null);
      setMediaUrlInput('');
      setCaptionInput('');
      setHintInput('');
      setUploadProgress(null);
      await loadAdminState(adminToken);
      onDataChanged();
      showToast('success', 'تمت إضافة الذكرى إلى المعرض بنجاح.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'تعذر رفع الملف.');
    } finally {
      setSavingMoment(false);
      setUploadProgress(null);
    }
  };

  const handleSaveMomentEdit = async (momentId: string) => {
    if (!adminToken) return;
    try {
      const res = await fetch(`/api/admin/moments/${encodeURIComponent(momentId)}`, {
        method: 'PUT',
        headers: authHeaders(adminToken),
        body: JSON.stringify({
          caption: editCaption.trim(),
          hint: editHint.trim(),
          aspectRatio: editAspect,
        }),
      });
      if (!res.ok) {
        showToast('error', 'تعذر تحديث الذكرى.');
        return;
      }
      setEditingMomentId(null);
      await loadAdminState(adminToken);
      onDataChanged();
      showToast('success', 'تم تحديث الكلام.');
    } catch {
      showToast('error', 'تعذر التحديث.');
    }
  };

  const handleToggleMomentVisibility = async (item: MomentItem) => {
    if (!adminToken) return;
    try {
      const res = await fetch(`/api/admin/moments/${encodeURIComponent(item.id)}`, {
        method: 'PUT',
        headers: authHeaders(adminToken),
        body: JSON.stringify({ isPublic: !item.isPublic }),
      });
      if (res.ok) {
        await loadAdminState(adminToken);
        onDataChanged();
      }
    } catch {
      showToast('error', 'تعذر تغيير حالة العرض.');
    }
  };

  const handleDeleteMoment = async (item: MomentItem) => {
    if (!adminToken) return;
    try {
      const res = await fetch(`/api/admin/moments/${encodeURIComponent(item.id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (res.ok) {
        await loadAdminState(adminToken);
        onDataChanged();
        showToast('success', 'تم حذف العنصر من المعرض.');
      }
    } catch {
      showToast('error', 'تعذر الحذف.');
    }
  };

  const handleMoveMoment = async (index: number, direction: -1 | 1) => {
    if (!adminToken) return;
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= moments.length) return;
    const copy = [...moments];
    const [moved] = copy.splice(index, 1);
    copy.splice(targetIdx, 0, moved);
    setMoments(copy);

    try {
      const res = await fetch('/api/admin/moments/reorder', {
        method: 'POST',
        headers: authHeaders(adminToken),
        body: JSON.stringify({ orderedIds: copy.map((m) => m.id) }),
      });
      if (res.ok) {
        onDataChanged();
      }
    } catch {
      await loadAdminState(adminToken);
    }
  };

  const handleAddSong = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;

    let finalAudioUrl = songUrlInput.trim();
    setSavingSong(true);

    try {
      if (songFile) {
        if (!cloudConfig.cloudName.trim() || !cloudConfig.uploadPreset.trim()) {
          showToast('error', 'أدخل Cloud Name و Upload Preset أولاً من تبويب Cloudinary.');
          setActiveTab('cloudinary');
          setSavingSong(false);
          return;
        }
        setSongUploadProgress(0);
        const res = await uploadToCloudinary(
          songFile,
          cloudConfig.cloudName,
          cloudConfig.uploadPreset,
          cloudConfig.folder,
          'video',
          (pct) => setSongUploadProgress(pct)
        );
        finalAudioUrl = res.secureUrl;
      }

      if (!finalAudioUrl) {
        showToast('error', 'يرجى اختيار ملف صوتي أو وضع رابط الأغنية.');
        setSavingSong(false);
        return;
      }

      const title =
        songTitleInput.trim() ||
        songFile?.name.replace(/\.[^/.]+$/, '') ||
        'أغنيتنا';

      const apiRes = await fetch('/api/admin/songs', {
        method: 'POST',
        headers: authHeaders(adminToken),
        body: JSON.stringify({
          title,
          artist: songArtistInput.trim(),
          audioUrl: finalAudioUrl,
        }),
      });
      const data = await apiRes.json();
      if (!apiRes.ok) {
        showToast('error', data?.error || 'تعذر إضافة الأغنية.');
        return;
      }

      setSongFile(null);
      setSongUrlInput('');
      setSongTitleInput('');
      setSongArtistInput('');
      setSongUploadProgress(null);
      await loadAdminState(adminToken);
      onDataChanged();
      showToast('success', 'تمت إضافة الأغنية إلى الموقع بنجاح.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'تعذر رفع الأغنية.');
    } finally {
      setSavingSong(false);
      setSongUploadProgress(null);
    }
  };

  const handleSetActiveSong = async (songId: string) => {
    if (!adminToken) return;
    try {
      const res = await fetch(`/api/admin/songs/${encodeURIComponent(songId)}/activate`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (res.ok) {
        await loadAdminState(adminToken);
        onDataChanged();
        showToast('success', 'تم اختيار الأغنية الأساسية عند فتح الموقع.');
      }
    } catch {
      showToast('error', 'تعذر تفعيل الأغنية.');
    }
  };

  const handleDeleteSong = async (songId: string) => {
    if (!adminToken) return;
    try {
      const res = await fetch(`/api/admin/songs/${encodeURIComponent(songId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (res.ok) {
        await loadAdminState(adminToken);
        onDataChanged();
        showToast('success', 'تم حذف الأغنية.');
      }
    } catch {
      showToast('error', 'تعذر حذف الأغنية.');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setSavingSettings(true);
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: authHeaders(adminToken),
        body: JSON.stringify(settingsForm),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast('error', data?.error || 'فشل حفظ الإعدادات.');
        return;
      }
      setSettingsForm(data.settings);
      onDataChanged();
      showToast('success', 'تم حفظ نصوص الواجهة بنجاح.');
    } catch {
      showToast('error', 'فشل حفظ الإعدادات.');
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#FAF8F5] w-full h-full overflow-y-auto flex flex-col"
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-label="لوحة التحكم المخفية"
    >
      {/* Full-Screen Top Bar */}
      <header className="sticky top-0 z-20 bg-[#FAF8F5]/95 backdrop-blur-md border-b border-[#1F1A17]/10">
        <div className="max-w-5xl mx-auto px-6 py-4 flex items-center justify-between gap-4">
          <div>
            <h2 className="font-poetic text-2xl md:text-3xl text-[#1F1A17]">
              لوحة التحكم المخفية
            </h2>
            <p className="text-xs text-[#6E655F]">
              إدارة الصور والفيديوهات والأغاني وإعدادات Cloudinary
            </p>
          </div>
          <div className="flex items-center gap-3">
            {adminToken && (
              <button
                type="button"
                onClick={handleLogout}
                className="px-3.5 py-2 text-xs text-[#6E655F] hover:text-[#1F1A17] border border-[#1F1A17]/15 flex items-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>قفل اللوحة</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="العودة إلى الموقع"
              className="px-4 py-2 text-xs bg-[#1F1A17] text-[#FAF8F5] hover:bg-[#3A312B] transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <X className="w-4 h-4" />
              <span>العودة للموقع</span>
            </button>
          </div>
        </div>
      </header>

      {/* Toast */}
      {statusMessage && (
        <div className="max-w-5xl w-full mx-auto px-6 pt-4">
          <div
            className={`px-4 py-3 text-sm border ${
              statusMessage.type === 'success'
                ? 'bg-[#F2F7F2] border-[#3F6B45]/25 text-[#254A2A]'
                : 'bg-[#FDF2F2] border-[#9D3B3B]/25 text-[#7A2323]'
            }`}
          >
            {statusMessage.text}
          </div>
        </div>
      )}

      {/* Password Gate OR Full-Screen Workspace */}
      {statusLoading ? (
        <div className="flex-1 flex items-center justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-[#9D5C63]" />
        </div>
      ) : !adminToken ? (
        <div className="flex-1 flex items-center justify-center p-6">
          <form
            onSubmit={handleAuthSubmit}
            className="w-full max-w-md bg-white border border-[#1F1A17]/10 p-8 space-y-6"
          >
            <div className="text-center space-y-2">
              <Lock className="w-6 h-6 text-[#9D5C63] mx-auto" strokeWidth={1.35} />
              <h3 className="font-poetic text-2xl text-[#1F1A17]">
                {needsSetup ? 'تعيين كلمة مرور لوحة التحكم' : 'دخول لوحة التحكم'}
              </h3>
              <p className="text-xs text-[#6E655F] leading-relaxed">
                {needsSetup
                  ? 'أدخل كلمة المرور التي تريد استخدامها لفتح لوحة التحكم لاحقاً (مثال: shehab).'
                  : 'أدخل كلمة المرور السرية لفتح إدارة الصور والأغاني.'}
              </p>
            </div>

            <div>
              <label className="block text-xs text-[#6E655F] mb-1.5">كلمة المرور</label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoFocus
                  minLength={4}
                  maxLength={128}
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="••••••••"
                  dir="ltr"
                  className="w-full px-3.5 py-2.5 pl-10 text-sm bg-[#FAF8F5] border border-[#1F1A17]/15 focus:outline-none focus:border-[#9D5C63]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#6E655F] hover:text-[#1F1A17] cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={authSubmitting}
              className="w-full py-3 bg-[#1F1A17] text-[#FAF8F5] text-sm font-medium hover:bg-[#3A312B] transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {authSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{needsSetup ? 'حفظ والدخول' : 'دخول'}</span>
            </button>
          </form>
        </div>
      ) : (
        <div className="max-w-5xl w-full mx-auto flex-1 flex flex-col px-6 pb-16">
          {/* Navigation Tabs */}
          <nav className="flex items-center gap-2 pt-4 border-b border-[#1F1A17]/10 overflow-x-auto">
            <button
              type="button"
              onClick={() => setActiveTab('moments')}
              className={`px-4 py-3 text-sm font-medium whitespace-nowrap border-b-2 transition-colors cursor-pointer flex items-center gap-2 ${
                activeTab === 'moments'
                  ? 'border-[#9D5C63] text-[#1F1A17]'
                  : 'border-transparent text-[#6E655F] hover:text-[#1F1A17]'
              }`}
            >
              <ImageIcon className="w-4 h-4" />
              <span>الصور والفيديوهات</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('songs')}
              className={`px-4 py-3 text-sm font-medium whitespace-nowrap border-b-2 transition-colors cursor-pointer flex items-center gap-2 ${
                activeTab === 'songs'
                  ? 'border-[#9D5C63] text-[#1F1A17]'
                  : 'border-transparent text-[#6E655F] hover:text-[#1F1A17]'
              }`}
            >
              <Music className="w-4 h-4" />
              <span>الأغاني</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('cloudinary')}
              className={`px-4 py-3 text-sm font-medium whitespace-nowrap border-b-2 transition-colors cursor-pointer flex items-center gap-2 ${
                activeTab === 'cloudinary'
                  ? 'border-[#9D5C63] text-[#1F1A17]'
                  : 'border-transparent text-[#6E655F] hover:text-[#1F1A17]'
              }`}
            >
              <Cloud className="w-4 h-4" />
              <span>إعدادات Cloudinary</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className={`px-4 py-3 text-sm font-medium whitespace-nowrap border-b-2 transition-colors cursor-pointer flex items-center gap-2 ${
                activeTab === 'settings'
                  ? 'border-[#9D5C63] text-[#1F1A17]'
                  : 'border-transparent text-[#6E655F] hover:text-[#1F1A17]'
              }`}
            >
              <Settings className="w-4 h-4" />
              <span>تفاصيل الواجهة</span>
            </button>
          </nav>

          <div className="pt-8 flex-1">
            {/* TAB 1: MOMENTS */}
            {activeTab === 'moments' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
                <div className="lg:col-span-5 space-y-5">
                  {(!cloudConfig.cloudName || !cloudConfig.uploadPreset) && (
                    <div className="p-4 bg-[#F5EFEA] border border-[#9D5C63]/30 flex items-center justify-between gap-4">
                      <p className="text-xs text-[#544B45] leading-relaxed">
                        لرفع الصور والفيديوهات مباشرة، أدخل <strong>Cloud Name</strong> و <strong>Upload Preset</strong> في تبويب Cloudinary.
                      </p>
                      <button
                        type="button"
                        onClick={() => setActiveTab('cloudinary')}
                        className="px-3 py-1.5 text-xs bg-[#1F1A17] text-[#FAF8F5] whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        ضبط الآن
                      </button>
                    </div>
                  )}

                  <form
                    onSubmit={handleAddMoment}
                    className="space-y-4 bg-white border border-[#1F1A17]/10 p-6"
                  >
                    <h3 className="font-poetic text-xl text-[#1F1A17] flex items-center gap-2">
                      <Plus className="w-4 h-4 text-[#9D5C63]" />
                      <span>إضافة صورة أو فيديو جديد</span>
                    </h3>

                    <label className="block border border-dashed border-[#1F1A17]/25 hover:border-[#9D5C63] bg-[#FAF8F5] p-6 text-center cursor-pointer transition-colors">
                      <input
                        type="file"
                        accept="image/*,video/*"
                        className="hidden"
                        onChange={(e) => handleMediaFileSelect(e.target.files?.[0] || null)}
                      />
                      <Upload className="w-6 h-6 mx-auto mb-2 text-[#9D5C63]" strokeWidth={1.5} />
                      {mediaFile ? (
                        <div className="space-y-1">
                          <p className="text-sm font-medium text-[#1F1A17]">{mediaFile.name}</p>
                          <p className="text-xs text-[#6E655F]">
                            {mediaTypeInput === 'video'
                              ? 'فيديو (سيعمل تلقائياً بدون ضغط)'
                              : 'صورة'}{' '}
                            · {(mediaFile.size / (1024 * 1024)).toFixed(2)} MB
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-1">
                          <p className="text-sm text-[#1F1A17]">
                            اضغط لاختيار صورة أو فيديو من جهازك
                          </p>
                          <p className="text-xs text-[#6E655F]">يُرفع مباشرة إلى Cloudinary</p>
                        </div>
                      )}
                    </label>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="sm:col-span-2">
                        <label className="block text-xs text-[#6E655F] mb-1">
                          أو رابط Cloudinary مباشر
                        </label>
                        <input
                          type="url"
                          value={mediaUrlInput}
                          onChange={(e) => setMediaUrlInput(e.target.value)}
                          placeholder="https://res.cloudinary.com/..."
                          disabled={Boolean(mediaFile)}
                          className="w-full px-3 py-2 text-sm bg-[#FAF8F5] border border-[#1F1A17]/15 focus:outline-none focus:border-[#9D5C63] disabled:opacity-50"
                          dir="ltr"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-[#6E655F] mb-1">النوع</label>
                        <select
                          value={mediaTypeInput}
                          onChange={(e) => setMediaTypeInput(e.target.value as MediaType)}
                          className="w-full px-3 py-2 text-sm bg-[#FAF8F5] border border-[#1F1A17]/15 focus:outline-none focus:border-[#9D5C63]"
                        >
                          <option value="image">صورة</option>
                          <option value="video">فيديو</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs text-[#6E655F] mb-1">
                          همسة خفيفة (اختياري)
                        </label>
                        <input
                          type="text"
                          maxLength={120}
                          value={hintInput}
                          onChange={(e) => setHintInput(e.target.value)}
                          placeholder="مثال: صباح يشبهكِ..."
                          className="w-full px-3 py-2 text-sm bg-[#FAF8F5] border border-[#1F1A17]/15 focus:outline-none focus:border-[#9D5C63]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-[#6E655F] mb-1">الأبعاد</label>
                        <select
                          value={aspectInput}
                          onChange={(e) => setAspectInput(e.target.value as AspectRatioType)}
                          className="w-full px-3 py-2 text-sm bg-[#FAF8F5] border border-[#1F1A17]/15 focus:outline-none focus:border-[#9D5C63]"
                        >
                          <option value="portrait">طولي (3:4)</option>
                          <option value="landscape">عرضي (4:3)</option>
                          <option value="square">مربع (1:1)</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs text-[#6E655F] mb-1">
                        الكلام الرومانسي (يظهر عند اللمس)
                      </label>
                      <textarea
                        rows={3}
                        maxLength={1000}
                        value={captionInput}
                        onChange={(e) => setCaptionInput(e.target.value)}
                        placeholder="اكتب كلماتك لها هنا..."
                        className="w-full px-3 py-2 text-sm bg-[#FAF8F5] border border-[#1F1A17]/15 focus:outline-none focus:border-[#9D5C63]"
                      />
                    </div>

                    {uploadProgress !== null && (
                      <div className="space-y-1">
                        <div className="h-1.5 w-full bg-[#1F1A17]/10 overflow-hidden">
                          <div
                            className="h-full bg-[#9D5C63] transition-all duration-200"
                            style={{ width: `${uploadProgress}%` }}
                          />
                        </div>
                        <p className="text-xs text-[#6E655F] tabular-nums">
                          جاري الرفع إلى Cloudinary: {uploadProgress}%
                        </p>
                      </div>
                    )}

                    <div className="flex items-center gap-3">
                      <button
                        type="submit"
                        disabled={savingMoment}
                        className="px-6 py-2.5 bg-[#1F1A17] text-[#FAF8F5] text-sm font-medium hover:bg-[#3A312B] transition-colors flex items-center gap-2 cursor-pointer disabled:opacity-60"
                      >
                        {savingMoment && <Loader2 className="w-4 h-4 animate-spin" />}
                        <span>حفظ في المعرض</span>
                      </button>
                      {mediaFile && (
                        <button
                          type="button"
                          onClick={() => setMediaFile(null)}
                          className="px-3 py-2 text-xs text-[#6E655F] hover:text-[#1F1A17] cursor-pointer"
                        >
                          إلغاء الملف
                        </button>
                      )}
                    </div>
                  </form>
                </div>

                <div className="lg:col-span-7 space-y-4">
                  <h4 className="font-poetic text-xl text-[#1F1A17]">
                    الصور والفيديوهات المرفوعة ({moments.length})
                  </h4>

                  {moments.length === 0 ? (
                    <div className="p-10 bg-white border border-[#1F1A17]/10 text-center space-y-2">
                      <p className="font-poetic text-lg text-[#1F1A17]">المعرض فارغ حالياً</p>
                      <p className="text-xs text-[#6E655F]">
                        لا توجد أي صور وهمية. ابدأ برفع أول صورة أو فيديو من النموذج.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {moments.map((item, idx) => (
                        <div
                          key={item.id}
                          className="p-3.5 bg-white border border-[#1F1A17]/10 flex gap-3.5 items-start"
                        >
                          <div className="w-20 h-24 bg-[#EFECE6] shrink-0 overflow-hidden">
                            {item.mediaType === 'video' ? (
                              <video
                                src={item.mediaUrl}
                                muted
                                playsInline
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <img
                                src={item.mediaUrl}
                                alt=""
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            )}
                          </div>

                          <div className="flex-1 min-w-0 space-y-1.5">
                            {editingMomentId === item.id ? (
                              <div className="space-y-2">
                                <input
                                  type="text"
                                  value={editHint}
                                  onChange={(e) => setEditHint(e.target.value)}
                                  placeholder="الهمسة الخفيفة"
                                  maxLength={120}
                                  className="w-full px-2.5 py-1.5 text-xs border border-[#1F1A17]/15"
                                />
                                <textarea
                                  rows={2}
                                  value={editCaption}
                                  onChange={(e) => setEditCaption(e.target.value)}
                                  maxLength={1000}
                                  className="w-full px-2.5 py-1.5 text-xs border border-[#1F1A17]/15"
                                />
                                <div className="flex items-center gap-2">
                                  <select
                                    value={editAspect}
                                    onChange={(e) => setEditAspect(e.target.value as AspectRatioType)}
                                    className="px-2 py-1 text-xs border border-[#1F1A17]/15"
                                  >
                                    <option value="portrait">طولي</option>
                                    <option value="landscape">عرضي</option>
                                    <option value="square">مربع</option>
                                  </select>
                                  <button
                                    type="button"
                                    onClick={() => handleSaveMomentEdit(item.id)}
                                    className="px-3 py-1 bg-[#1F1A17] text-[#FAF8F5] text-xs cursor-pointer"
                                  >
                                    حفظ
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingMomentId(null)}
                                    className="px-2 py-1 text-xs text-[#6E655F] cursor-pointer"
                                  >
                                    إلغاء
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <>
                                <div className="flex items-center gap-2 text-xs text-[#6E655F]">
                                  {item.mediaType === 'video' ? (
                                    <Film className="w-3.5 h-3.5 text-[#9D5C63]" />
                                  ) : (
                                    <ImageIcon className="w-3.5 h-3.5 text-[#9D5C63]" />
                                  )}
                                  <span>{item.mediaType === 'video' ? 'فيديو' : 'صورة'}</span>
                                  <span aria-hidden="true">·</span>
                                  <span>
                                    {item.aspectRatio === 'portrait'
                                      ? 'طولي'
                                      : item.aspectRatio === 'square'
                                        ? 'مربع'
                                        : 'عرضي'}
                                  </span>
                                  {!item.isPublic && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="text-[#9D3B3B]">مخفي</span>
                                    </>
                                  )}
                                </div>
                                <p className="text-sm text-[#1F1A17] line-clamp-2 leading-relaxed">
                                  {item.caption || 'بدون كلام'}
                                </p>
                              </>
                            )}
                          </div>

                          {editingMomentId !== item.id && (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleMoveMoment(idx, -1)}
                                disabled={idx === 0}
                                aria-label="تحريك لأعلى"
                                className="p-1.5 text-[#6E655F] hover:text-[#1F1A17] disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleMoveMoment(idx, 1)}
                                disabled={idx === moments.length - 1}
                                aria-label="تحريك لأسفل"
                                className="p-1.5 text-[#6E655F] hover:text-[#1F1A17] disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingMomentId(item.id);
                                  setEditCaption(item.caption);
                                  setEditHint(item.hint || '');
                                  setEditAspect(item.aspectRatio);
                                }}
                                aria-label="تعديل الكلام"
                                className="p-1.5 text-[#6E655F] hover:text-[#1F1A17] cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleMomentVisibility(item)}
                                aria-label={item.isPublic ? 'إخفاء' : 'إظهار'}
                                className="p-1.5 text-[#6E655F] hover:text-[#1F1A17] cursor-pointer"
                              >
                                {item.isPublic ? (
                                  <Eye className="w-3.5 h-3.5" />
                                ) : (
                                  <EyeOff className="w-3.5 h-3.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteMoment(item)}
                                aria-label="حذف"
                                className="p-1.5 text-[#9D3B3B]/80 hover:text-[#9D3B3B] cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 2: SONGS */}
            {activeTab === 'songs' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
                <form
                  onSubmit={handleAddSong}
                  className="lg:col-span-5 space-y-4 bg-white border border-[#1F1A17]/10 p-6"
                >
                  <h3 className="font-poetic text-xl text-[#1F1A17] flex items-center gap-2">
                    <Music className="w-4 h-4 text-[#9D5C63]" />
                    <span>رفع أغنية على Cloudinary</span>
                  </h3>

                  <label className="block border border-dashed border-[#1F1A17]/25 hover:border-[#9D5C63] bg-[#FAF8F5] p-6 text-center cursor-pointer transition-colors">
                    <input
                      type="file"
                      accept="audio/*"
                      className="hidden"
                      onChange={(e) => setSongFile(e.target.files?.[0] || null)}
                    />
                    <Upload className="w-6 h-6 mx-auto mb-2 text-[#9D5C63]" strokeWidth={1.5} />
                    {songFile ? (
                      <p className="text-sm font-medium text-[#1F1A17]">{songFile.name}</p>
                    ) : (
                      <div className="space-y-1">
                        <p className="text-sm text-[#1F1A17]">اختر ملف أغنية (MP3 / M4A / WAV)</p>
                        <p className="text-xs text-[#6E655F]">يُرفع مباشرة إلى Cloudinary</p>
                      </div>
                    )}
                  </label>

                  <div>
                    <label className="block text-xs text-[#6E655F] mb-1">
                      أو الصق رابط الأغنية من Cloudinary مباشرة
                    </label>
                    <input
                      type="url"
                      value={songUrlInput}
                      onChange={(e) => setSongUrlInput(e.target.value)}
                      placeholder="https://res.cloudinary.com/.../song.mp3"
                      disabled={Boolean(songFile)}
                      className="w-full px-3 py-2 text-sm bg-[#FAF8F5] border border-[#1F1A17]/15 focus:outline-none focus:border-[#9D5C63] disabled:opacity-50"
                      dir="ltr"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-[#6E655F] mb-1">اسم الأغنية</label>
                    <input
                      type="text"
                      maxLength={160}
                      value={songTitleInput}
                      onChange={(e) => setSongTitleInput(e.target.value)}
                      placeholder="أغنيتنا المفضلة"
                      className="w-full px-3 py-2 text-sm bg-[#FAF8F5] border border-[#1F1A17]/15 focus:outline-none focus:border-[#9D5C63]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-[#6E655F] mb-1">المطرب أو إهداء قصير</label>
                    <input
                      type="text"
                      maxLength={120}
                      value={songArtistInput}
                      onChange={(e) => setSongArtistInput(e.target.value)}
                      placeholder="مثال: كل ما أسمعها أفتكرك"
                      className="w-full px-3 py-2 text-sm bg-[#FAF8F5] border border-[#1F1A17]/15 focus:outline-none focus:border-[#9D5C63]"
                    />
                  </div>

                  {songUploadProgress !== null && (
                    <div className="space-y-1">
                      <div className="h-1.5 w-full bg-[#1F1A17]/10 overflow-hidden">
                        <div
                          className="h-full bg-[#9D5C63] transition-all duration-200"
                          style={{ width: `${songUploadProgress}%` }}
                        />
                      </div>
                      <p className="text-xs text-[#6E655F] tabular-nums">
                        جاري رفع الأغنية: {songUploadProgress}%
                      </p>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={savingSong}
                    className="px-6 py-2.5 bg-[#1F1A17] text-[#FAF8F5] text-sm font-medium hover:bg-[#3A312B] transition-colors flex items-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    {savingSong && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>إضافة الأغنية</span>
                  </button>
                </form>

                <div className="lg:col-span-7 space-y-3">
                  <h4 className="font-poetic text-xl text-[#1F1A17]">
                    الأغاني المضافة ({songs.length})
                  </h4>
                  {songs.length === 0 ? (
                    <div className="p-10 bg-white border border-[#1F1A17]/10 text-center">
                      <p className="text-sm text-[#6E655F]">لا توجد أغاني مضافة بعد.</p>
                    </div>
                  ) : (
                    songs.map((song) => (
                      <div
                        key={song.id}
                        className="p-4 bg-white border border-[#1F1A17]/10 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="text-sm font-medium text-[#1F1A17] truncate">
                              {song.title}
                            </p>
                            {song.isActive && (
                              <span className="text-[11px] text-[#9D5C63] font-medium">
                                · تشتغل عند الفتح
                              </span>
                            )}
                          </div>
                          {song.artist && (
                            <p className="text-xs text-[#6E655F] truncate">{song.artist}</p>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewAudioUrl(
                                previewAudioUrl === song.audioUrl ? null : song.audioUrl
                              )
                            }
                            className="p-2 text-[#6E655F] hover:text-[#1F1A17] cursor-pointer"
                            title="استماع"
                          >
                            {previewAudioUrl === song.audioUrl ? (
                              <Pause className="w-3.5 h-3.5" />
                            ) : (
                              <Play className="w-3.5 h-3.5" />
                            )}
                          </button>
                          {!song.isActive && (
                            <button
                              type="button"
                              onClick={() => handleSetActiveSong(song.id)}
                              className="px-2.5 py-1 text-xs border border-[#1F1A17]/20 hover:border-[#9D5C63] text-[#1F1A17] cursor-pointer flex items-center gap-1"
                            >
                              <Check className="w-3 h-3" />
                              <span>تفعيل</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDeleteSong(song.id)}
                            aria-label="حذف الأغنية"
                            className="p-2 text-[#9D3B3B]/80 hover:text-[#9D3B3B] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                  {previewAudioUrl && (
                    <audio src={previewAudioUrl} autoPlay controls className="w-full mt-2" />
                  )}
                </div>
              </div>
            )}

            {/* TAB 3: CLOUDINARY CONFIG */}
            {activeTab === 'cloudinary' && (
              <form
                onSubmit={handleSaveCloudinary}
                className="max-w-xl bg-white border border-[#1F1A17]/10 p-6 space-y-5"
              >
                <div className="space-y-1">
                  <h3 className="font-poetic text-xl text-[#1F1A17]">ربط Cloudinary</h3>
                  <p className="text-xs text-[#6E655F] leading-relaxed">
                    أدخل Cloud Name و Upload Preset (من نوع Unsigned في لوحة Cloudinary) لرفع الصور والفيديوهات والأغاني مباشرة.
                  </p>
                </div>

                <div>
                  <label className="block text-xs text-[#6E655F] mb-1">Cloud Name</label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={cloudConfig.cloudName}
                    onChange={(e) =>
                      setCloudConfig((c) => ({ ...c, cloudName: e.target.value }))
                    }
                    placeholder="مثال: dxyz123abc"
                    className="w-full px-3 py-2.5 text-sm bg-[#FAF8F5] border border-[#1F1A17]/15 focus:outline-none focus:border-[#9D5C63]"
                    dir="ltr"
                  />
                </div>

                <div>
                  <label className="block text-xs text-[#6E655F] mb-1">
                    Upload Preset (Unsigned)
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={cloudConfig.uploadPreset}
                    onChange={(e) =>
                      setCloudConfig((c) => ({ ...c, uploadPreset: e.target.value }))
                    }
                    placeholder="مثال: fiancee_unsigned"
                    className="w-full px-3 py-2.5 text-sm bg-[#FAF8F5] border border-[#1F1A17]/15 focus:outline-none focus:border-[#9D5C63]"
                    dir="ltr"
                  />
                </div>

                <div>
                  <label className="block text-xs text-[#6E655F] mb-1">
                    اسم المجلد داخل Cloudinary (اختياري)
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={cloudConfig.folder}
                    onChange={(e) =>
                      setCloudConfig((c) => ({ ...c, folder: e.target.value }))
                    }
                    placeholder="our-story"
                    className="w-full px-3 py-2.5 text-sm bg-[#FAF8F5] border border-[#1F1A17]/15 focus:outline-none focus:border-[#9D5C63]"
                    dir="ltr"
                  />
                </div>

                <button
                  type="submit"
                  disabled={savingCloud}
                  className="px-6 py-2.5 bg-[#1F1A17] text-[#FAF8F5] text-sm font-medium hover:bg-[#3A312B] transition-colors flex items-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {savingCloud && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>حفظ إعدادات Cloudinary</span>
                </button>
              </form>
            )}

            {/* TAB 4: SITE SETTINGS */}
            {activeTab === 'settings' && (
              <form
                onSubmit={handleSaveSettings}
                className="max-w-xl bg-white border border-[#1F1A17]/10 p-6 space-y-4"
              >
                <h3 className="font-poetic text-xl text-[#1F1A17]">تخصيص الواجهة والكلمات</h3>

                <div>
                  <label className="block text-xs text-[#6E655F] mb-1">
                    اسم خطيبتك أو جملة النداء
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={settingsForm.fianceeName}
                    onChange={(e) =>
                      setSettingsForm((s) => ({ ...s, fianceeName: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-sm bg-[#FAF8F5] border border-[#1F1A17]/15 focus:outline-none focus:border-[#9D5C63]"
                  />
                </div>

                <div>
                  <label className="block text-xs text-[#6E655F] mb-1">العنوان الرئيسي</label>
                  <input
                    type="text"
                    required
                    maxLength={160}
                    value={settingsForm.heroTitle}
                    onChange={(e) =>
                      setSettingsForm((s) => ({ ...s, heroTitle: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-sm bg-[#FAF8F5] border border-[#1F1A17]/15 focus:outline-none focus:border-[#9D5C63]"
                  />
                </div>

                <div>
                  <label className="block text-xs text-[#6E655F] mb-1">الرسالة الافتتاحية</label>
                  <textarea
                    rows={3}
                    maxLength={400}
                    value={settingsForm.heroSubtitle}
                    onChange={(e) =>
                      setSettingsForm((s) => ({ ...s, heroSubtitle: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-sm bg-[#FAF8F5] border border-[#1F1A17]/15 focus:outline-none focus:border-[#9D5C63]"
                  />
                </div>

                <div>
                  <label className="block text-xs text-[#6E655F] mb-1">
                    توقيع أسفل الصفحة (الضغط عليه 5 مرات يفتح لوحة التحكم)
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={settingsForm.signature}
                    onChange={(e) =>
                      setSettingsForm((s) => ({ ...s, signature: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-sm bg-[#FAF8F5] border border-[#1F1A17]/15 focus:outline-none focus:border-[#9D5C63]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={savingSettings}
                  className="px-6 py-2.5 bg-[#1F1A17] text-[#FAF8F5] text-sm font-medium hover:bg-[#3A312B] transition-colors flex items-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {savingSettings && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>حفظ التغييرات</span>
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
