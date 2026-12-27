import { useEffect, useRef } from 'react';

interface Snowflake {
  x: number;
  y: number;
  radius: number;
  vx: number;
  vy: number;
  alpha: number;
  wobblePhase: number;
  wobbleAmp: number;
  layer: number;
}

interface SnowFogCanvasProps {
  intensity?: 'normal' | 'storm';
  className?: string;
}

export function SnowFogCanvas({ intensity = 'normal', className = '' }: SnowFogCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let width = 1280;
    let height = 720;

    const resize = () => {
      const parent = canvas.parentElement;
      const w = parent ? parent.clientWidth : window.innerWidth;
      const h = parent ? parent.clientHeight : window.innerHeight;
      width = Math.max(320, w);
      height = Math.max(180, h);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    const flakeCount = intensity === 'storm' ? 95 : 70;
    const windMultiplier = intensity === 'storm' ? 1.15 : 1;

    const flakes: Snowflake[] = Array.from({ length: flakeCount }, () => {
      const layer = Math.floor(Math.random() * 3); // 0 far, 1 mid, 2 near
      return {
        x: Math.random() * width,
        y: Math.random() * height,
        radius: layer === 0 ? 0.8 + Math.random() * 0.7 : layer === 1 ? 1.1 + Math.random() * 0.8 : 1.4 + Math.random() * 0.9,
        vx: (layer === 0 ? -0.15 : layer === 1 ? -0.25 : -0.35) * windMultiplier,
        vy: (layer === 0 ? 0.35 : layer === 1 ? 0.55 : 0.8) * windMultiplier + Math.random() * 0.25,
        alpha: layer === 0 ? 0.18 + Math.random() * 0.1 : layer === 1 ? 0.24 + Math.random() * 0.12 : 0.28 + Math.random() * 0.1,
        wobblePhase: Math.random() * Math.PI * 2,
        wobbleAmp: 0.12 + Math.random() * 0.28,
        layer,
      };
    });

    const fogBands = [
      { x: 0, speed: 0.35, yRatio: 0.82, radiusX: 460, radiusY: 110, alpha: 0.14 },
      { x: width * 0.5, speed: 0.22, yRatio: 0.9, radiusX: 520, radiusY: 130, alpha: 0.19 },
      { x: width * 0.9, speed: 0.48, yRatio: 0.86, radiusX: 420, radiusY: 95, alpha: 0.15 },
    ];

    let tick = 0;

    const draw = () => {
      tick += 0.016;
      ctx.clearRect(0, 0, width, height);

      // Subtle drifting bottom fog clouds
      for (const band of fogBands) {
        band.x -= band.speed * windMultiplier;
        if (band.x + band.radiusX < -100) {
          band.x = width + band.radiusX;
        }
        const grad = ctx.createRadialGradient(
          band.x,
          height * band.yRatio,
          10,
          band.x,
          height * band.yRatio,
          band.radiusX,
        );
        grad.addColorStop(0, `rgba(186, 230, 253, ${band.alpha})`);
        grad.addColorStop(0.55, `rgba(148, 163, 184, ${band.alpha * 0.45})`);
        grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
        ctx.fillStyle = grad;
        ctx.save();
        ctx.translate(band.x, height * band.yRatio);
        ctx.scale(1, band.radiusY / band.radiusX);
        ctx.beginPath();
        ctx.arc(0, 0, band.radiusX, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Soft small round snowflakes (no diagonal streaks)
      for (const f of flakes) {
        f.x += f.vx + Math.sin(tick * 0.9 + f.wobblePhase) * f.wobbleAmp;
        f.y += f.vy;

        if (f.y > height + 8) {
          f.y = -6;
          f.x = Math.random() * (width + 40);
        }
        if (f.x < -8) {
          f.x = width + 8;
        }

        ctx.fillStyle = `rgba(220, 238, 255, ${f.alpha})`;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.radius, 0, Math.PI * 2);
        ctx.fill();
      }

      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [intensity]);

  return (
    <canvas
      ref={canvasRef}
      className={`pointer-events-none absolute inset-0 h-full w-full ${className}`}
      aria-hidden="true"
    />
  );
}
