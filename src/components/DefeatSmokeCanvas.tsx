import { useEffect, useRef } from 'react';
import type { PlayerSide } from '../lib/stageChannel';

interface SmokePuff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  gray: number;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

interface DefeatSmokeCanvasProps {
  active: boolean;
  loserSide: PlayerSide;
  winnerAccentHex: string;
  triggerKey: number;
}

export function DefeatSmokeCanvas({
  active,
  loserSide,
  winnerAccentHex,
  triggerKey,
}: DefeatSmokeCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !active) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const parent = canvas.parentElement;
    const width = Math.max(320, parent ? parent.clientWidth : window.innerWidth);
    const height = Math.max(180, parent ? parent.clientHeight : window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const originX = loserSide === 'P1' ? width * 0.28 : width * 0.72;
    const originY = height * 0.62;

    const puffs: SmokePuff[] = [];
    const sparks: Spark[] = [];

    const spawnBurst = (count: number) => {
      for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 1.5 + Math.random() * 11;
        sparks.push({
          x: originX + (Math.random() - 0.5) * 90,
          y: originY + (Math.random() - 0.5) * 140,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 3.5,
          life: 0,
          maxLife: 24 + Math.random() * 34,
          size: 2 + Math.random() * 3.5,
          color: i % 3 === 0 ? '#ffffff' : i % 2 === 0 ? winnerAccentHex : '#f97316',
        });
      }
    };

    spawnBurst(55);

    let frame = 0;
    let rafId = 0;

    const render = () => {
      frame += 1;
      ctx.clearRect(0, 0, width, height);

      // Spawn light wispy sparks/mist so the loser's 3D defeat collapse stays clearly visible
      if (frame < 75 && frame % 4 === 0) {
        puffs.push({
          x: originX + (Math.random() - 0.5) * 110,
          y: originY + (Math.random() - 0.3) * 90,
          vx: (Math.random() - 0.5) * 1.6 - 0.4,
          vy: -1.4 - Math.random() * 1.9,
          radius: 16 + Math.random() * 18,
          maxRadius: 72 + Math.random() * 58,
          life: 0,
          maxLife: 48 + Math.random() * 34,
          gray: 28 + Math.floor(Math.random() * 40),
        });
      }

      if (frame === 14) spawnBurst(34);
      if (frame === 30) spawnBurst(22);

      // Draw translucent wisps (keeps 3D collapse silhouette crisp!)
      for (let i = puffs.length - 1; i >= 0; i--) {
        const p = puffs[i];
        p.life += 1;
        if (p.life >= p.maxLife) {
          puffs.splice(i, 1);
          continue;
        }
        const t = p.life / p.maxLife;
        p.x += p.vx;
        p.y += p.vy;
        p.radius += (p.maxRadius - p.radius) * 0.04;
        const alpha = (1 - t) * 0.22;

        const g = ctx.createRadialGradient(p.x, p.y, p.radius * 0.1, p.x, p.y, p.radius);
        g.addColorStop(0, `rgba(${p.gray}, ${p.gray + 8}, ${p.gray + 18}, ${alpha})`);
        g.addColorStop(0.55, `rgba(${p.gray}, ${p.gray + 5}, ${p.gray + 12}, ${alpha * 0.55})`);
        g.addColorStop(1, 'rgba(2, 6, 23, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fill();
      }

      // Draw electric / ember sparks
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.life += 1;
        if (s.life >= s.maxLife) {
          sparks.splice(i, 1);
          continue;
        }
        const t = s.life / s.maxLife;
        s.x += s.vx;
        s.y += s.vy;
        s.vy += 0.24; // gravity
        s.vx *= 0.985;

        ctx.save();
        ctx.globalAlpha = 1 - t;
        ctx.strokeStyle = s.color;
        ctx.lineWidth = s.size;
        ctx.lineCap = 'round';
        ctx.shadowBlur = 10;
        ctx.shadowColor = s.color;
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(s.x - s.vx * 1.8, s.y - s.vy * 1.8);
        ctx.stroke();
        ctx.restore();
      }

      if (frame < 240 || puffs.length > 0 || sparks.length > 0) {
        rafId = window.requestAnimationFrame(render);
      }
    };

    rafId = window.requestAnimationFrame(render);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [active, loserSide, winnerAccentHex, triggerKey]);

  if (!active) return null;

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none absolute inset-0 z-30 h-full w-full"
      aria-hidden="true"
    />
  );
}
