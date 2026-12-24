"use client"

import { Expand, X } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { loadFigure } from "@/lib/quiz/default-questions"
import { questionImages, type Question } from "@/lib/quiz/types"
import { cn } from "@/lib/utils"

/**
 * Figure copiate dal PDF per un quesito. Tocca una figura per ingrandirla a
 * tutto schermo (utile per tabelle e serie di figure piccole).
 */
export function QuestionImages({
  question,
  className,
  imgClassName,
}: {
  question: Pick<Question, "image" | "images" | "code">
  className?: string
  imgClassName?: string
}) {
  const own = questionImages(question)
  const [fetched, setFetched] = useState<string[]>([])
  useEffect(() => {
    if (!own.length && question.code) void loadFigure(question.code).then((f) => setFetched(f?.images ?? []))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [question.code])
  const images = own.length ? own : fetched
  const [zoomed, setZoomed] = useState<string | null>(null)
  const [scale, setScale] = useState(1)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const pinchRef = useRef<{ d: number; scale: number; x: number; y: number; ox: number; oy: number } | null>(null)
  const openZoom = (src: string) => { setScale(1); setOffset({ x: 0, y: 0 }); setZoomed(src) }
  const dist = (t: React.TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY)
  if (!images.length) return null

  return (
    <>
      <div className={cn("flex flex-col items-center gap-2", className)}>
        {images.map((src, i) => (
          <button
            key={`${i}-${src.slice(0, 32)}`}
            type="button"
            onClick={() => openZoom(src)}
            aria-label={`Ingrandisci figura ${i + 1}${question.code ? ` del quesito ${question.code}` : ""}`}
            className="group relative block max-w-full"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={src}
              alt={`Figura ${i + 1} della domanda`}
              className={cn("mx-auto max-h-72 max-w-full rounded-xl bg-white object-contain", imgClassName)}
            />
            <span className="absolute bottom-1.5 right-1.5 flex items-center gap-1 rounded-full bg-black/60 px-2 py-1 text-[10px] font-bold text-white opacity-80">
              <Expand className="size-3" aria-hidden /> Ingrandisci
            </span>
          </button>
        ))}
      </div>

      {zoomed && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Figura ingrandita"
          className="fixed inset-0 z-50 flex touch-none items-center justify-center overflow-hidden bg-black/90 p-3"
          onClick={() => { if (scale <= 1) setZoomed(null) }}
          onTouchStart={(e) => {
            if (e.touches.length === 2) pinchRef.current = { d: dist(e.touches), scale, x: 0, y: 0, ox: offset.x, oy: offset.y }
            else if (e.touches.length === 1) pinchRef.current = { d: 0, scale, x: e.touches[0].clientX, y: e.touches[0].clientY, ox: offset.x, oy: offset.y }
          }}
          onTouchMove={(e) => {
            const p = pinchRef.current
            if (!p) return
            if (e.touches.length === 2 && p.d > 0) setScale(Math.min(5, Math.max(1, p.scale * (dist(e.touches) / p.d))))
            else if (e.touches.length === 1 && scale > 1)
              setOffset({ x: p.ox + e.touches[0].clientX - p.x, y: p.oy + e.touches[0].clientY - p.y })
          }}
          onTouchEnd={() => { pinchRef.current = null; if (scale <= 1) setOffset({ x: 0, y: 0 }) }}
          onDoubleClick={() => { setScale(scale > 1 ? 1 : 2.5); setOffset({ x: 0, y: 0 }) }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={zoomed} alt="Figura della domanda ingrandita" draggable={false} style={{ transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})` }} className="max-h-full max-w-full select-none rounded-xl bg-white object-contain" />
          <button
            type="button"
            onClick={() => setZoomed(null)}
            aria-label="Chiudi figura ingrandita"
            className="absolute right-4 top-16 flex size-11 items-center justify-center rounded-full bg-white text-black"
          >
            <X className="size-5" aria-hidden />
          </button>
        </div>
      )}
    </>
  )
}
