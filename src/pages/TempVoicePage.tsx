import React, { useEffect, useState } from 'react';
import {
  Ban,
  Eye,
  EyeOff,
  Hash,
  Lock,
  Mic,
  Plus,
  RotateCcw,
  Save,
  Send,
  Trash2,
  Unlock,
  UserCheck,
  Volume2,
  XCircle,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { ComponentsV2Preview } from '../components/ComponentsV2Preview';
import { Sculpture3DStage } from '../components/Sculpture3DStage';
import { EmptyState, Panel } from '../components/ui';
import { bi } from '../i18n/translations';
import type { Language } from '../types/grab';

interface CreatorHubConfig {
  id: string;
  name: string;
  channelId?: string;
  defaultLimit: number;
  categoryName?: string;
}

interface TempVoiceConfigState {
  creatorChannels: CreatorHubConfig[];
  controlChannelName: string;
  cleanupDelaySeconds: number;
  maxRoomsPerUser: number;
  defaultUserLimit: number;
}

interface TempRoomRow {
  id: string;
  owner_id: string;
  ownerName: string;
  name: string;
  user_limit: number;
  is_locked: number;
  is_hidden: number;
  active_members_count: number;
  blocked_user_ids_json?: string;
  status: 'active' | 'closed';
  created_at: string;
}

interface TempVoicePageProps {
  language: Language;
  refreshSignal: number;
  onNotify: (tone: 'success' | 'error' | 'info', text: string) => void;
}

export const TempVoicePage: React.FC<TempVoicePageProps> = ({
  language,
  refreshSignal,
  onNotify,
}) => {
  const [rooms, setRooms] = useState<TempRoomRow[]>([]);
  const [canManageAll, setCanManageAll] = useState(false);

  // Multi-hub creator channels + dedicated control channel settings
  const [voiceConfig, setVoiceConfig] = useState<TempVoiceConfigState>({
    creatorChannels: [
      { id: 'hub_1', name: '➕・إنشاء غرفة صوتية', defaultLimit: 6, categoryName: '🔊・الغرف الصوتية' },
    ],
    controlChannelName: '𖤍・voice-controls',
    cleanupDelaySeconds: 30,
    maxRoomsPerUser: 1,
    defaultUserLimit: 6,
  });
  const [newHubName, setNewHubName] = useState('');
  const [newHubChannelId, setNewHubChannelId] = useState('');
  const [newHubLimit, setNewHubLimit] = useState(6);
  const [savingConfig, setSavingConfig] = useState(false);
  const [deployingPanel, setDeployingPanel] = useState(false);

  // Spawn & room block controls
  const [newRoomName, setNewRoomName] = useState('');
  const [newRoomLimit, setNewRoomLimit] = useState(6);
  const [blockTargetByRoom, setBlockTargetByRoom] = useState<Record<string, string>>({});

  const load = async () => {
    try {
      const res = await apiRequest<{
        rooms: TempRoomRow[];
        config?: Partial<TempVoiceConfigState>;
        canManageAll?: boolean;
      }>('/api/voice');
      setRooms(res.rooms);
      setCanManageAll(Boolean(res.canManageAll));
      if (res.config) {
        setVoiceConfig((prev) => ({
          creatorChannels:
            Array.isArray(res.config?.creatorChannels) && res.config.creatorChannels.length > 0
              ? res.config.creatorChannels
              : prev.creatorChannels,
          controlChannelName: res.config?.controlChannelName || prev.controlChannelName,
          cleanupDelaySeconds: Number(res.config?.cleanupDelaySeconds ?? prev.cleanupDelaySeconds),
          maxRoomsPerUser: Number(res.config?.maxRoomsPerUser ?? prev.maxRoomsPerUser),
          defaultUserLimit: Number(res.config?.defaultUserLimit ?? prev.defaultUserLimit),
        }));
      }
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'تعذر تحميل الغرف الصوتية.', 'Failed to load voice rooms.')
      );
    }
  };

  useEffect(() => {
    load();
  }, [refreshSignal]);

  const handleAddCreatorHub = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newHubName.trim() && !newHubChannelId.trim()) return;
    const hub: CreatorHubConfig = {
      id: `hub_${Date.now()}`,
      name: newHubName.trim() || `Voice Hub ${voiceConfig.creatorChannels.length + 1}`,
      channelId: newHubChannelId.trim() || undefined,
      defaultLimit: Math.max(0, Math.min(99, Number(newHubLimit) || 6)),
      categoryName: '🔊・الغرف الصوتية',
    };
    setVoiceConfig((prev) => ({
      ...prev,
      creatorChannels: [...prev.creatorChannels, hub],
    }));
    setNewHubName('');
    setNewHubChannelId('');
    setNewHubLimit(6);
  };

  const handleRemoveCreatorHub = (id: string) => {
    setVoiceConfig((prev) => ({
      ...prev,
      creatorChannels: prev.creatorChannels.filter((h) => h.id !== id),
    }));
  };

  const handleSaveVoiceConfig = async () => {
    setSavingConfig(true);
    try {
      await apiRequest('/api/config/tempVoice', {
        method: 'PUT',
        body: {
          value: {
            creatorChannelName: voiceConfig.creatorChannels[0]?.name || '➕・Create Room',
            creatorChannels: voiceConfig.creatorChannels,
            controlChannelName: voiceConfig.controlChannelName.trim() || '𖤍・voice-controls',
            cleanupDelaySeconds: voiceConfig.cleanupDelaySeconds,
            maxRoomsPerUser: voiceConfig.maxRoomsPerUser,
            defaultUserLimit: voiceConfig.defaultUserLimit,
          },
        },
      });
      onNotify(
        'success',
        bi(
          language,
          'تم حفظ رومات الإنشاء الصوتي وروم رسالة التحكم بنجاح.',
          'Creator voice hubs and control channel saved.'
        )
      );
      await load();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'فشل حفظ إعدادات الصوت المؤقت.', 'Failed to save voice settings.')
      );
    } finally {
      setSavingConfig(false);
    }
  };

  const handleDeployControlPanel = async () => {
    if (!voiceConfig.controlChannelName.trim()) return;
    setDeployingPanel(true);
    try {
      await apiRequest('/api/bot/deploy-panel', {
        method: 'POST',
        body: {
          panelType: 'voice_control_panel',
          channelIdOrName: voiceConfig.controlChannelName.trim(),
        },
      });
      onNotify(
        'success',
        bi(
          language,
          `تم إرسال رسالة التحكم بالصوت إلى ${voiceConfig.controlChannelName}.`,
          `Voice control panel posted to ${voiceConfig.controlChannelName}.`
        )
      );
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'تأكد من اتصال البوت واسم/ID الروم.', 'Verify bot connection and channel name/ID.')
      );
    } finally {
      setDeployingPanel(false);
    }
  };

  const handleSpawn = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/voice/rooms', {
        method: 'POST',
        body: { name: newRoomName.trim() || undefined, userLimit: newRoomLimit },
      });
      setNewRoomName('');
      onNotify('success', bi(language, 'تم إنشاء غرفة صوتية مؤقتة.', 'Temporary voice room created.'));
      await load();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'تعذر إنشاء الغرفة الصوتية المؤقتة.', 'Could not create temporary voice room.')
      );
    }
  };

  const handleUpdateRoom = async (roomId: string, patch: Record<string, unknown>, msg: string) => {
    try {
      await apiRequest(`/api/voice/rooms/${roomId}`, {
        method: 'PATCH',
        body: patch,
      });
      onNotify('success', msg);
      await load();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : bi(language, 'فشل تحديث الغرفة الصوتية.', 'Room control action failed.')
      );
    }
  };

  const activeRooms = rooms.filter((r) => r.status === 'active');

  return (
    <div className="space-y-6" data-testid="temp-voice-page">
      {/* Elevated 3D Voice Hero */}
      <section className="relative rounded-xl overflow-hidden border border-white/[0.09] bg-[#0B0B10] p-6 grid grid-cols-1 lg:grid-cols-12 items-center gap-6">
        <div className="lg:col-span-8 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="graffiti-badge graffiti-badge-emerald">
              {bi(language, `${voiceConfig.creatorChannels.length} رومات إنشاء`, `${voiceConfig.creatorChannels.length} Voice Hubs`)}
            </span>
            <span className="graffiti-badge">
              {bi(language, `${activeRooms.length} غرفة نشطة`, `${activeRooms.length} Active`)}
            </span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-bold text-[#FFFFFF]">
            {bi(language, 'إدارة الغرف الصوتية المؤقتة', 'Temporary Voice Hub Control')}
          </h2>
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            {canManageAll && (
              <>
                <button
                  type="button"
                  data-testid="voice-save-config-btn"
                  disabled={savingConfig}
                  onClick={handleSaveVoiceConfig}
                  className="graffiti-btn h-10 px-4 text-sm"
                >
                  <Save className="w-4 h-4" />
                  <span>{savingConfig ? bi(language, 'جارٍ الحفظ...', 'Saving...') : bi(language, 'حفظ الإعدادات', 'Save Settings')}</span>
                </button>
                <button
                  type="button"
                  data-testid="voice-deploy-panel-btn"
                  disabled={deployingPanel}
                  onClick={handleDeployControlPanel}
                  className="grab-btn-secondary h-10"
                >
                  <Send className="w-4 h-4 text-[#34D399]" />
                  <span>
                    {deployingPanel
                      ? bi(language, 'جارٍ الإرسال...', 'Deploying...')
                      : bi(language, 'إرسال رسالة التحكم للديسكورد', 'Post Control Panel to Discord')}
                  </span>
                </button>
              </>
            )}
          </div>
        </div>
        <div className="lg:col-span-4 hidden sm:flex items-center justify-center">
          <Sculpture3DStage
            variant="voice_resonance"
            label="Ghrab 3D Voice Resonator"
            className="w-full max-w-[230px] h-[195px]"
          />
        </div>
      </section>

      {/* Multi-Hub Creator Voice Channels + Dedicated Control Text Channel */}
      {canManageAll && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <Panel
            className="xl:col-span-7"
            title={bi(language, 'رومات الإنشاء الصوتي (متعددة)', 'Creator Voice Hubs (Multiple)')}
            icon={Volume2}
          >
            <div className="space-y-4">
              <div className="space-y-2" data-testid="voice-hubs-list">
                {voiceConfig.creatorChannels.map((hub) => (
                  <div
                    key={hub.id}
                    className="grab-well px-4 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#FFFFFF] truncate" dir="ltr">
                        {hub.name}
                      </div>
                      <div className="text-xs text-[#8E8E98] font-mono mt-0.5 flex flex-wrap gap-2" dir="ltr">
                        <span>{bi(language, `الحد الافتراضي: ${hub.defaultLimit}`, `Default limit: ${hub.defaultLimit}`)}</span>
                        {hub.channelId && <span>· ID: {hub.channelId}</span>}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveCreatorHub(hub.id)}
                      className="p-1.5 rounded-lg bg-[#0B0B0F] hover:bg-red-950/40 border border-white/[0.08] text-[#8E8E98] hover:text-[#F87171] transition-colors cursor-pointer"
                      title={bi(language, 'حذف الروم', 'Remove Hub')}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <form onSubmit={handleAddCreatorHub} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 pt-3 border-t border-white/[0.06]">
                <div className="sm:col-span-5">
                  <label className="grab-label">{bi(language, 'اسم روم الفويس', 'Voice Channel Name')}</label>
                  <input
                    type="text"
                    data-testid="voice-hub-name-input"
                    value={newHubName}
                    onChange={(e) => setNewHubName(e.target.value)}
                    placeholder="➕・إنشاء غرفة VIP"
                    className="grab-input"
                  />
                </div>
                <div className="sm:col-span-4">
                  <label className="grab-label">{bi(language, 'ID الروم (اختياري)', 'Channel ID (optional)')}</label>
                  <input
                    type="text"
                    dir="ltr"
                    value={newHubChannelId}
                    onChange={(e) => setNewHubChannelId(e.target.value)}
                    placeholder="123456789012345678"
                    className="grab-input font-mono"
                  />
                </div>
                <div className="sm:col-span-3 flex items-end gap-2">
                  <div className="flex-1">
                    <label className="grab-label">{bi(language, 'السعة', 'Limit')}</label>
                    <input
                      type="number"
                      min={0}
                      max={99}
                      value={newHubLimit}
                      onChange={(e) => setNewHubLimit(Number(e.target.value))}
                      className="grab-input font-mono tabular-nums"
                    />
                  </div>
                  <button type="submit" data-testid="voice-add-hub-btn" className="grab-btn-secondary h-9 px-3 shrink-0">
                    <Plus className="w-4 h-4 text-[#34D399]" />
                  </button>
                </div>
              </form>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-white/[0.06]">
                <div>
                  <label className="grab-label flex items-center gap-1.5">
                    <Hash className="w-3.5 h-3.5 text-[#F87171]" />
                    <span>{bi(language, 'روم رسالة التحكم الثابتة (الاسم أو ID)', 'Control Panel Text Channel (Name or ID)')}</span>
                  </label>
                  <input
                    type="text"
                    data-testid="voice-control-channel-input"
                    dir="ltr"
                    value={voiceConfig.controlChannelName}
                    onChange={(e) =>
                      setVoiceConfig((prev) => ({ ...prev, controlChannelName: e.target.value }))
                    }
                    placeholder="𖤍・voice-controls"
                    className="grab-input font-mono"
                  />
                </div>
                <div>
                  <label className="grab-label">{bi(language, 'مهلة حذف الغرفة الفارغة (ثانية)', 'Empty Cleanup Delay (sec)')}</label>
                  <input
                    type="number"
                    min={5}
                    max={300}
                    value={voiceConfig.cleanupDelaySeconds}
                    onChange={(e) =>
                      setVoiceConfig((prev) => ({
                        ...prev,
                        cleanupDelaySeconds: Math.max(5, Number(e.target.value) || 30),
                      }))
                    }
                    className="grab-input font-mono tabular-nums"
                  />
                </div>
              </div>
            </div>
          </Panel>

          <div className="xl:col-span-5">
            <ComponentsV2Preview
              channelName={`#${voiceConfig.controlChannelName || '𖤍・voice-controls'}`}
              title={bi(language, 'لوحة تحكم الغرف الصوتية المؤقتة', 'Temporary Voice Control Panel')}
              body={bi(
                language,
                'تحكّم بغرفتك الصوتية مباشرة: قفل أو فتح الغرفة، تحديد العدد المسموح، تغيير الاسم، أو منع/السماح لأشخاص محددين.',
                'Manage your temporary room directly: lock/unlock, set user limit, rename, or block/allow specific users.'
              )}
              buttons={[
                { label: bi(language, '🔒 قفل', '🔒 Lock'), style: 'danger' },
                { label: bi(language, '🔓 فتح', '🔓 Unlock'), style: 'secondary' },
                { label: bi(language, '👥 الحد المسموح', '👥 Limit'), style: 'primary' },
                { label: bi(language, '✏️ تغيير الاسم', '✏️ Rename'), style: 'secondary' },
                { label: bi(language, '🚫 منع شخص', '🚫 Block User'), style: 'danger' },
                { label: bi(language, '✅ السماح لشخص', '✅ Allow User'), style: 'secondary' },
              ]}
              footer={`#${voiceConfig.controlChannelName || '𖤍・voice-controls'} · Ghrab`}
            />
          </div>
        </div>
      )}

      {/* Quick Spawn & Active Rooms */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <Panel
          className="lg:col-span-4"
          title={bi(language, 'إنشاء غرفة مؤقتة', 'Create Temp Room')}
          icon={Mic}
        >
          <form onSubmit={handleSpawn} className="space-y-3.5">
            <div>
              <label className="grab-label">{bi(language, 'اسم الغرفة', 'Room Name')}</label>
              <input
                type="text"
                value={newRoomName}
                onChange={(e) => setNewRoomName(e.target.value)}
                placeholder={bi(language, 'مثال: غرفة الفريق', 'e.g. Squad Room')}
                className="grab-input"
              />
            </div>
            <div>
              <label className="grab-label">{bi(language, 'الحد المسموح', 'User Limit')}</label>
              <input
                type="number"
                min={0}
                max={99}
                value={newRoomLimit}
                onChange={(e) => setNewRoomLimit(Number(e.target.value))}
                className="grab-input font-mono tabular-nums"
              />
            </div>
            <button type="submit" className="grab-btn-primary w-full">
              <Plus className="w-3.5 h-3.5" />
              {bi(language, 'إنشاء غرفة', 'Create Room')}
            </button>
          </form>
        </Panel>

        <section className="lg:col-span-8 space-y-3">
          <h3 className="text-sm font-semibold text-[#FFFFFF] font-display">
            {bi(
              language,
              `الغرف النشطة (${activeRooms.length})`,
              `Active Rooms (${activeRooms.length})`
            )}
          </h3>
          {activeRooms.length === 0 ? (
            <div className="grab-surface">
              <EmptyState
                icon={Mic}
                title={bi(language, 'لا توجد غرف صوتية مؤقتة نشطة حالياً', 'No active temporary voice rooms')}
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {activeRooms.map((room) => {
                let blockedIds: string[] = [];
                try {
                  blockedIds = JSON.parse(room.blocked_user_ids_json || '[]');
                } catch {
                  blockedIds = [];
                }
                const targetInput = blockTargetByRoom[room.id] || '';
                return (
                  <div key={room.id} className="grab-surface p-5 space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#FFFFFF] truncate">{room.name}</div>
                        <div className="text-xs text-[#9A9AA6] mt-1 flex flex-wrap items-center gap-x-2">
                          <span>{room.ownerName}</span>
                          <span>·</span>
                          <span className="font-mono tabular-nums text-[#E4E4E9]">
                            {room.user_limit || bi(language, 'مفتوح', 'Unlimited')}
                          </span>
                          <span>·</span>
                          <span>{room.is_locked ? bi(language, 'مقفلة', 'Locked') : bi(language, 'مفتوحة', 'Open')}</span>
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1.5 text-xs font-mono tabular-nums text-[#34D399] shrink-0">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#34D399]" />
                        {room.active_members_count}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-2 pt-3 border-t border-white/[0.065]">
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateRoom(
                            room.id,
                            { isLocked: !room.is_locked },
                            room.is_locked ? bi(language, 'تم فتح الغرفة.', 'Unlocked.') : bi(language, 'تم قفل الغرفة.', 'Locked.')
                          )
                        }
                        className="grab-btn-secondary grab-btn-sm"
                      >
                        {room.is_locked ? <Unlock className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                        {room.is_locked ? bi(language, 'فتح', 'Unlock') : bi(language, 'قفل', 'Lock')}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateRoom(
                            room.id,
                            { isHidden: !room.is_hidden },
                            room.is_hidden ? bi(language, 'تم إظهار الغرفة.', 'Visible.') : bi(language, 'تم إخفاء الغرفة.', 'Hidden.')
                          )
                        }
                        className="grab-btn-secondary grab-btn-sm"
                      >
                        {room.is_hidden ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                        {room.is_hidden ? bi(language, 'إظهار', 'Unhide') : bi(language, 'إخفاء', 'Hide')}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateRoom(
                            room.id,
                            { userLimit: room.user_limit >= 10 ? 4 : room.user_limit + 2 },
                            bi(language, 'تم تحديث السعة.', 'Limit updated.')
                          )
                        }
                        className="grab-btn-secondary grab-btn-sm"
                      >
                        +2
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateRoom(room.id, { reset: true }, bi(language, 'تمت إعادة الضبط.', 'Reset done.'))
                        }
                        className="grab-btn-ghost grab-btn-sm"
                      >
                        <RotateCcw className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateRoom(room.id, { close: true }, bi(language, 'تم إغلاق الغرفة.', 'Room closed.'))
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#7F1D1D]/45 hover:bg-[#B91C1C] border border-[#DC2626]/40 text-xs font-medium text-white transition-colors cursor-pointer"
                      >
                        <XCircle className="w-3 h-3" />
                        {bi(language, 'إغلاق', 'Close')}
                      </button>
                    </div>

                    {/* Block / Allow User Row */}
                    <div className="pt-2.5 border-t border-white/[0.06] space-y-2">
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          dir="ltr"
                          value={targetInput}
                          onChange={(e) =>
                            setBlockTargetByRoom((prev) => ({ ...prev, [room.id]: e.target.value }))
                          }
                          placeholder={bi(language, 'ID العضو للمنع/السماح', 'User Discord ID')}
                          className="grab-input text-xs font-mono h-8 flex-1"
                        />
                        <button
                          type="button"
                          disabled={!targetInput.trim()}
                          onClick={() => {
                            handleUpdateRoom(
                              room.id,
                              { blockUserId: targetInput.trim() },
                              bi(language, 'تم منع العضو من الدخول.', 'User blocked from room.')
                            );
                            setBlockTargetByRoom((prev) => ({ ...prev, [room.id]: '' }));
                          }}
                          className="grab-btn-secondary grab-btn-sm"
                          title={bi(language, 'منع الدخول', 'Block')}
                        >
                          <Ban className="w-3 h-3 text-[#F87171]" />
                        </button>
                        <button
                          type="button"
                          disabled={!targetInput.trim()}
                          onClick={() => {
                            handleUpdateRoom(
                              room.id,
                              { allowUserId: targetInput.trim() },
                              bi(language, 'تم السماح للعضو.', 'User allowed.')
                            );
                            setBlockTargetByRoom((prev) => ({ ...prev, [room.id]: '' }));
                          }}
                          className="grab-btn-secondary grab-btn-sm"
                          title={bi(language, 'السماح', 'Allow')}
                        >
                          <UserCheck className="w-3 h-3 text-[#34D399]" />
                        </button>
                      </div>
                      {blockedIds.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 text-[11px] font-mono">
                          {blockedIds.map((uid) => (
                            <span
                              key={uid}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-950/40 border border-red-500/30 text-[#FCA5A5]"
                            >
                              {uid}
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateRoom(
                                    room.id,
                                    { allowUserId: uid },
                                    bi(language, 'تم رفع المنع.', 'Unblocked.')
                                  )
                                }
                                className="hover:text-white cursor-pointer"
                              >
                                ×
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
