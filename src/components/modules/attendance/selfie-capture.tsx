"use client";

import * as React from "react";
import { AlertCircle, Camera, RefreshCw, Trash2, Video } from "lucide-react";
import { Button } from "@/components/ui/button";

export interface SelfieCaptureProps {
  onCapture: (blob: Blob, previewUrl: string) => void;
  onClear: () => void;
  disabled?: boolean;
}

type CaptureState = "idle" | "starting" | "streaming" | "captured" | "error";

const MAX_EDGE_PX = 800;
const JPEG_QUALITY = 0.75;

function describeCameraError(err: unknown): string {
  const name =
    err && typeof err === "object" && "name" in err
      ? String((err as { name: unknown }).name)
      : "";

  switch (name) {
    case "NotAllowedError":
    case "PermissionDeniedError":
      return "Camera permission was denied. Allow camera access in your browser site settings, then tap Try Again.";
    case "NotFoundError":
    case "DevicesNotFoundError":
      return "No camera was found on this device. Connect or enable a front-facing camera to take a live attendance selfie.";
    case "NotReadableError":
    case "TrackStartError":
      return "Your camera is already in use by another app. Close other apps using the camera and tap Try Again.";
    case "OverconstrainedError":
    case "ConstraintNotSatisfiedError":
      return "The front camera could not start with the requested settings. Tap Try Again or switch browsers.";
    case "SecurityError":
      return "Camera access is blocked in this context. Open the app over HTTPS (or localhost) to capture a live selfie.";
    case "AbortError":
      return "Camera startup was interrupted. Tap Try Again to restart the camera.";
    default:
      return "Could not access the camera. Verify camera permissions and ensure you are using HTTPS, then tap Try Again.";
  }
}

export function SelfieCapture({
  onCapture,
  onClear,
  disabled = false,
}: SelfieCaptureProps) {
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  const previewUrlRef = React.useRef<string | null>(null);
  const mountedRef = React.useRef(true);
  const requestSeqRef = React.useRef(0);

  const [state, setState] = React.useState<CaptureState>("idle");
  const [previewUrl, setPreviewUrl] = React.useState<string | null>(null);
  const [capturedKb, setCapturedKb] = React.useState<number | null>(null);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [capturing, setCapturing] = React.useState(false);

  const stopStream = React.useCallback(() => {
    const stream = streamRef.current;
    if (stream) {
      for (const track of stream.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors during cleanup.
        }
      }
      streamRef.current = null;
    }
    const video = videoRef.current;
    if (video && video.srcObject) {
      video.srcObject = null;
    }
  }, []);

  const revokePreview = React.useCallback(() => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
  }, []);

  React.useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      requestSeqRef.current += 1;
      stopStream();
      revokePreview();
    };
  }, [revokePreview, stopStream]);

  async function startCamera() {
    if (disabled) return;
    setErrorMessage(null);

    if (typeof window === "undefined") return;

    if (!window.isSecureContext) {
      setState("error");
      setErrorMessage(
        "Live camera requires a secure HTTPS connection (or localhost). Open this app over https:// to capture your selfie."
      );
      return;
    }

    if (
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== "function"
    ) {
      setState("error");
      setErrorMessage(
        "This browser does not support live camera capture. Use a modern mobile or desktop browser over HTTPS."
      );
      return;
    }

    stopStream();
    const seq = ++requestSeqRef.current;
    setState("starting");

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: "user",
          width: { ideal: 640 },
          height: { ideal: 640 },
        },
      });

      if (!mountedRef.current || requestSeqRef.current !== seq) {
        for (const track of stream.getTracks()) {
          track.stop();
        }
        return;
      }

      streamRef.current = stream;
      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        try {
          await video.play();
        } catch {
          // Autoplay may resolve asynchronously once metadata is ready.
        }
      }

      if (!mountedRef.current || requestSeqRef.current !== seq) {
        stopStream();
        return;
      }

      setState("streaming");
    } catch (err) {
      if (!mountedRef.current || requestSeqRef.current !== seq) {
        return;
      }
      stopStream();
      setState("error");
      setErrorMessage(describeCameraError(err));
    }
  }

  function handleCapture() {
    if (disabled || capturing) return;
    const video = videoRef.current;
    if (!video || video.videoWidth <= 0 || video.videoHeight <= 0) {
      setErrorMessage(
        "Camera preview is still warming up. Wait a moment and tap Capture again."
      );
      return;
    }

    const srcWidth = video.videoWidth;
    const srcHeight = video.videoHeight;
    const scale = Math.min(1, MAX_EDGE_PX / Math.max(srcWidth, srcHeight));
    const targetWidth = Math.max(1, Math.round(srcWidth * scale));
    const targetHeight = Math.max(1, Math.round(srcHeight * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      setState("error");
      setErrorMessage("Could not initialize image encoder. Tap Try Again.");
      stopStream();
      return;
    }

    ctx.drawImage(video, 0, 0, targetWidth, targetHeight);
    setCapturing(true);
    setErrorMessage(null);

    canvas.toBlob(
      (blob) => {
        if (!mountedRef.current) return;
        setCapturing(false);

        if (!blob || blob.size === 0) {
          setState("error");
          setErrorMessage("Failed to encode selfie image. Tap Try Again.");
          stopStream();
          return;
        }

        stopStream();
        revokePreview();
        const objectUrl = URL.createObjectURL(blob);
        previewUrlRef.current = objectUrl;
        setPreviewUrl(objectUrl);
        setCapturedKb(Math.max(1, Math.round(blob.size / 1024)));
        setState("captured");
        onCapture(blob, objectUrl);
      },
      "image/jpeg",
      JPEG_QUALITY
    );
  }

  function handleCancelStream() {
    requestSeqRef.current += 1;
    stopStream();
    setErrorMessage(null);
    setState(previewUrlRef.current ? "captured" : "idle");
  }

  function handleRetake() {
    if (disabled) return;
    revokePreview();
    setPreviewUrl(null);
    setCapturedKb(null);
    setErrorMessage(null);
    onClear();
    void startCamera();
  }

  function handleClear() {
    requestSeqRef.current += 1;
    stopStream();
    revokePreview();
    setPreviewUrl(null);
    setCapturedKb(null);
    setErrorMessage(null);
    setState("idle");
    onClear();
  }

  return (
    <div className="space-y-3 rounded-lg border border-border-default bg-canvas p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-text-primary">
            Live Attendance Selfie
          </p>
          <p className="text-[11px] text-text-muted">
            Live camera capture only (compressed JPEG, max 800px).
          </p>
        </div>
        {state === "captured" && capturedKb !== null ? (
          <span className="font-mono text-[11px] text-text-muted">
            {capturedKb} KB
          </span>
        ) : null}
      </div>

      {/* Kept mounted so srcObject can bind reliably as soon as getUserMedia resolves */}
      <div
        className={
          state === "streaming" || state === "starting"
            ? "relative mx-auto aspect-square w-full max-w-xs overflow-hidden rounded-lg border border-border-default bg-slate-950"
            : "hidden"
        }
      >
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className="h-full w-full -scale-x-100 object-cover"
        />
        {state === "starting" ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/75 text-xs text-white">
            <Video className="h-5 w-5 animate-pulse" />
            <span>Starting front camera...</span>
          </div>
        ) : null}
      </div>

      {state === "captured" && previewUrl ? (
        <div className="mx-auto aspect-square w-full max-w-xs overflow-hidden rounded-lg border border-border-default bg-surface">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={previewUrl}
            alt="Captured live attendance selfie preview"
            className="h-full w-full object-cover"
          />
        </div>
      ) : null}

      {errorMessage ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        {state === "idle" ? (
          <Button
            type="button"
            variant="secondary"
            disabled={disabled}
            onClick={() => void startCamera()}
            className="w-full sm:w-auto"
          >
            <Camera className="h-4 w-4" />
            Open Camera
          </Button>
        ) : null}

        {state === "starting" ? (
          <Button
            type="button"
            variant="secondary"
            onClick={handleCancelStream}
          >
            Cancel
          </Button>
        ) : null}

        {state === "streaming" ? (
          <>
            <Button
              type="button"
              variant="accent"
              disabled={disabled || capturing}
              onClick={handleCapture}
              className="flex-1 sm:flex-none"
            >
              <Camera className="h-4 w-4" />
              {capturing ? "Capturing..." : "Capture Selfie"}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={capturing}
              onClick={handleCancelStream}
            >
              Cancel
            </Button>
          </>
        ) : null}

        {state === "captured" ? (
          <>
            <Button
              type="button"
              variant="secondary"
              disabled={disabled}
              onClick={handleRetake}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retake
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={disabled}
              onClick={handleClear}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear
            </Button>
          </>
        ) : null}

        {state === "error" ? (
          <Button
            type="button"
            variant="secondary"
            disabled={disabled}
            onClick={() => void startCamera()}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Try Again
          </Button>
        ) : null}
      </div>
    </div>
  );
}
