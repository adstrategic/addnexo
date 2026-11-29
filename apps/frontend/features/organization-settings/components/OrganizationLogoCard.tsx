"use client";

import { useRef, useState } from "react";
import { ImageUp, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { cn } from "@/lib/utils";
import {
  useDeleteOrganizationLogo,
  useUploadOrganizationLogo,
} from "../hooks/useOrganizationSettings";
import {
  LOGO_ALLOWED_TYPES,
  LOGO_MAX_BYTES,
  LOGO_MAX_LABEL,
  type OrganizationSettings,
} from "../services/organization-settings.api";

/** Recommended logo size: shown at ~140 px wide in emails and at the top of PDFs. */
const RECOMMENDED = { width: 600, height: 200 };

function readImageSize(file: File): Promise<{ height: number; width: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
      URL.revokeObjectURL(url);
    };
    img.onerror = () => {
      reject(new Error("The file is not a readable image."));
      URL.revokeObjectURL(url);
    };
    img.src = url;
  });
}

/** Soft advice only: any size is accepted, but small or tall logos look poor. */
function sizeAdvice(size: { height: number; width: number }): null | string {
  if (size.width < 300) {
    return `This logo is ${size.width} × ${size.height} px and may look blurry. A width of at least ${RECOMMENDED.width} px is recommended.`;
  }
  if (size.width / size.height < 1.2) {
    return `This logo is ${size.width} × ${size.height} px. A wide (landscape) logo, about 3:1, fits documents and emails best.`;
  }
  return null;
}

export function OrganizationLogoCard({
  settings,
}: {
  settings: OrganizationSettings;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState<null | string>(null);
  const [advice, setAdvice] = useState<null | string>(null);
  const upload = useUploadOrganizationLogo();
  const remove = useDeleteOrganizationLogo();
  const busy = upload.isPending || remove.isPending;

  const handleFile = async (file: File | undefined) => {
    setError(null);
    setAdvice(null);
    if (!file) return;
    if (!(LOGO_ALLOWED_TYPES as readonly string[]).includes(file.type)) {
      setError("Only PNG and JPEG images are allowed.");
      return;
    }
    if (file.size > LOGO_MAX_BYTES) {
      setError(
        `The logo is too large (${(file.size / (1024 * 1024)).toFixed(1)} MB). The maximum is ${LOGO_MAX_LABEL}.`,
      );
      return;
    }
    try {
      setAdvice(sizeAdvice(await readImageSize(file)));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read the image.");
      return;
    }
    upload.mutate(file);
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Logo</CardTitle>
        <CardDescription>
          Used in the header of the emails you send and at the top of invoices,
          purchase orders, dispatch orders, statements and liquidations.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <div
            className="flex h-24 w-full items-center justify-center rounded-md border bg-muted/30 p-3 sm:w-72"
            aria-label="Current logo"
          >
            {settings.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- signed S3 URL, not a static asset
              <img
                src={settings.logoUrl}
                alt={`${settings.organizationName} logo`}
                className="max-h-full max-w-full object-contain"
              />
            ) : (
              <div className="flex items-center gap-3">
                <div className="flex size-14 items-center justify-center rounded-lg bg-gray-800 text-xl font-bold text-white">
                  {settings.initials}
                </div>
                <span className="text-sm text-muted-foreground">
                  No logo yet: your initials are used.
                </span>
              </div>
            )}
          </div>

          {settings.logoUrl && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => remove.mutate()}
            >
              {remove.isPending ? (
                <Loader2 className="mr-2 size-4 animate-spin" />
              ) : (
                <Trash2 className="mr-2 size-4" />
              )}
              Remove logo
            </Button>
          )}
        </div>

        <div
          role="button"
          tabIndex={0}
          aria-disabled={busy}
          onClick={() => !busy && inputRef.current?.click()}
          onKeyDown={(e) => {
            if (!busy && (e.key === "Enter" || e.key === " ")) {
              e.preventDefault();
              inputRef.current?.click();
            }
          }}
          onDragOver={(e) => {
            e.preventDefault();
            if (!busy) setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            if (!busy) void handleFile(e.dataTransfer.files[0]);
          }}
          className={cn(
            "flex cursor-pointer flex-col items-center gap-2 rounded-md border-2 border-dashed p-6 text-center transition-colors",
            isDragging
              ? "border-primary bg-primary/5"
              : "border-border hover:border-primary/50",
            busy && "cursor-not-allowed opacity-60",
          )}
        >
          {upload.isPending ? (
            <Loader2 className="size-6 animate-spin text-muted-foreground" />
          ) : (
            <ImageUp className="size-6 text-muted-foreground" />
          )}
          <p className="text-sm font-medium">
            {settings.logoUrl ? "Replace logo" : "Upload logo"}: drag an image
            here or click to choose
          </p>
          <p className="text-xs text-muted-foreground">
            Recommended: transparent PNG, {RECOMMENDED.width} ×{" "}
            {RECOMMENDED.height} px (3:1 landscape), under{" "}
            {LOGO_MAX_LABEL}. PNG or JPEG. It is shown about 140 px
            wide in emails and at the top of your documents.
          </p>
          <input
            ref={inputRef}
            type="file"
            accept={LOGO_ALLOWED_TYPES.join(",")}
            className="hidden"
            onChange={(e) => {
              void handleFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </div>

        {error && <p className="text-sm text-destructive">{error}</p>}
        {advice && !error && (
          <p className="text-sm text-amber-600 dark:text-amber-500">{advice}</p>
        )}
      </CardContent>
    </Card>
  );
}
