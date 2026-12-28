import type { FighterId } from '../data/roster';
import type { PlayerSide } from './stageChannel';

const UE_BASE = '/ue-remote/remote/preset/RoboWarsPreset/function';

export interface UeRemoteResponse {
  ok: boolean;
  status: number;
  error?: string;
}

async function callUeFunction(
  functionName:
    | 'SelectFighter'
    | 'StartIntro'
    | 'PlayMatchAftermath'
    | 'ResetStage'
    | 'ToggleAudio',
  parameters: Record<string, unknown>,
): Promise<UeRemoteResponse> {
  try {
    const res = await fetch(`${UE_BASE}/${functionName}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        parameters,
        generateTransaction: false,
      }),
    });
    if (!res.ok) {
      return { ok: false, status: res.status, error: `HTTP ${res.status}` };
    }
    return { ok: true, status: res.status };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error: err instanceof Error ? err.message : 'UE Remote unreachable',
    };
  }
}

export async function uePing(): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 1400);
    const res = await fetch('/ue-remote/remote/info', {
      method: 'GET',
      signal: controller.signal,
    });
    window.clearTimeout(timer);
    return res.ok;
  } catch {
    return false;
  }
}

export function ueSelectFighter(
  side: PlayerSide,
  fighterId: FighterId,
  teamName: string,
): Promise<UeRemoteResponse> {
  return callUeFunction('SelectFighter', {
    Side: side,
    FighterId: fighterId,
    TeamName: teamName,
  });
}

export function ueStartIntro(
  p1Id: FighterId,
  p2Id: FighterId,
  teamA: string,
  teamB: string,
  round: number,
): Promise<UeRemoteResponse> {
  return callUeFunction('StartIntro', {
    P1FighterId: p1Id,
    P2FighterId: p2Id,
    TeamAName: teamA,
    TeamBName: teamB,
    Round: round,
  });
}

export function uePlayMatchAftermath(
  winnerSide: PlayerSide,
  p1Id: FighterId,
  p2Id: FighterId,
  sfxEnabled: boolean,
): Promise<UeRemoteResponse> {
  return callUeFunction('PlayMatchAftermath', {
    WinnerSide: winnerSide,
    P1FighterId: p1Id,
    P2FighterId: p2Id,
    SfxEnabled: sfxEnabled,
  });
}

export function ueResetStage(): Promise<UeRemoteResponse> {
  return callUeFunction('ResetStage', {});
}

export function ueToggleAudio(
  sfxEnabled: boolean,
  sfxVolume: number,
): Promise<UeRemoteResponse> {
  return callUeFunction('ToggleAudio', {
    Muted: !sfxEnabled,
    SfxEnabled: sfxEnabled,
    Volume: Number(Math.max(0, Math.min(100, sfxVolume)) / 100),
  });
}
