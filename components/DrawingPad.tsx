import React, { useCallback, useEffect, useRef, useState } from 'react';

interface DrawingPadProps {
  onChange: (dataUrl: string | null) => void;
  onDrawingStateChange?: (hasDrawing: boolean) => void;
}

const COLORS = [
  { value: '#fffdf5', name: '白色' },
  { value: '#ff5a50', name: '红色' },
  { value: '#35b9d6', name: '蓝色' },
  { value: '#75d66f', name: '绿色' },
  { value: '#ffd868', name: '黄色' },
];
const CANVAS_SIZE = 1024;
const CENTER = CANVAS_SIZE / 2;
const OUTER_RADIUS = 472;
const INNER_RADIUS = 168;

type Point = { x: number; y: number; pressure: number };

export const DrawingPad: React.FC<DrawingPadProps> = ({ onChange, onDrawingStateChange }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef<Point | null>(null);
  const hasDrawingRef = useRef(false);
  const [color, setColor] = useState(COLORS[0].value);
  const colorRef = useRef(color);

  useEffect(() => {
    colorRef.current = color;
  }, [color]);

  const getPoint = useCallback((event: React.PointerEvent<HTMLCanvasElement>): Point => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: CENTER, y: CENTER, pressure: 0.55 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * CANVAS_SIZE,
      y: ((event.clientY - rect.top) / rect.height) * CANVAS_SIZE,
      pressure: event.pressure && event.pressure > 0 ? event.pressure : 0.55,
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.imageSmoothingEnabled = true;
  }, []);

  const strokeInRecordRing = useCallback((ctx: CanvasRenderingContext2D, stroke: () => void) => {
    ctx.save();
    ctx.beginPath();
    ctx.arc(CENTER, CENTER, OUTER_RADIUS, 0, Math.PI * 2);
    ctx.arc(CENTER, CENTER, INNER_RADIUS, 0, Math.PI * 2, true);
    ctx.clip('evenodd');
    stroke();
    ctx.restore();
  }, []);

  const commit = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (!hasDrawingRef.current) {
      onChange(null);
      onDrawingStateChange?.(false);
      return;
    }
    const dataUrl = canvas.toDataURL('image/png');
    onChange(dataUrl);
    onDrawingStateChange?.(true);
  }, [onChange, onDrawingStateChange]);

  const handlePointerDown = useCallback((event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    canvas.setPointerCapture(event.pointerId);
    drawingRef.current = true;
    lastPointRef.current = getPoint(event);
    ctx.strokeStyle = colorRef.current;
    ctx.lineWidth = 42;
  }, [getPoint]);

  const handlePointerMove = useCallback((event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    const lastPoint = lastPointRef.current;
    if (!canvas || !ctx || !lastPoint) return;

    const point = getPoint(event);
    const lineWidth = 30 + point.pressure * 24;
    strokeInRecordRing(ctx, () => {
      const midX = (lastPoint.x + point.x) / 2;
      const midY = (lastPoint.y + point.y) / 2;
      const drawStroke = () => {
        ctx.beginPath();
        ctx.moveTo(lastPoint.x, lastPoint.y);
        ctx.quadraticCurveTo(lastPoint.x, lastPoint.y, midX, midY);
        ctx.stroke();
      };

      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = colorRef.current === '#fffdf5'
        ? 'rgba(255, 253, 245, 0.34)'
        : 'rgba(255, 248, 232, 0.36)';
      ctx.lineWidth = lineWidth + 16;
      drawStroke();

      ctx.strokeStyle = colorRef.current;
      ctx.lineWidth = lineWidth;
      drawStroke();
    });
    hasDrawingRef.current = true;
    lastPointRef.current = point;
  }, [getPoint, strokeInRecordRing]);

  const stopDrawing = useCallback((event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    lastPointRef.current = null;
    event.currentTarget.releasePointerCapture(event.pointerId);
    commit();
  }, [commit]);

  const clear = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
    hasDrawingRef.current = false;
    onChange(null);
    onDrawingStateChange?.(false);
  }, [onChange, onDrawingStateChange]);

  return (
    <div className="drawing-pad">
      <div className="record-drawing-surface">
        <canvas
          ref={canvasRef}
          width={CANVAS_SIZE}
          height={CANVAS_SIZE}
          aria-label="在唱片上画画"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={stopDrawing}
          onPointerCancel={stopDrawing}
        />
      </div>
      <div className="drawing-tools" aria-label="画笔颜色">
        <div className="drawing-colors">
          {COLORS.map(item => (
            <button
              key={item.value}
              type="button"
              className={item.value === color ? 'is-selected' : ''}
              style={{ background: item.value }}
              onClick={() => setColor(item.value)}
              aria-label={`选择${item.name}`}
            />
          ))}
        </div>
        <button type="button" className="drawing-clear" onClick={clear}>
          清除
        </button>
      </div>
    </div>
  );
};
