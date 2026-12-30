import { useEffect, useMemo, useState } from 'react';
import { Button, InlineNotice, SegmentedControl } from '@flowhub/plugin-common/react';
import { displayType, type Device } from './model';
import type { Api } from './api';

export type DisplayPlacement = {
  nativeId: number;
  deviceId?: string;
  name?: string;
  isMain: boolean;
  mirrored: boolean;
  mirrorMasterId?: number | null;
  x: number;
  y: number;
  width: number;
  height: number;
};

type MirrorState = {
  supported: boolean;
  onlineCount: number;
  isMain: boolean;
  mirrored: boolean;
  mirrorMasterId?: number | null;
  canToggle: boolean;
  reason?: string;
  canSetMain?: boolean;
  setMainReason?: string;
  displays?: DisplayPlacement[];
};

type DisplayMode = 'extend' | 'mirror';

type StageBox = {
  key: string;
  deviceId?: string;
  name: string;
  isMain: boolean;
  isCurrent: boolean;
  left: number;
  top: number;
  width: number;
  height: number;
  zIndex: number;
  dimmed: boolean;
};

/** 计算微缩双屏预览舞台中每块屏幕的归一化位置与尺寸。 */
function layoutStage(
  placements: DisplayPlacement[],
  currentDeviceId: string,
  mirrored: boolean,
): StageBox[] {
  const stageW = 360;
  const stageH = 92;
  const count = placements.length;
  if (!count) return [];

  if (mirrored) {
    // 镜像模式：多块屏幕居中平滑重叠，主屏/当前屏在最上层。
    const baseW = 128;
    const baseH = 74;
    return placements.map((item, idx) => {
      const isCurrent = item.deviceId === currentDeviceId;
      const offset = (idx - (count - 1) / 2) * 10;
      const scale = isCurrent || item.isMain ? 1 : 0.94;
      const w = baseW * scale;
      const h = baseH * scale;
      return {
        key: String(item.nativeId),
        deviceId: item.deviceId,
        name: item.name || `显示器 ${item.nativeId}`,
        isMain: item.isMain,
        isCurrent,
        left: (stageW - w) / 2 + offset,
        top: (stageH - h) / 2 - offset * 0.45,
        width: w,
        height: h,
        zIndex: isCurrent ? 30 : item.isMain ? 20 : 10 + idx,
        dimmed: !isCurrent && !item.isMain,
      };
    });
  }

  const valid = placements.every(p => p.width > 0 && p.height > 0);
  if (!valid) {
    const gap = 14;
    const boxW = Math.min(136, (stageW - gap * (count - 1) - 24) / count);
    const boxH = 72;
    const totalW = count * boxW + (count - 1) * gap;
    const startX = (stageW - totalW) / 2;
    return placements.map((item, idx) => ({
      key: String(item.nativeId),
      deviceId: item.deviceId,
      name: item.name || `显示器 ${item.nativeId}`,
      isMain: item.isMain,
      isCurrent: item.deviceId === currentDeviceId,
      left: startX + idx * (boxW + gap),
      top: (stageH - boxH) / 2,
      width: boxW,
      height: boxH,
      zIndex: item.deviceId === currentDeviceId ? 20 : 10,
      dimmed: false,
    }));
  }

  const minX = Math.min(...placements.map(p => p.x));
  const minY = Math.min(...placements.map(p => p.y));
  const maxX = Math.max(...placements.map(p => p.x + p.width));
  const maxY = Math.max(...placements.map(p => p.y + p.height));
  const spanW = Math.max(1, maxX - minX);
  const spanH = Math.max(1, maxY - minY);
  const padX = 28;
  const padY = 6;
  const scale = Math.min((stageW - padX * 2) / spanW, (stageH - padY * 2) / spanH);
  const drawnW = spanW * scale;
  const drawnH = spanH * scale;
  const offsetX = (stageW - drawnW) / 2;
  const offsetY = (stageH - drawnH) / 2;

  return placements.map(item => {
    const rawW = item.width * scale;
    const rawH = item.height * scale;
    const gapX = Math.min(12, Math.max(6, rawW * 0.08));
    const gapY = Math.min(8, Math.max(4, rawH * 0.08));
    const w = Math.max(44, rawW - gapX);
    const h = Math.max(28, rawH - gapY);
    const cx = offsetX + (item.x - minX) * scale + rawW / 2;
    const cy = offsetY + (item.y - minY) * scale + rawH / 2;
    const isCurrent = item.deviceId === currentDeviceId;
    return {
      key: String(item.nativeId),
      deviceId: item.deviceId,
      name: item.name || `显示器 ${item.nativeId}`,
      isMain: item.isMain,
      isCurrent,
      left: cx - w / 2,
      top: cy - h / 2,
      width: w,
      height: h,
      zIndex: isCurrent ? 20 : 10,
      dimmed: false,
    };
  });
}

/** 版本 B：显示器详情弹窗的双屏控制台（微缩拓扑舞台 + 主屏设置 + 扩展/镜像切换 + 2×2 规格卡）。 */
export function DisplayConsole({
  api,
  detail,
  displays,
  removed,
  onSelectDevice,
  onChanged,
}: {
  api: Api;
  detail: Device;
  displays: Device[];
  removed: boolean;
  onSelectDevice: (device: Device) => void;
  onChanged?: () => void;
}) {
  const [state, setState] = useState<MirrorState | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<'mirror' | 'main' | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (api.preview || removed) return;
    let alive = true;
    setLoading(true);
    setError('');
    setNotice('');
    void api.request<MirrorState>('display_mirror_state', { id: detail.id })
      .then(result => { if (alive) setState(result); })
      .catch(cause => { if (alive) setError(cause instanceof Error ? cause.message : String(cause)); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [api, detail.id, removed]);

  async function reloadState() {
    if (api.preview || removed || busy || loading) return;
    setLoading(true);
    setError('');
    try {
      setState(await api.request<MirrorState>('display_mirror_state', { id: detail.id }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setLoading(false);
    }
  }

  async function applyMirror(nextMode: DisplayMode) {
    if (api.preview || removed || busy || loading || !state?.canToggle) return;
    const mirrored = nextMode === 'mirror';
    if (mirrored === state.mirrored) return;
    setBusy('mirror');
    setError('');
    setNotice('');
    try {
      const updated = await api.request<MirrorState>('display_set_mirror', { id: detail.id, mirrored });
      setState(updated);
      setNotice(updated.mirrored ? '已切换为镜像显示' : '已切换为扩展显示');
      onChanged?.();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(null);
    }
  }

  async function applySetMain() {
    if (api.preview || removed || busy || loading || !state?.canSetMain) return;
    setBusy('main');
    setError('');
    setNotice('');
    try {
      const updated = await api.request<MirrorState>('display_set_main', { id: detail.id });
      setState(updated);
      setNotice(`已将 ${detail.name} 设为主显示器`);
      onChanged?.();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(null);
    }
  }

  const fallbackPlacements = useMemo<DisplayPlacement[]>(() => {
    const source = displays.length ? displays : [detail];
    return source.map((d, idx) => ({
      nativeId: idx + 1,
      deviceId: d.id,
      name: d.name,
      isMain: d.displayConnection === 'built-in' || (idx === 0 && !source.some(item => item.displayConnection === 'built-in')),
      mirrored: false,
      x: idx * 2120,
      y: 0,
      width: d.displayConnection === 'built-in' ? 1512 : 1920,
      height: d.displayConnection === 'built-in' ? 982 : 1080,
    }));
  }, [detail, displays]);

  const placements = state?.displays?.length ? state.displays : fallbackPlacements;
  const mirrored = Boolean(state?.mirrored);
  const stageBoxes = useMemo(
    () => layoutStage(placements, detail.id, mirrored),
    [placements, detail.id, mirrored],
  );
  const modeValue: DisplayMode = mirrored ? 'mirror' : 'extend';
  const mirrorDisabled = api.preview || removed || Boolean(busy) || loading || !state?.canToggle;
  const isMain = state ? state.isMain : Boolean(placements.find(p => p.deviceId === detail.id)?.isMain);
  const canSetMain = !api.preview && !removed && !busy && !loading && Boolean(state?.canSetMain);
  const count = state?.onlineCount ?? placements.length;
  const stageCaption = api.preview
    ? `示例布局 · ${count} 台显示器`
    : removed
      ? '设备已断开'
      : busy === 'mirror'
        ? '正在切换显示模式…'
        : busy === 'main'
          ? '正在切换主显示器…'
          : mirrored
            ? `镜像中 · ${count} 台同步画面`
            : count >= 2
              ? `扩展中 · ${count} 台独立桌面`
              : '单显示器模式';

  const statusBadge = removed
    ? { label: '已断开', cls: 'is-muted' }
    : mirrored
      ? { label: '镜像中', cls: 'is-amber' }
      : { label: '扩展中', cls: 'is-green' };

  const roleText = [
    isMain ? '主显示器' : '副显示器',
    displayType(detail),
  ].join(' · ');

  return (
    <div className="dc-display-console">
      {/* 微缩双屏可视化舞台 */}
      <div className="dc-display-stage" aria-label="显示器布局预览">
        <div className="dc-display-stage-canvas">
          {stageBoxes.map(box => {
            const target = box.deviceId ? displays.find(d => d.id === box.deviceId) : undefined;
            const clickable = Boolean(target && !box.isCurrent);
            return (
              <Button
                key={box.key}
                variant="ghost"
                className={
                  'dc-mini-screen' +
                  (box.isCurrent ? ' is-current' : '') +
                  (box.isMain ? ' is-main' : '') +
                  (box.dimmed ? ' is-dimmed' : '') +
                  (clickable ? ' is-clickable' : '')
                }
                style={{
                  left: `${(box.left / 360) * 100}%`,
                  top: `${(box.top / 92) * 100}%`,
                  width: `${(box.width / 360) * 100}%`,
                  height: `${(box.height / 92) * 100}%`,
                  zIndex: box.zIndex,
                }}
                disabled={!clickable}
                title={clickable ? `查看 ${box.name} 详情` : `${box.name}${box.isMain ? '（主显示器）' : ''}`}
                onClick={() => { if (target && clickable) onSelectDevice(target); }}
              >
                <span className="dc-mini-screen-top">
                  <i className="dc-mini-screen-bar" />
                  {box.isMain ? <i className="dc-mini-screen-dot" aria-label="主显示器" /> : null}
                </span>
                <span className="dc-mini-screen-name">{box.name}</span>
                <i className="dc-mini-screen-dock" />
              </Button>
            );
          })}
        </div>
        <span className="dc-display-stage-cap">{stageCaption}</span>
      </div>

      {/* 名称 + 状态 + 主屏设置 + 紧凑扩展/镜像开关 */}
      <div className="dc-display-control-row">
        <div className="dc-display-title-block">
          <div className="dc-display-title-line">
            <h3>{detail.name}</h3>
            <span className={'dc-display-pill ' + statusBadge.cls}>{statusBadge.label}</span>
          </div>
          <div className="dc-display-meta-line">
            <span>{roleText}</span>
            {canSetMain ? (
              <Button
                variant="ghost"
                className="dc-display-main-btn"
                onClick={() => void applySetMain()}
              >
                设为主屏
              </Button>
            ) : !api.preview && !removed && state && !state.isMain && state.setMainReason ? (
              <span className="dc-display-meta-hint">· {state.setMainReason}</span>
            ) : null}
          </div>
        </div>
        <SegmentedControl<DisplayMode>
          className="dc-display-mode-switch"
          label="切换扩展或镜像"
          value={modeValue}
          disabled={mirrorDisabled}
          onChange={next => { if (!mirrorDisabled) void applyMirror(next); }}
          options={[
            { id: 'dc-mirror-extend', value: 'extend', label: '扩展' },
            { id: 'dc-mirror-on', value: 'mirror', label: '镜像' },
          ]}
        />
      </div>

      {error ? (
        <InlineNotice className="dc-warning" tone="error">
          {error}
          <Button variant="ghost" className="dc-button" disabled={Boolean(busy) || loading || api.preview} onClick={() => void reloadState()}>
            重试
          </Button>
        </InlineNotice>
      ) : notice ? (
        <p className="dc-display-mirror-feedback" role="status">{notice}</p>
      ) : null}

      {/* 2×2 规格指标卡 */}
      <div className="dc-display-metrics" aria-label="显示器规格">
        <div className="dc-display-metric">
          <span>像素分辨率</span>
          <strong>{detail.pixelResolution || '未提供'}</strong>
        </div>
        <div className="dc-display-metric">
          <span>逻辑尺寸</span>
          <strong>{detail.logicalResolution || '未提供'}</strong>
        </div>
        <div className="dc-display-metric">
          <span>刷新率</span>
          <strong>{detail.refreshRate || '未提供'}</strong>
        </div>
        <div className="dc-display-metric">
          <span>屏幕类型</span>
          <strong>{displayType(detail)}</strong>
        </div>
      </div>
    </div>
  );
}
