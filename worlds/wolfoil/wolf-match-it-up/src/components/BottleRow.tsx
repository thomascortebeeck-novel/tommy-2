import { useState } from 'react';
import { AnimatePresence, motion, type PanInfo } from 'framer-motion';
import type { Bottle, BottleId } from '../types';

interface Props {
  bottles: Bottle[];
  selected?: BottleId | null;
  disabled?: boolean;
  onPick: (id: BottleId) => void;
  onDragStateChange?: (dragging: boolean) => void;
}

const DROP_ZONE_ID = 'banner-drop-zone';

function pointerInsideDropZone(info: PanInfo): boolean {
  const el = document.getElementById(DROP_ZONE_ID);
  if (!el) return false;
  const r = el.getBoundingClientRect();
  const { x, y } = info.point;
  return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
}

export function BottleRow({
  bottles,
  selected,
  disabled,
  onPick,
  onDragStateChange,
}: Props) {
  const [absorbing, setAbsorbing] = useState<BottleId | null>(null);
  const [draggingId, setDraggingId] = useState<BottleId | null>(null);

  const trigger = (id: BottleId) => {
    if (disabled || absorbing) return;
    setAbsorbing(id);
    window.setTimeout(() => {
      onPick(id);
      setAbsorbing(null);
    }, 220);
  };

  const handleDragEnd = (id: BottleId, info: PanInfo) => {
    setDraggingId(null);
    onDragStateChange?.(false);
    if (pointerInsideDropZone(info)) {
      trigger(id);
    }
    // Otherwise: dragSnapToOrigin animates the bottle back into place.
  };

  return (
    <div className="relative">
      <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-wolf-cyan/25 to-transparent" />
      <div className="relative grid grid-cols-3 gap-2 px-3 pt-4 pb-3">
        {bottles.map((b) => {
          const isSel = selected === b.id;
          const isAbsorb = absorbing === b.id;
          const isDimmed =
            draggingId !== null && draggingId !== b.id;
          return (
            <div
              key={b.id}
              className="group relative flex flex-col items-center"
            >
              <AnimatePresence>
                {!isAbsorb && (
                  <motion.div
                    key={b.id}
                    drag={!disabled && !absorbing}
                    dragSnapToOrigin
                    dragElastic={0.3}
                    dragMomentum={false}
                    whileDrag={{ scale: 1.18, zIndex: 50 }}
                    onDragStart={() => {
                      setDraggingId(b.id);
                      onDragStateChange?.(true);
                    }}
                    onDragEnd={(_, info) => handleDragEnd(b.id, info)}
                    initial={{ y: 12, opacity: 0 }}
                    animate={{
                      y: isSel ? -8 : 0,
                      opacity: isDimmed ? 0.35 : 1,
                      scale: isSel ? 1.05 : 1,
                    }}
                    exit={{ y: -160, opacity: 0, scale: 0.6 }}
                    transition={{ type: 'spring', stiffness: 320, damping: 24 }}
                    className="flex cursor-grab flex-col items-center touch-none active:cursor-grabbing"
                    aria-label={b.label}
                    role="button"
                  >
                    <img
                      src={b.image}
                      alt={b.label}
                      draggable={false}
                      className="h-28 select-none object-contain drop-shadow-[0_8px_18px_rgba(0,0,0,0.5)] pointer-events-none"
                    />
                    <div
                      className={`mt-1.5 line-clamp-2 h-8 px-1 text-center font-display text-[12px] font-bold leading-tight tracking-tight [text-wrap:balance] transition ${
                        isSel ? 'text-white' : 'text-white/80'
                      }`}
                    >
                      {b.short}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
              {isSel && (
                <div className="absolute -inset-1 -z-10 rounded-2xl bg-wolf-cyan/20 ring-2 ring-wolf-cyan blur-[1px]" />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
