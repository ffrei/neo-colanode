import { VisuallyHidden } from '@radix-ui/react-visually-hidden';
import { inArray, useLiveQuery as useDbLiveQuery } from '@tanstack/react-db';
import { useNavigate } from '@tanstack/react-router';
import {
  ChevronLeft,
  ChevronRight,
  Info,
  RotateCcw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { DownloadStatus, LocalFileNode } from '@colanode/client/types';
import { FileDownloadProgress } from '@colanode/ui/components/files/file-download-progress';
import { FileSaveButton } from '@colanode/ui/components/files/file-save-button';
import { FileImageThumbnail } from '@colanode/ui/components/files/file-thumbnail';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@colanode/ui/components/ui/dialog';
import { useWorkspace } from '@colanode/ui/contexts/workspace';
import { useLiveQuery } from '@colanode/ui/hooks/use-live-query';
import { cn } from '@colanode/ui/lib/utils';

const MIN_SCALE = 1;
const MAX_SCALE = 8;
const BUTTON_ZOOM_FACTOR = 1.5;
const DOUBLE_CLICK_SCALE = 2.5;

interface Transform {
  scale: number;
  x: number;
  y: number;
}

const IDENTITY: Transform = { scale: 1, x: 0, y: 0 };

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max);

interface ImageLightboxProps {
  /** File ids in display order; non-image files are ignored. */
  fileIds: string[];
  initialFileId: string;
  onClose: () => void;
}

export const ImageLightbox = ({
  fileIds,
  initialFileId,
  onClose,
}: ImageLightboxProps) => {
  const workspace = useWorkspace();
  const navigate = useNavigate();

  const filesQuery = useDbLiveQuery(
    (q) =>
      q
        .from({ nodes: workspace.collections.nodes })
        .where(({ nodes }) => inArray(nodes.id, fileIds)),
    [workspace.userId, fileIds]
  );

  // Keep the document order, only images.
  const images = useMemo(() => {
    const byId = new Map(
      (filesQuery.data ?? []).map((node) => [node.id, node])
    );
    return fileIds.flatMap((id) => {
      const node = byId.get(id);
      return node?.type === 'file' && node.subtype === 'image'
        ? [node as LocalFileNode]
        : [];
    });
  }, [filesQuery.data, fileIds]);

  const [currentId, setCurrentId] = useState(initialFileId);
  const index = Math.max(
    images.findIndex((image) => image.id === currentId),
    0
  );
  const current = images[index];
  const count = images.length;

  const goTo = useCallback(
    (offset: number) => {
      if (count < 2) {
        return;
      }
      const next = images[(index + offset + count) % count];
      if (next) {
        setCurrentId(next.id);
      }
    },
    [images, index, count]
  );

  const zoom = useImageZoom(current?.id);

  const handleKeyDown = (event: React.KeyboardEvent) => {
    switch (event.key) {
      case 'ArrowLeft':
        goTo(-1);
        break;
      case 'ArrowRight':
        goTo(1);
        break;
      case '+':
      case '=':
        zoom.zoomBy(BUTTON_ZOOM_FACTOR);
        break;
      case '-':
        zoom.zoomBy(1 / BUTTON_ZOOM_FACTOR);
        break;
      case '0':
        zoom.reset();
        break;
      default:
        return;
    }
    event.preventDefault();
  };

  return (
    <Dialog open={true} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        showCloseButton={false}
        onKeyDown={handleKeyDown}
        className="flex flex-col gap-0 p-0 w-screen h-screen max-w-none sm:max-w-none max-h-none rounded-none border-none bg-black/95 text-white"
      >
        <VisuallyHidden>
          <DialogTitle>{current?.name ?? 'Image'}</DialogTitle>
          <DialogDescription>
            Image viewer. Use the arrow keys to navigate and + / - to zoom.
          </DialogDescription>
        </VisuallyHidden>

        <div className="flex flex-row items-center gap-2 px-4 py-2 z-10">
          <div className="flex flex-col min-w-0 grow">
            <span className="text-sm font-medium truncate">
              {current?.name}
            </span>
            {count > 1 && (
              <span className="text-xs text-white/60">
                {index + 1} / {count}
              </span>
            )}
          </div>
          <ToolbarButton
            label="Zoom out"
            onClick={() => zoom.zoomBy(1 / BUTTON_ZOOM_FACTOR)}
            disabled={zoom.transform.scale <= MIN_SCALE}
          >
            <ZoomOut className="size-5" />
          </ToolbarButton>
          <span className="w-12 text-center text-xs tabular-nums text-white/80">
            {Math.round(zoom.transform.scale * 100)}%
          </span>
          <ToolbarButton
            label="Zoom in"
            onClick={() => zoom.zoomBy(BUTTON_ZOOM_FACTOR)}
            disabled={zoom.transform.scale >= MAX_SCALE}
          >
            <ZoomIn className="size-5" />
          </ToolbarButton>
          <ToolbarButton
            label="Reset zoom"
            onClick={zoom.reset}
            disabled={zoom.transform.scale === 1}
          >
            <RotateCcw className="size-5" />
          </ToolbarButton>
          {current && (
            <>
              <ToolbarButton
                label="File details"
                onClick={() => {
                  onClose();
                  navigate({
                    from: '/workspace/$userId/$nodeId',
                    to: 'modal/$modalNodeId',
                    params: { modalNodeId: current.id },
                  });
                }}
              >
                <Info className="size-5" />
              </ToolbarButton>
              <div className="text-foreground">
                <FileSaveButton file={current} />
              </div>
            </>
          )}
          <ToolbarButton label="Close" onClick={onClose}>
            <X className="size-5" />
          </ToolbarButton>
        </div>

        <div className="relative grow overflow-hidden">
          {current && (
            <LightboxImage
              key={current.id}
              file={current}
              zoom={zoom}
              onSwipe={goTo}
            />
          )}
          {count > 1 && (
            <>
              <NavButton side="left" onClick={() => goTo(-1)} />
              <NavButton side="right" onClick={() => goTo(1)} />
            </>
          )}
        </div>

        {count > 1 && (
          <div className="flex flex-row justify-center gap-2 overflow-x-auto px-4 py-3">
            {images.map((image, i) => (
              <button
                key={image.id}
                type="button"
                aria-label={image.name}
                aria-current={i === index}
                onClick={() => setCurrentId(image.id)}
                className={cn(
                  'shrink-0 rounded-md border-2 p-0.5 transition-opacity',
                  i === index
                    ? 'border-white opacity-100'
                    : 'border-transparent opacity-50 hover:opacity-90'
                )}
              >
                <FileImageThumbnail
                  userId={workspace.userId}
                  file={image}
                  className="size-14 object-cover"
                />
              </button>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

const ToolbarButton = ({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) => (
  <button
    type="button"
    title={label}
    aria-label={label}
    onClick={onClick}
    disabled={disabled}
    className="rounded-md p-2 text-white/80 hover:bg-white/10 hover:text-white disabled:opacity-30 disabled:pointer-events-none"
  >
    {children}
  </button>
);

const NavButton = ({
  side,
  onClick,
}: {
  side: 'left' | 'right';
  onClick: () => void;
}) => (
  <button
    type="button"
    aria-label={side === 'left' ? 'Previous image' : 'Next image'}
    onClick={onClick}
    className={cn(
      'absolute top-1/2 -translate-y-1/2 rounded-full bg-black/50 p-2 text-white/80 hover:bg-black/70 hover:text-white',
      side === 'left' ? 'left-4' : 'right-4'
    )}
  >
    {side === 'left' ? (
      <ChevronLeft className="size-6" />
    ) : (
      <ChevronRight className="size-6" />
    )}
  </button>
);

type ImageZoom = ReturnType<typeof useImageZoom>;

/**
 * Zoom/pan state. The image is centered in the viewport and transformed with
 * translate(x, y) scale(s) around its center; points are expressed relative to
 * the viewport center.
 */
const useImageZoom = (resetKey: string | undefined) => {
  const [transform, setTransform] = useState<Transform>(IDENTITY);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    setTransform(IDENTITY);
  }, [resetKey]);

  // Keep the image covering the viewport when zoomed: no panning past edges.
  const constrain = useCallback((next: Transform): Transform => {
    const scale = clamp(next.scale, MIN_SCALE, MAX_SCALE);
    const viewport = viewportRef.current;
    const image = imageRef.current;
    if (!viewport || !image || scale === 1) {
      return { scale, x: 0, y: 0 };
    }
    const maxX = Math.max(
      (image.offsetWidth * scale - viewport.clientWidth) / 2,
      0
    );
    const maxY = Math.max(
      (image.offsetHeight * scale - viewport.clientHeight) / 2,
      0
    );
    return {
      scale,
      x: clamp(next.x, -maxX, maxX),
      y: clamp(next.y, -maxY, maxY),
    };
  }, []);

  /** Zoom by a factor, keeping the point under (px, py) fixed. */
  const zoomAt = useCallback(
    (factor: number, px = 0, py = 0) => {
      setTransform((prev) => {
        const scale = clamp(prev.scale * factor, MIN_SCALE, MAX_SCALE);
        const ratio = scale / prev.scale;
        return constrain({
          scale,
          x: px - (px - prev.x) * ratio,
          y: py - (py - prev.y) * ratio,
        });
      });
    },
    [constrain]
  );

  const zoomBy = useCallback((factor: number) => zoomAt(factor), [zoomAt]);
  const reset = useCallback(() => setTransform(IDENTITY), []);
  const panBy = useCallback(
    (dx: number, dy: number) =>
      setTransform((prev) =>
        constrain({ ...prev, x: prev.x + dx, y: prev.y + dy })
      ),
    [constrain]
  );

  /** Client coordinates to coordinates relative to the viewport center. */
  const toLocal = useCallback((clientX: number, clientY: number) => {
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect) {
      return { x: 0, y: 0 };
    }
    return {
      x: clientX - rect.left - rect.width / 2,
      y: clientY - rect.top - rect.height / 2,
    };
  }, []);

  return {
    transform,
    setTransform,
    viewportRef,
    imageRef,
    zoomAt,
    zoomBy,
    panBy,
    reset,
    toLocal,
  };
};

const SWIPE_THRESHOLD = 60;

const LightboxImage = ({
  file,
  zoom,
  onSwipe,
}: {
  file: LocalFileNode;
  zoom: ImageZoom;
  onSwipe: (offset: number) => void;
}) => {
  const workspace = useWorkspace();
  const localFileQuery = useLiveQuery({
    type: 'local.file.get',
    fileId: file.id,
    userId: workspace.userId,
    autoDownload: true,
  });

  // Active pointers, for drag (1 pointer) and pinch (2 pointers).
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{
    startX: number;
    lastX: number;
    lastY: number;
    pinchDistance: number | null;
    moved: boolean;
  } | null>(null);
  const [viewport, setViewport] = useState<HTMLDivElement | null>(null);

  const { zoomAt, panBy, toLocal } = zoom;

  // Wheel zoom: React's onWheel is passive, so preventDefault needs a native listener.
  useEffect(() => {
    if (!viewport) {
      return;
    }
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const { x, y } = toLocal(event.clientX, event.clientY);
      zoomAt(Math.exp(-event.deltaY * 0.002), x, y);
    };
    viewport.addEventListener('wheel', onWheel, { passive: false });
    return () => viewport.removeEventListener('wheel', onWheel);
  }, [viewport, zoomAt, toLocal]);

  const pinchDistance = () => {
    const [a, b] = [...pointers.current.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : null;
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) {
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
    });
    gesture.current = {
      startX: gesture.current?.startX ?? event.clientX,
      lastX: event.clientX,
      lastY: event.clientY,
      pinchDistance: pinchDistance(),
      moved: gesture.current?.moved ?? false,
    };
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g || !pointers.current.has(event.pointerId)) {
      return;
    }
    pointers.current.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
    });

    if (pointers.current.size >= 2) {
      const distance = pinchDistance();
      if (distance && g.pinchDistance) {
        const [a, b] = [...pointers.current.values()];
        const center = toLocal((a!.x + b!.x) / 2, (a!.y + b!.y) / 2);
        zoomAt(distance / g.pinchDistance, center.x, center.y);
      }
      g.pinchDistance = distance;
      g.moved = true;
      return;
    }

    const dx = event.clientX - g.lastX;
    const dy = event.clientY - g.lastY;
    g.lastX = event.clientX;
    g.lastY = event.clientY;
    if (Math.abs(event.clientX - g.startX) > 3) {
      g.moved = true;
    }
    if (zoom.transform.scale > 1) {
      panBy(dx, dy);
    }
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    pointers.current.delete(event.pointerId);
    const g = gesture.current;
    if (!g) {
      return;
    }
    if (pointers.current.size > 0) {
      g.pinchDistance = pinchDistance();
      return;
    }
    // Horizontal swipe changes image when not zoomed.
    const swipe = event.clientX - g.startX;
    if (zoom.transform.scale === 1 && Math.abs(swipe) > SWIPE_THRESHOLD) {
      onSwipe(swipe < 0 ? 1 : -1);
    }
    gesture.current = null;
  };

  const onDoubleClick = (event: React.MouseEvent) => {
    if (zoom.transform.scale > 1) {
      zoom.reset();
      return;
    }
    const { x, y } = toLocal(event.clientX, event.clientY);
    zoomAt(DOUBLE_CLICK_SCALE, x, y);
  };

  const localFile = localFileQuery.data;
  const { scale, x, y } = zoom.transform;

  return (
    <div
      ref={(element) => {
        zoom.viewportRef.current = element;
        setViewport(element);
      }}
      className={cn(
        'flex h-full w-full items-center justify-center overflow-hidden touch-none select-none p-4',
        scale > 1 ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-in'
      )}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDoubleClick={onDoubleClick}
    >
      {localFile?.downloadStatus === DownloadStatus.Completed &&
      localFile.url ? (
        <img
          ref={zoom.imageRef}
          src={localFile.url}
          alt={file.name}
          draggable={false}
          className="max-h-full max-w-full object-contain will-change-transform"
          style={{
            transform: `translate(${x}px, ${y}px) scale(${scale})`,
          }}
        />
      ) : localFile ? (
        <FileDownloadProgress progress={localFile.downloadProgress} />
      ) : null}
    </div>
  );
};
