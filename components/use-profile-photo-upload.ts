"use client"

import { useCallback, useRef, useState } from "react"

import type { ProjectImage } from "@/lib/default-content"

export const PROFILE_PHOTO_ACCEPT = "image/jpeg,image/png,image/webp"
const MAX_BYTES = 8 * 1024 * 1024

/**
 * Uploads a portrait through the authenticated image route and hands back its
 * https URL. Both the portfolio and the CV editor render their own controls on
 * top of this; only the upload and its error/busy state live here.
 */
export function useProfilePhotoUpload(onUploaded: (url: string) => void) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [isUploading, setIsUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const openPicker = useCallback(() => inputRef.current?.click(), [])

  const onFileChange = useCallback(async (event: React.ChangeEvent<HTMLInputElement>) => {
    const input = event.target
    const file = input.files?.[0]
    if (!file) return
    setError(null)
    if (!PROFILE_PHOTO_ACCEPT.split(",").includes(file.type)) {
      setError("Use a JPEG, PNG or WebP image.")
      input.value = ""
      return
    }
    if (file.size > MAX_BYTES) {
      setError("Image exceeds the 8 MB limit.")
      input.value = ""
      return
    }
    setIsUploading(true)
    try {
      const payload = new FormData()
      payload.append("file", file)
      payload.append("purpose", "profile")
      const response = await fetch("/api/content/image", { method: "POST", body: payload })
      const data = (await response.json().catch(() => null)) as
        | { success?: boolean; image?: ProjectImage; error?: string }
        | null
      const url = data?.image?.secureUrl || data?.image?.url
      if (!response.ok || !data?.success || !url) throw new Error(data?.error || "Upload failed")
      onUploaded(url.replace(/^http:\/\//, "https://"))
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : "Upload failed")
    } finally {
      setIsUploading(false)
      input.value = ""
    }
  }, [onUploaded])

  return { inputRef, openPicker, onFileChange, isUploading, error }
}
